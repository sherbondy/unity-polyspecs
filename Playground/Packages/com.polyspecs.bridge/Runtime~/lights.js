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
            pointLightInnerAngle:360,shapeLightFalloffSize:.5,falloffIntensity:.5},data);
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
    function plan(levels,limit=12){
        let count=0,changed=!routing||routing.limit!==limit||routing.slots.size!==levels.size;
        if(!changed)for(const level of levels)if(!routing.slots.has(level)){changed=true;break}
        for(const c of entries)if(c.$enabled&&S.active(c.$node)){
            if(!changed&&(routing.original[count]!==c||c.$style!==c.blendStyleIndex||c.$order!==c.lightOrder))changed=true;
            count++;
        }
        if(!changed&&count===routing.original.length)return routing;
        const original=[],groups=[],keys=new Map(),slots=new Map();
        for(const c of entries)if(c.$enabled&&S.active(c.$node)){
            c.$style=c.blendStyleIndex;c.$order=c.lightOrder;c.$mask=0;original.push(c);
        }
        const lights=original.slice().sort((a,b)=>a.lightOrder-b.lightOrder||a.$node.instance-b.$node.instance);
        let overflow=false;
        for(const level of levels){
            const indices=[];
            for(const style of styles){
                const members=lights.filter(l=>l.blendStyleIndex===style[0]&&(!l.layers||l.layers.includes(level)));
                if(!members.length){indices.push(-1);continue}
                const key=members.map(l=>l.$node.instance).join(',');
                let index=keys.get(key);
                if(index===undefined){
                    if(groups.length>=limit){overflow=true;indices.push(-1);continue}
                    index=groups.length;keys.set(key,index);
                    const ambient=[];
                    for(const lamp of members){
                        if(lamp.lightType===4)ambient.push(lamp);
                        else lamp.$mask|=1<<index;
                    }
                    groups.push(ambient);
                }
                indices.push(index);
            }
            slots.set(level,indices);
        }
        return routing={styles,masked,limit,original,lights,slots,groups,overflow,revision:++revision};
    }
    return {entries,attach,release,call,geometry,plan,falloff};
}
