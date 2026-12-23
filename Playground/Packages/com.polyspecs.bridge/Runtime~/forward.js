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
    function updateView(state){
        const node=state.cameras?.main?.()?.$node||state.map?.[state.doc?.camera];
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
    function channel(x,intensity){
        if(!settings.linear)return x*intensity;
        return settings.linearIntensity?linear(x)*intensity:linear(x*intensity);
    }
    function temperature(k){
        const rgb=M.temperature(settings.temperatures,Math.min(20000,k));
        return [rgb.r,rgb.g,rgb.b];
    }
    function light(n,pose){
        const l=n.light,t=l.color;
        let cached=pool.get(n);
        const spot=l.type==='Spot',directional=l.type==='Directional';
        if(cached&&cached.pose===pose&&cached.r===t.r&&cached.g===t.g&&cached.b===t.b&&
           cached.brightness===l.intensity&&cached.range===l.range&&cached.angle===l.angle&&
           cached.temperature===l.temperature&&cached.useTemperature===l.useTemperature&&
           cached.inner===l.inner&&cached.mode===l.type&&cached.mask===l.mask)return cached;
        const dir=rotate(pose.q,v(0,0,-1)),position=directional?dir:pose.p;
        const rgb=settings.temperatures&&l.useTemperature?temperature(l.temperature):[1,1,1];
        const r=channel(t.r,l.intensity)*rgb[0],g=channel(t.g,l.intensity)*rgb[1],b=channel(t.b,l.intensity)*rgb[2];
        let cone=all;
        if(spot){
            const outer=Math.cos((l.angle??30)*Math.PI/360);
            const gain=1/Math.max(.001,Math.cos((l.inner??0)*Math.PI/360)-outer);
            cone=vector(dir.x*gain,dir.y*gain,dir.z*gain,-outer*gain);
        }
        const range=Math.max(.001,l.range??10);
        const entry={pose,r:t.r,g:t.g,b:t.b,brightness:l.intensity,range:l.range,angle:l.angle,inner:l.inner,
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
        let i=0,main=null,fixed=false;
        const chosen=state.harmonics?.explicitSun?.$node;
        for(const n of state.lamps||[]){
            if(n.prefab||!n.light.enabled||n.light.intensity<=0||!state.active(n))continue;
            const entry=light(n,state.world(n));
            if(entry.directional&&(n===chosen||entry.brightness>(main?.brightness??0)&&!fixed))main=entry;
            if(entry.directional&&n===chosen)fixed=true;
            if(lamps[i]!==entry){lamps[i]=entry;revision++}
            i++;
        }
        state.particles?.fields?.illuminate((n,pose)=>{
            const entry=light(n,pose);
            if(lamps[i]!==entry){lamps[i]=entry;revision++}
            i++;
        });
        // URP exposes the incident direction. Lighting uses the opposite
        // vector from the surface towards the source.
        if(main!==sun){
            sun=main;
            const p=main?.position;
            direction=p?vector(-p.x,-p.y,-p.z,0):noSun;
        }
        if(i!==lamps.length){lamps.length=i;revision++}
        if(pool.size>(state.lamps?.size||0))for(const n of pool.keys())if(n.dead)pool.delete(n);
    }
    function probe(state,n,item,pass,swap){
        const local=state.lightProbes?.binding(n);
        if(swap||item.probe!==probeVersion||item.diffuseLight!==local){
            for(let i=0;i<sky.length;i++)pass['sky'+i]=local?vector(...local[i]):sky[i];
            item.diffuseLight=local;
            item.probe=probeVersion;
        }
    }
    // Bind local indices against the owning scene, including another
    // loaded scene that is not currently supplying environment lighting.
    function baked(state,item,pass,n,swap,bind){
        probe(state,n,item,pass,swap);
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
    function apply(state,item,pass,n,swap){
        if(fogVersion&&(swap||item.fogVersion!==fogVersion)){
            pass.hazeColor=fogColor;pass.hazePlane=fogPlane;pass.hazeTerms=fogTerms;
            item.fogVersion=fogVersion;
        }
        probe(state,n,item,pass,swap);
        axes(item,pass,swap);view(item,pass,swap);
        if(!limit)return;
        const layer=n.layer??n.raw.layer??0;
        const pose=lamps.length>limit?state.world(n):null;
        if(!swap&&item.lightRevision===revision&&item.lightLayer===layer&&item.lightPose===pose)return;
        item.lightRevision=revision;item.lightLayer=layer;item.lightPose=pose;
        const picks=item.picks||(item.picks=[]);
        picks.length=0;
        for(const l of lamps){
            if(!((l.mask??-1)&(1<<layer)))continue;
            if(pose){
                const delta=sub(pose.p,l.position),d=dot(delta,delta);
                l.score=l.directional?l.energy:l.energy*Math.max(0,1-d/l.range2)/Math.max(.01,d);
            }
            picks.push(l);
        }
        if(picks.length>limit)picks.sort((a,b)=>b.score-a.score);
        const assigned=item.lamps||(item.lamps=[]);
        for(let i=0;i<limit;i++){
            const entry=picks[i];
            if(!swap&&assigned[i]===entry)continue;
            assigned[i]=entry;
            pass['lamp'+i]=entry?entry.lamp:zero;
            pass['power'+i]=entry?entry.power:zero;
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
