// All shader inputs are expressed in Unity world space. A change in stage
// placement updates just three rows, even when the headset moves every frame.
function polyForward(M,settings,vector){
    const {v,rotate,sub,dot}=M;
    const limit=settings.limit,sky=settings.sky.map(a=>vector(...a));
    const zero=vector(0,0,0,0),all=vector(0,0,0,1);
    const lamps=[],pool=new Map(),basis=[],rows=[];
    let revision=0,transform=0,environment=null,probeVersion=1;
    const noSun=vector(0,0,-1,0);
    let sun=null,direction=noSun,viewAxis=zero,viewRotation=null;
    let ev=null,gain=null;
    function updateView(state){
        const node=state.cameras?.main?.()?.$node||state.map?.[state.doc?.camera];
        if(settings.fixedExposure){
            const x=node?.projection?.fixedExposure??0;
            if(ev!==x){ev=x;gain=vector(Math.pow(2,-ev),0,0,0)}
        }
        if(!node?.projection?.ortho){viewAxis=zero;viewRotation=null;return}
        const camera=state.cameras?.motion?.(node)||state.world(node);
        if(viewRotation===camera.q)return;
        const ray=rotate(camera.q,v(0,0,-1));
        viewAxis=vector(ray.x,ray.y,ray.z,1);
        viewRotation=camera.q;
    }
    function view(item,pass,swap){
        if(swap||item.viewAxis!==viewAxis){
            pass.viewAxis=viewAxis;
            item.viewAxis=viewAxis;
        }
    }
    function linear(x){return x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4)}
    let linearIntensity=!!settings.linearIntensity,useTemperature=settings.useTemperature!==false;
    function channel(x,intensity){
        if(!settings.linear)return x*intensity;
        return linearIntensity?linear(x)*intensity:linear(x*intensity);
    }
    function temperature(k){
        const rgb=M.temperature(settings.temperatures,Math.min(20000,k));
        return [rgb.r,rgb.g,rgb.b];
    }
    // Each slot has a single sampler. A directional projector works in
    // light-local metres, a spot uses perspective, a point samples a cube.
    let pipeline=!!settings.pipeline,useLayers=!!settings.layers,cookies=true;
    let additional=limit,pixels=limit,vertex=false,enabledMain=true;
    function selectProfile(state){
        const graphics=state.host?.graphics;
        const linear=graphics?.lightsUseLinearIntensity??!!settings.linearIntensity;
        const thermal=graphics?.lightsUseColorTemperature??(settings.useTemperature!==false);
        if(linear!==linearIntensity||thermal!==useTemperature){
            linearIntensity=linear;useTemperature=thermal;
            pool.clear();revision++;
        }
        const p=state.lightProfile?.();
        if(!p)return;
        const urp=p.urp??!!settings.pipeline,layers=p.layers??!!settings.layers;
        const cap=Math.max(0,Math.min(p.additional,limit));
        const count=Math.max(1,Math.min(p.pixels,limit));
        if(pipeline===urp&&useLayers===layers&&cookies===p.cookies&&
           enabledMain===p.main&&additional===cap&&pixels===count&&vertex===p.vertex)return;
        // A pipeline switch can change both projection space and the
        // sampled channel. Rebuild cached lamp data even for a still scene.
        if(urp!==pipeline||layers!==useLayers||cookies!==p.cookies)pool.clear();
        pipeline=urp;useLayers=layers;cookies=p.cookies;
        enabledMain=p.main;additional=cap;pixels=count;vertex=p.vertex;
        revision++;
    }
    const cookieCount=settings.cookies||0,uniformScale={x:1,y:1,z:1};
    function projectCookie(l,pose,t){
        const p=pose.p,s=pose.s||uniformScale;
        const axis=(x,y,z)=>rotate(pose.q,v(x,y,z));
        const cube=l.type==='Point',spot=l.type==='Spot';
        const urp=pipeline;
        const size=urp?l.urpCookieSize:l.cookieSize2D;
        const offset=urp&&l.urpCookieOffset;
        const zoom=.5/Math.tan(Math.max(.01,Math.min(179,l.angle??30))*Math.PI/360);
        function reciprocal(a){return 1/(Math.abs(a)<1e-6?(a<0?-1e-6:1e-6):a)}
        function row(dir,scale,i){
            const width=size?.[i]??(urp?1:10);
            const rate=reciprocal(scale)*(cube||i===2?1:spot?zoom:reciprocal(width));
            const delta=!cube&&!spot&&i<2&&offset?offset[i]*reciprocal(width):0;
            return vector(dir.x*rate,dir.y*rate,dir.z*rate,-dot(dir,p)*rate-delta);
        }
        // Built-in samples coverage. URP distinguishes alpha, grayscale
        // and RGB texture formats, including one-channel render targets.
        const f=t.graphicsFormat;
        const single=f?f>=1&&f<=49&&f%4===1||f===102||f===103||f===125||f===126:
            [9,15,18,26,41,42,63].includes(t.format);
        const channel=!urp||t.format===1||f===54||f===55?1:single?2:0;
        return {t,kind:cube?3:spot?2:1,channel,
            x:row(axis(1,0,0),s.x,0),y:row(axis(0,1,0),s.y,1),z:row(axis(0,0,1),s.z,2)};
    }
    function bindCookie(state,item,pass,index,cookie,bind,resolve){
        const slot='cookie'+index,key=slot+'Map';
        const maps=item.detailMaps||(item.detailMaps=Object.create(null));
        const cube=cookie?.kind===3;
        const t=cookie?.t,view=cube?resolve?.(state,t,cookie.channel===1):null;
        const asset=t&&(!cube||view)?t.id:null;
        // A pending atlas upload can outlive a slot reassignment. Clear
        // the prior subscription even when binding a native cube view.
        maps[key]=cube?null:asset;
        if(view)pass[key]=view.asset;
        else bind(state.doc,asset,item,key);
        if(!asset){
            pass[slot+'Info']=pass[slot+'X']=pass[slot+'Y']=pass[slot+'Z']=zero;
            return;
        }
        const pad=view?(view.gpu||cookie.channel===1?-.5:.5)/view.edge:0;
        // AssetCompiler stores ordinary imported colour textures as
        // sRGB. Runtime Texture2D storage keeps its declared encoding.
        const dynamic=t.target||t.id.startsWith(':pixels:')||state.pixels?.pool?.[t.id];
        const gamma=settings.linear&&cookie.channel!==1&&(view?view.gpu:!dynamic||t.sRGB!==false);
        pass[slot+'X']=cookie.x;pass[slot+'Y']=cookie.y;pass[slot+'Z']=cookie.z;
        pass[slot+'Info']=vector(cookie.kind,cookie.channel,pad,+!!gamma);
    }
    function light(n,pose,state){
        const l=n.light,t=l.color,bake=l.bakingOutput;
        const shadowChannel=bake?.lightmapBakeType===1?bake.occlusionMaskChannel:-1;
        let cached=pool.get(n);
        const spot=l.type==='Spot',directional=l.type==='Directional';
        const texture=cookies&&cookieCount&&l.cookie?state.visual.texture(l.cookie):null;
        const compatible=texture&&!texture.$dead&&(l.type==='Point'?texture.dimension===4:
            (spot||directional)&&(texture.dimension==null||texture.dimension===2));
        const mask=compatible?texture:null,stamp=mask?.revision;
        const layers=useLayers?l.lightingLayers??l.renderingLayerMask??1:0;
        if(cached&&cached.shadowChannel===shadowChannel&&cached.renderMode===l.renderMode&&cached.layers===layers&&cached.texture===mask&&cached.stamp===stamp&&
           cached.size===l.cookieSize2D&&cached.urpSize===l.urpCookieSize&&cached.offset===l.urpCookieOffset&&
           cached.pose===pose&&cached.r===t.r&&cached.g===t.g&&cached.b===t.b&&
           cached.brightness===l.intensity&&cached.range===l.range&&cached.angle===l.angle&&
           cached.temperature===l.temperature&&cached.useTemperature===l.useTemperature&&
           cached.inner===l.inner&&cached.mode===l.type&&cached.mask===l.mask)return cached;
        const dir=rotate(pose.q,v(0,0,-1)),position=directional?dir:pose.p;
        const rgb=useTemperature&&settings.temperatures&&l.useTemperature?temperature(l.temperature):[1,1,1];
        const r=channel(t.r,l.intensity)*rgb[0],g=channel(t.g,l.intensity)*rgb[1],b=channel(t.b,l.intensity)*rgb[2];
        let cone=all;
        if(spot){
            const outer=Math.cos((l.angle??30)*Math.PI/360);
            const gain=1/Math.max(.001,Math.cos((l.inner??0)*Math.PI/360)-outer);
            cone=vector(dir.x*gain,dir.y*gain,dir.z*gain,-outer*gain);
        }
        const range=Math.max(.001,l.range??10);
        const entry={pose,layers,shadowChannel,powerRGB:[r,g,b],renderMode:l.renderMode,texture:mask,stamp,size:l.cookieSize2D,urpSize:l.urpCookieSize,offset:l.urpCookieOffset,
            cookie:mask?projectCookie(l,pose,mask):null,r:t.r,g:t.g,b:t.b,brightness:l.intensity,range:l.range,angle:l.angle,inner:l.inner,
            temperature:l.temperature,useTemperature:l.useTemperature,mode:l.type,mask:l.mask,position,directional,range2:range*range,energy:Math.max(r,g,b),
            lamp:vector(position.x,position.y,position.z,1),lampColor:directional?vector(r,g,b,1):null,
            power:vector(r,g,b,directional?0:1/(range*range)),cone};
        pool.set(n,entry);
        return entry;
    }
    let fogPlane,fogColor,fogTerms,fogVersion=0,lastFog=[];
    function updateFog(state){
        const fog=state.fog;
        if(!fog)return;
        const node=state.cameras.main()?.$node||state.map[state.doc.camera];
        const camera=node&&state.cameras.motion(node),p=camera?.p||v(),z=camera?rotate(camera.q,v(0,0,1)):v(0,0,1);
        const tint=fog.color;
        const values=[z.x,z.y,z.z,-dot(z,p),tint.r,tint.g,tint.b,fog.start,fog.end,fog.density,fog.enabled?fog.mode:0];
        if(values.every((x,i)=>x===lastFog[i]))return;
        lastFog=values;fogVersion++;
        fogPlane=vector(z.x,z.y,z.z,values[3]);
        fogColor=vector(channel(tint.r,1),channel(tint.g,1),channel(tint.b,1),1);
        fogTerms=vector(fog.start,fog.end,fog.density,values[10]);
    }
    function begin(state,inverse){
        updateFog(state);updateView(state);
        const source=state.harmonics?.sky;
        if(source&&source!==environment){
            environment=source;
            for(let i=0;i<sky.length;i++)sky[i]=vector(...source[i]);
            probeVersion++;
        }
        const a=inverse.column0,b=inverse.column1,c=inverse.column2,d=inverse.column3;
        let changed=false;
        for(let i=0;i<3;i++){
            const key='xyz'[i],offset=i*4,sign=i===2?-1:1;
            if(basis[offset]===a[key]&&basis[offset+1]===b[key]&&basis[offset+2]===c[key]&&basis[offset+3]===d[key])continue;
            basis[offset]=a[key];basis[offset+1]=b[key];basis[offset+2]=c[key];basis[offset+3]=d[key];
            rows[i]=vector(sign*a[key],sign*b[key],sign*c[key],sign*d[key]);changed=true;
        }
        if(changed)transform++;
        if(!limit)return;
        selectProfile(state);
        let i=0,main=null,fixed=false;
        const chosen=state.harmonics?.explicitSun?.$node;
        for(const n of state.lamps||[]){
            if(n.dead||n.prefab||!n.light?.enabled||n.light.intensity<=0||!state.active(n)||state.ar?.located?.(n)===false)continue;
            const entry=light(n,state.world(n),state);
            if(enabledMain&&entry.directional&&(n===chosen||entry.brightness>(main?.brightness??0)&&!fixed))main=entry;
            if(entry.directional&&n===chosen)fixed=true;
            if(lamps[i]!==entry){lamps[i]=entry;revision++}
            i++;
        }
        state.particles?.fields?.illuminate((n,pose)=>{
            const entry=light(n,pose,state);
            if(lamps[i]!==entry){lamps[i]=entry;revision++}
            i++;
        });
        // URP exposes the incident direction. Lighting uses the opposite
        // vector from the surface towards the source.
        if(main!==sun){
            revision++;sun=main;
            const p=main?.position;
            direction=p?vector(-p.x,-p.y,-p.z,0):noSun;
        }
        if(i!==lamps.length){lamps.length=i;revision++}
        if(pool.size>(state.lamps?.size||0))for(const n of pool.keys())if(n.dead||!n.light)pool.delete(n);
    }
    // A material-indexed property block shadows the renderer-wide block.
    // Unity supplies zero for a missing SH register in CustomProvided mode.
    function customProbe(item,values){
        const source=name=>values?.['@unity_'+name]||values?.['$array:@unity_'+name]?.[0];
        const rows=[];
        for(const rgb of ['r','g','b']){
            const a=source('SHA'+rgb);
            rows.push(a?[a.x,a.y,a.z,a.w]:[0,0,0,0]);
        }
        const c=source('SHC'),last=[];
        for(const rgb of ['r','g','b']){
            const b=source('SHB'+rgb);
            last.push(b?.z??0);
            rows.push([b?.x??0,b?.w??0,b?.y??0,c?.['xyz'[last.length-1]]??0]);
        }
        last.push((environment||settings.sky)[6]?.[3]??1);
        rows.push(last);
        item.probeMask=source('ProbesOcclusion')||null;
        item.probeBlock=values;
        return item.customLight=rows;
    }
    function probe(state,n,item,pass,swap,part){
        const custom=(n.renderFlags||n.raw?.renderFlags)?.[3]===4;
        let local;
        if(custom){
            const values=part?.overrides??n.block;
            local=swap||item.probe!==probeVersion||item.probeBlock!==values||!item.customLight?
                customProbe(item,values):item.customLight;
        }else{
            item.probeBlock=item.customLight=item.probeMask=null;
            local=state.lightProbes?.binding(n);
        }
        if(swap||item.probe!==probeVersion||item.diffuseLight!==local){
            for(let i=0;i<sky.length;i++)pass['sky'+i]=local?vector(...local[i]):sky[i];
            item.diffuseLight=local;
            item.probe=probeVersion;
        }
    }
    // Bind local indices against the owning scene, including another
    // loaded scene that is not currently supplying environment lighting.
    function baked(state,item,pass,n,swap,bind,part){
        probe(state,n,item,pass,swap,part);
        const maps=state.lightmaps,i=maps?maps.index(n):n.lightmapIndex??n.raw?.lightmapIndex??-1;
        const st=n.lightmapST||n.raw?.lightmapST;
        const scene=!maps&&i>=0?state.scenes?.of(n)?.entry:null;
        const env=scene?.illumination||state.doc.illumination;
        const data=i<0?null:maps?maps.lookup(i):env?.lightmaps?.[i];
        const tex=data?.color||null,dir=(maps?maps.directional:env?.directional)&&data?.direction||null;
        if(!swap&&item.bakedRecord===data&&item.bakedMapping===st&&item.bakedDir===dir)return;
        item.bakedMapping=st;item.bakedRecord=data;item.bakedDir=dir;
        pass.bakeST=st?vector(...st):vector(1,1,0,0);
        pass.bakeInfo=tex?vector(data.factor,data.power,+!!dir,0):zero;
        const slots=item.detailMaps||(item.detailMaps=Object.create(null));
        if(swap||slots.bakeTex!==tex){slots.bakeTex=tex;bind(state.doc,tex,item,'bakeTex')}
        if(swap||slots.bakeDir!==dir){slots.bakeDir=dir;bind(state.doc,dir,item,'bakeDir')}
    }
    function apply(state,item,pass,n,swap,bind,resolve,part){
        if(settings.fixedExposure&&(swap||item.fixedExposure!==gain)){
            item.fixedExposure=pass.sceneExposure=gain;
        }
        if(fogVersion&&(swap||item.fogVersion!==fogVersion)){
            pass.hazeColor=fogColor;pass.hazePlane=fogPlane;pass.hazeTerms=fogTerms;
            item.fogVersion=fogVersion;
        }
        probe(state,n,item,pass,swap,part);
        axes(item,pass,swap);view(item,pass,swap);
        if(!limit)return;
        const layer=n.layer??n.raw?.layer??0;
        const budget=pipeline?additional:Math.min(limit,pixels);
        const pose=lamps.length>budget?state.world(n):null;
        const layers=useLayers?n.renderingLayerMask??1:0;
        const maskChanged=item.lightMask!==item.probeMask;
        item.lightMask=item.probeMask;
        if(!swap&&!maskChanged&&item.lightRevision===revision&&item.lightLayer===layer&&item.lightPose===pose&&item.lightLayers===layers)return;
        item.lightLayers=layers;
        item.lightRevision=revision;item.lightLayer=layer;item.lightPose=pose;
        const picks=item.picks||(item.picks=[]);
        picks.length=0;
        let primary=null;
        for(const l of lamps){
            if(!((l.mask??-1)&(1<<layer))||useLayers&&!(layers&l.layers))continue;
            if(pipeline&&l===sun){primary=l;continue}
            if(pose){
                const delta=sub(pose.p,l.position),d=dot(delta,delta);
                l.score=l.directional?l.energy:l.energy*Math.max(0,1-d/l.range2)/Math.max(.01,d);
            }
            picks.push(l);
        }
        // Unity's built-in Forward path gives ForcePixel lights priority.
        // Keep the remaining vertex lights for diffuse contributions.
        const count=pipeline?Math.min(limit-Number(!!primary),additional):limit;
        if(picks.length>count||!pipeline&&picks.length>pixels){
            picks.sort(pipeline?(a,b)=>b.score-a.score:
                (a,b)=>Number(b.renderMode===1)-Number(a.renderMode===1)||b.score-a.score);
        }
        if(picks.length>count)picks.length=count;
        if(primary)picks.unshift(primary);
        let full=0;
        for(const l of picks){
            l.diffuse=pipeline?vertex&&l!==sun:l.renderMode===2||l.renderMode!==1&&full>=pixels;
            if(!l.diffuse)full++;
        }
        // Partition only the selected lamps. This keeps projection data in
        // the sampler slots without changing the per-object light budget.
        if(cookieCount&&cookieCount<limit){
            let next=0;
            for(let i=0;i<Math.min(picks.length,limit);i++)if(picks[i].cookie){
                const tmp=picks[next];picks[next++]=picks[i];picks[i]=tmp;
            }
        }
        const assigned=item.lamps||(item.lamps=[]);
        const modes=item.lampModes||(item.lampModes=[]);
        for(let i=0;i<limit;i++){
            const entry=picks[i];
            const diffuse=!!entry?.diffuse;
            if(!swap&&!maskChanged&&assigned[i]===entry&&modes[i]===diffuse)continue;
            assigned[i]=entry;modes[i]=diffuse;
            if(i<cookieCount)bindCookie(state,item,pass,i,entry?.cookie,bind,resolve);
            if(diffuse&&!entry.diffuseLamp){
                const p=entry.position;
                entry.diffuseLamp=vector(p.x,p.y,p.z,.5);
            }
            pass['lamp'+i]=diffuse?entry.diffuseLamp:entry?entry.lamp:zero;
            const channel=entry?.shadowChannel;
            if(channel>=0&&channel<4&&item.lightMask){
                const k=Math.max(0,Math.min(1,item.lightMask['xyzw'[channel]]??1));
                const rgb=entry.powerRGB;
                pass['power'+i]=vector(rgb[0]*k,rgb[1]*k,rgb[2]*k,entry.directional?0:1/entry.range2);
            }else pass['power'+i]=entry?entry.power:zero;
            pass['cone'+i]=entry?entry.cone:all;
        }
    }
    function axes(item,pass,swap){
        if(swap||item.axis!==transform){
            pass.axisX=rows[0];pass.axisY=rows[1];pass.axisZ=rows[2];
            item.axis=transform;
        }
    }
    function spatial(item,pass,swap,program,n){
        if(program.axes)axes(item,pass,swap);
        if(program.viewDirection)view(item,pass,swap);
        if(program.sunRadiance&&(swap||item.sun!==sun||item.sunLayer!==n?.layer)){
            const channel=n?.layer??0;
            const lit=sun&&(sun.mask==null||(sun.mask&(1<<channel))!==0);
            pass.sunRadiance=!sun?zero:lit?sun.lampColor:sun.power;
            item.sun=sun;item.sunLayer=channel;
        }
        if(program.mainLight&&(swap||item.direction!==direction)){
            pass.sunDirection=direction;item.direction=direction;
        }
    }
    return {begin,apply,spatial,baked};
}
