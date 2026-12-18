// Lights are data even without the rendering host. The Lens implementation
// groups sorting layers by their light sets and renders a low resolution
// screen-space light texture for each distinct set.
function polyLights(M,S){
    const {v,vec,ar,copy,sub,add,scale,unit,dot,clamp,color,rad}=M;
    const entries=new Set();
    const contours=polyPolygons(M);
    function attach(n,data){
        const c=n.light2D=S.attach(n,'Rendering.Universal.Light2D');
        Object.assign(c,{pointLightOuterRadius:1,pointLightInnerRadius:0,pointLightOuterAngle:360,
            pointLightInnerAngle:360,shapeLightFalloffSize:.5,falloffIntensity:.5,
            normalMapQuality:data.normalMapDistance===undefined?2:1,normalMapDistance:3,
            shadowIntensity:1,shadowsEnabled:false,shadowSoftness:0,shadowSoftnessFalloffIntensity:.5},data);
        c.$enabled=data.enabled!==false;
        c.color=color(...data.color);c.shapePath=(data.path||[]).map(vec);
        c.lightCookieSprite=S.visual.sprites[data.cookie]||null;
        entries.add(c);
    }
    function release(n){entries.delete(n.light2D)}
    function call(name,c,value){
        if(name==='SetShapePath'){
            if(!Array.isArray(value)||value.length>2048)throw S.exception('Invalid 2D light path');
            c.shapePath=value.map(copy);return;
        }
        const key=name.slice(4);
        if(name.startsWith('get_'))return copy(c[key]);
        if(key==='shadowIntensity'||key==='shadowSoftnessFalloffIntensity')value=clamp(value);
        if(key==='shadowsEnabled')value=!!value;
        c[key]=copy(value);
        if(key==='overlapOperation')c.alpha=value===1;
        if(key==='lightType')routing=null;
    }
    // The URP falloff profile passes through (f, 1-f). In linear projects
    // its attenuation lookup is sampled from an sRGB texture.
    function falloff(c){
        const f=.25+clamp(c.falloffIntensity)*.5;
        const power=Math.log(1-f)/Math.log(f);
        return t=>{
            let a=Math.pow(clamp(t),power);
            if(S.doc.linear2D)a=a<=.04045?a/12.92:Math.pow((a+.055)/1.055,2.4);
            return a;
        };
    }
    function geometry(c){
        const vertices=[],indices=[];
        function point(x,y,a,u=.5,v=.5){
            vertices.push(x,y,0,0,0,1,u,v,1,1,1,clamp(a));
            return vertices.length/12-1;
        }
        if(c.lightType===3||c.lightType===0){
            const outer=Math.max(.001,c.pointLightOuterRadius),inner=clamp(c.pointLightInnerRadius,0,outer);
            const arc=clamp(c.pointLightOuterAngle,0,360)*rad,core=clamp(c.pointLightInnerAngle*rad,0,arc);
            const steps=Math.max(10,Math.ceil(arc*8)),bands=8;
            const fade=falloff(c);
            for(let i=0;i<=steps;i++){
                const angle=(i/steps-.5)*arc;
                const weight=arc===core?1:clamp((arc-2*Math.abs(angle))/(arc-core));
                for(let k=0;k<=bands;k++){
                    const delta=k===0?0:(k-1)/(bands-1),r=k===0?0:inner+(outer-inner)*delta;
                    const x=r*Math.sin(angle),y=r*Math.cos(angle);
                    const index=point(x,y,fade(weight*(1-delta)),.5+x/(2*outer),.5+y/(2*outer));
                    if(i&&k){
                        const prior=index-bands-1;
                        indices.push(prior-1,index-1,index,prior-1,index,prior);
                    }
                }
            }
        }else if(c.lightType===1&&c.shapePath.length>=3){
            const ring=c.shapePath,path=[];
            let area=0;
            for(let i=0;i<ring.length;i++){
                const a=ring[i],b=ring[(i+1)%ring.length];
                path.push(a.x,a.y);area+=a.x*b.y-a.y*b.x;
            }
            for(const piece of contours.slice(path)){
                const first=vertices.length/12;
                for(let i=0;i<piece.length;i+=2){
                    const index=point(piece[i],piece[i+1],1);
                    if(i>=4)indices.push(first,index-1,index);
                }
            }
            const feather=c.shapeLightFalloffSize;
            if(feather>0){
                const normal=(a,b)=>scale(unit(v(b.y-a.y,a.x-b.x)),area<0?-1:1);
                for(let i=0;i<=ring.length;i++){
                    const a=ring[(i+ring.length-1)%ring.length],b=ring[i%ring.length],d=ring[(i+1)%ring.length];
                    const prev=normal(a,b),next=normal(b,d),axis=unit(add(prev,next));
                    const far=add(b,scale(axis,feather/Math.max(.42,dot(axis,next))));
                    const j=point(b.x,b.y,1);
                    point(far.x,far.y,0);
                    if(i)indices.push(j-2,j-1,j,j-1,j+1,j);
                }
            }
        }
        return {vertices,indices};
    }
    const styles=S.doc.lightStyles||[[0,1,0]];
    const masked=styles.some(s=>s[2]);
    let routing=null,revision=0;
    // Lighting membership is independent of animation, color and intensity.
    // Rebuild only when a light changes its style/order or enters/leaves a
    // layer. Camera motion and moving sources keep the same render targets.
    // Screens may also contain a RenderTexture from a second camera. A
    // light map is in camera screen space, so even an identical set of lights
    // needs a separate projection when viewed by a second camera.
    const routes=new Map(),secondary=[];
    function projectLevels(primary){
        routes.clear();secondary.length=0;
        for(const n of S.visible)if(n!==primary&&n.projection?.target&&n.projection.ortho&&n.components.Camera.$enabled)
            secondary.push(n);
        function inside(view,w){
            const pose=S.world(view),lens=view.projection;
            const p=M.rotate(M.inv(pose.q),sub(w.p,pose.p));
            return Math.abs(p.x)<=lens.size*lens.aspect&&Math.abs(p.y)<=lens.size&&p.z>=lens.near&&p.z<=lens.far;
        }
        for(const n of S.visible)if((n.paint?.view||n.raw).lit2D){
            const level=n.lightLayer??n.sortLayer,bit=1<<n.layer;
            let camera=(primary.projection.mask&bit)?primary:null;
            for(const other of secondary){
                if(!(other.projection.mask&bit))continue;
                const pose=S.world(n);
                // A shared renderer has one material. Keep its primary
                // view when it lies in both camera frusta.
                if(camera&&inside(camera,pose))break;
                if(!camera||inside(other,pose))camera=other;
            }
            if(!camera){n.lightingKey=null;continue}
            const key=n.lightingKey=camera===primary?level:camera.instance+'/'+level;
            if(!routes.has(key))routes.set(key,{level,camera,mask:camera.projection.mask});
        }
        return routes;
    }
    function plan(levels,limit=12){
        const casters=S.shadow2D?.active();
        let count=0,changed=!routing||routing.casters!==casters||routing.limit!==limit||routing.slots.size!==levels.size;
        const views=typeof levels.get==='function'?levels:null;
        if(!changed)for(const key of levels.keys()){
            if(!routing.slots.has(key)||routing.masks.get(key)!==(views?views.get(key).mask:-1)||
               routing.views.get(key)!==(views?views.get(key).camera:null)){changed=true;break}
        }
        for(const c of entries)if(c.$enabled&&S.active(c.$node)){
            if(!changed&&(routing.original[count]!==c||c.$style!==c.blendStyleIndex||c.$order!==c.lightOrder||c.$layer!==c.$node.layer||c.$kind!==c.lightType||c.$shadow!==c.shadowsEnabled))changed=true;
            count++;
        }
        if(!changed&&count===routing.original.length)return routing;
        const original=[],groups=[],keys=new Map(),slots=new Map();
        const masks=new Map(),cameras=[],assigned=new Map(),directions=[],shadowSets=new Map();
        for(const c of entries)if(c.$enabled&&S.active(c.$node)){
            c.$style=c.blendStyleIndex;c.$order=c.lightOrder;c.$layer=c.$node.layer;c.$kind=c.lightType;c.$mask=0;c.$direction=0;c.$shadow=c.shadowsEnabled;
            c.$variants=null;original.push(c);
        }
        const lights=original.slice().sort((a,b)=>a.lightOrder-b.lightOrder||a.$node.instance-b.$node.instance);
        let overflow=false;
        for(const slot of levels.keys()){
            const row=views?.get(slot),camera=row?.camera||null,mask=row?.mask??-1,level=row?.level??slot;
            assigned.set(slot,camera);masks.set(slot,mask);
            const indices=[];
            for(const style of styles){
                const members=lights.filter(l=>(mask&(1<<l.$node.layer))&&l.blendStyleIndex===style[0]&&(!l.layers||l.layers.includes(level)));
                if(!members.length){indices.push(-1);continue}
                let shadow=null;
                if(casters?.length&&members.some(l=>l.shadowsEnabled&&l.lightType!==4)){
                    const candidates=casters.filter(c=>(mask&(1<<c.$layer))&&(!c.layers||c.layers.includes(level)));
                    if(candidates.length){
                        const id=candidates.map(c=>c.$node.instance).join(',');
                        shadow=shadowSets.get(id);
                        if(!shadow){shadow={id,casters:candidates};shadowSets.set(id,shadow)}
                    }
                }
                const key=(camera?camera.instance+'/':'')+members.map(l=>l.$node.instance).join(',')+(shadow?'#'+shadow.id:'');
                let index=keys.get(key);
                if(index===undefined){
                    if(groups.length>=limit){overflow=true;indices.push(-1);continue}
                    index=groups.length;keys.set(key,index);
                    const ambient=[];
                    for(const lamp of members){
                        if(lamp.lightType===4)ambient.push(lamp);
                        else{
                            lamp.$mask|=1<<index;
                            if(shadow&&lamp.shadowsEnabled){
                                const list=lamp.$variants||(lamp.$variants=[]);
                                let item=list.find(v=>v.shadow===shadow);
                                if(!item)list.push(item={shadow,light:lamp,mask:0});
                                item.mask|=1<<index;
                            }
                            if(style[3]&&lamp.normalMapQuality!==2)lamp.$direction|=1<<index;
                        }
                    }
                    directions.push(members.some(l=>l.$direction&(1<<index)));
                    cameras.push(camera);groups.push(ambient);
                }
                indices.push(index);
            }
            slots.set(slot,indices);
        }
        return routing={styles,masked,limit,casters,original,lights,slots,groups,cameras,masks,directions,views:assigned,overflow,revision:++revision};
    }
    return {entries,attach,release,call,geometry,plan,projectLevels,falloff};
}
