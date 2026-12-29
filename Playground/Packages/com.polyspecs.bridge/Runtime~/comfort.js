// A controller may follow several locomotion sources and explicit custom
// providers. Each source owns one independent, reversible transition.
function polyComfort(M,S){
    const scope='XR.Interaction.Toolkit.Locomotion.Comfort.';
    const controllers=new Set(),live=new Set();
    const settings=()=>({$type:scope+'VignetteParameters',apertureSize:.7,featheringEffect:.2,easeInTime:.3,easeOutTime:.3,
        easeOutDelayTime:0,easeInTimeLock:false,vignetteColor:M.color(0,0,0),vignetteColorBlend:M.color(0,0,0),apertureVerticalPosition:0});
    const provider=()=>({$type:scope+'LocomotionVignetteProvider',enabled:false,locomotionProvider:null,
        overrideDefaultParameters:false,overrideParameters:settings()});
    const noEffect=()=>({...settings(),apertureSize:1,featheringEffect:0,easeInTime:0,easeOutTime:0});
    const keys=Object.keys(settings()).filter(k=>k!=='$type');
    let current=null;
    function transfer(dst,src){
        if(!src)throw S.exception('VignetteParameters.CopyFrom requires a source');
        for(const k of keys)dst[k]=M.copy(src[k]);
    }
    function attach(n,data){
        const c=n.vignette=S.attach(n,data.type);
        c.$enabled=data.enabled!==false;
        if(data.live){
            n.liveOptions=data.live;
            live.add(c);
        }else{
            c.defaultParameters=settings();c.currentParameters=noEffect();
            c.locomotionVignetteProviders=[];c.states=new Map();c.moving=new Set();
            controllers.add(c);
        }
        return c;
    }
    function add(n){
        if(n.vignette)throw S.exception('A vignette controller is already attached');
        return attach(n,{type:scope+'TunnelingVignetteController'});
    }
    function hydrate(n,remap){
        const c=n.vignette,data=n.raw.vignette;
        if(!data||data.live)return;
        if(data.defaults)c.defaultParameters=S.decode(data.defaults,remap);
        c.locomotionVignetteProviders=S.decode(data.inputs||[],remap).map(d=>{
            if(!d||d.$type)return d;
            // Prior scene documents stored a resolved effect per provider.
            return {...provider(),enabled:true,locomotionProvider:d.provider,overrideDefaultParameters:true,overrideParameters:{
                ...settings(),apertureSize:d.aperture,featheringEffect:d.feather,easeInTime:d.inTime,easeOutTime:d.outTime,
                easeOutDelayTime:d.delay,easeInTimeLock:d.lockIn,apertureVerticalPosition:d.offset,
                vignetteColor:M.color(...d.color),vignetteColorBlend:M.color(...d.blend)}};
        });
    }
    function dispose(n){
        controllers.delete(n.vignette);live.delete(n.vignette);
        if(current?.owner===n.vignette)current=null;
    }
    function options(source){
        if(!source)throw S.exception('Missing vignette provider');
        const fn=S.doc.types?.$vignette?.[source.$type];
        if(Number.isInteger(fn))return S.run(fn,[source]);
        return source.overrideDefaultParameters?source.overrideParameters:null;
    }
    function request(c,p,begin){
        if(!p)throw S.exception('Missing vignette provider');
        let slot=c.states.get(p);
        if(!slot){slot={size:1,delay:0,locked:false};c.states.set(p,slot)}
        if(begin){slot.phase='enter';slot.locked=false}
        else{
            const prefs=options(p)||c.defaultParameters;
            slot.phase=prefs.easeInTimeLock&&!slot.locked?'finish':'leave';
        }
    }
    function call(type,name,x,a){
        if(name==='.ctor')return type.endsWith('Parameters')?settings():provider();
        if(name==='BeginTunnelingVignette'||name==='EndTunnelingVignette')return request(x,a,name.startsWith('Begin'));
        if(name==='CopyFrom')return transfer(x,a);
        if(name==='get_vignetteParameters')return options(x);
        const k=name.slice(4);
        if(name.startsWith('get_'))return typeof x[k]==='boolean'?+x[k]:M.copy(x[k]);
        x[k]=k==='easeInTimeLock'||k==='overrideDefaultParameters'||k==='enabled'?!!a:M.copy(a);
    }
    function step(slot,p,dt){
        const target=M.clamp(p.apertureSize);
        if(slot.phase!=='leave'){
            if(p.easeInTime>0&&slot.size>target){
                slot.size=Math.max(target,Math.fround(slot.size-(1-target)*dt/p.easeInTime));
                return;
            }
            if(slot.phase==='enter'){slot.size=target;return}
            slot.locked=true;slot.phase='leave';
        }
        if(slot.delay<p.easeOutDelayTime){
            slot.delay=Math.fround(slot.delay+dt);
            if(slot.delay<p.easeOutDelayTime)return;
        }
        slot.size=p.easeOutTime>0?Math.min(1,Math.fround(slot.size+(1-target)*dt/p.easeOutTime)):1;
    }
    function follow(c){
        for(const p of c.locomotionVignetteProviders||[]){
            const l=p?.locomotionProvider;
            if(!p?.enabled||!l||l.$node.dead)continue;
            const state=l.$provider&&!l.$dead?S.run(l.$provider.state,[l]):l.locomotionState;
            const moving=l.$enabled&&S.active(l.$node)&&(state===1||state===2||l.motionFrame===S.time.frameCount);
            if(moving){request(c,p,true);c.moving.add(p)}
            else if(c.moving.has(p)||state===3&&c.states.has(p)){
                request(c,p,false);c.moving.delete(p);
            }
        }
        for(const p of c.moving)if(!p.enabled||!p.locomotionProvider||p.locomotionProvider.$node.dead||!c.locomotionVignetteProviders?.includes(p)){
            request(c,p,false);c.moving.delete(p);
        }
    }
    function tick(){
        current=null;
        const dt=Math.fround(Math.max(0,S.time.unscaledDeltaTime));
        for(const c of controllers){
            if(!c.$enabled||!S.active(c.$node))continue;
            follow(c);
            if(!c.states.size)continue;
            let size=1,pick;
            for(const [source,slot] of c.states){
                const params=options(source)||c.defaultParameters;
                step(slot,params,dt);
                if(slot.size<size){size=slot.size;pick=params}
                if(slot.phase==='leave'&&slot.size>=1&&slot.delay>=params.easeOutDelayTime)c.states.delete(source);
            }
            const out=c.currentParameters;
            if(pick)transfer(out,pick);
            out.apertureSize=size;c.$node.p.y=out.apertureVerticalPosition;
            if(pick&&size<(current?.aperture??1)){
                const amount=M.clamp((1-size)/Math.max(.000001,1-pick.apertureSize));
                current={owner:c,amount,aperture:size,feather:out.featheringEffect,offset:out.apertureVerticalPosition,
                    color:M.ar(out.vignetteColor),blend:M.ar(out.vignetteColorBlend)};
            }
        }
    }
    function effect(){
        let best=current;
        for(const c of live){
            const row=c.$node.liveOptions;
            if(!S.active(c.$node)||!row?.[0]||row[1]>=(best?.aperture??1))continue;
            if(!Number.isFinite(row[1]+row[2]+row[3])||!row.slice(4,6).every(x=>Array.isArray(x)&&x.length===4&&x.every(Number.isFinite))||row.length!==6)
                throw Error('Invalid live vignette');
            best={owner:c,amount:1,aperture:M.clamp(row[1]),feather:row[2],offset:row[3],color:row[4],blend:row[5]};
        }
        return best;
    }
    return {attach,add,hydrate,dispose,call,tick,effect};
}
// Project aperture and radial feather stops into the camera plane. This
// attenuates virtual pixels only. An optical display still passes room light.
function polyComfortProfile(input,width,height){
    const clamp=x=>Math.max(0,Math.min(1,x));
    const aperture=clamp(input.aperture),feather=clamp(input.feather);
    const shift=height*Math.max(-.2,Math.min(.2,input.offset));
    const extent=Math.hypot(width,height+Math.abs(shift)),outer=extent*1.003;
    // Sample the curved falloff more densely in the feather region than
    // at its opaque edge. A zero feather keeps a very short AA ramp.
    const start=1-Math.sqrt(Math.max(0,1-aperture*aperture));
    const span=2*(feather*feather+.0001);
    const end=Math.min(1,start+span);
    const rings=[];
    for(let i=0;i<7;i++){
        const t=i===6?1:i===5?end+(1-end)*.5:start+(end-start)*i/4;
        const radius=i===6?outer:extent*Math.sqrt(Math.max(0,t*(2-t)));
        const rgba=input.color.map((x,k)=>x+(input.blend[k]-x)*t);
        rgba[3]*=clamp((t-start)/span);
        rings.push({radius,rgba});
    }
    return {shift,rings};
}
function polyComfortVisual(camera,child,white){
    let obj=null,visual=null,builder=null,last=null;
    const segments=64;
    const circle=Array.from({length:segments},(_,i)=>[Math.cos(i*2*Math.PI/segments),Math.sin(i*2*Math.PI/segments)]);
    function setup(){
        obj=child(camera.getSceneObject(),'PolySpecs • Motion vignette');
        visual=obj.createComponent('Component.RenderMeshVisual');
        const mat=script.vertex.clone(),pass=mat.mainPass;
        pass.baseTex=white;pass.baseColor=new vec4(1,1,1,1);
        pass.depthTest=false;pass.depthWrite=false;pass.blendMode=BlendMode.Normal;
        visual.mainMaterial=mat;visual.setRenderOrder(32000);
        builder=new MeshBuilder([{name:'position',components:3},{name:'normal',components:3},
            {name:'texture0',components:2},{name:'color',components:4}]);
        builder.topology=MeshTopology.Triangles;builder.indexType=MeshIndexType.UInt16;
    }
    function draw(input){
        if(!input){if(obj)obj.enabled=false;return}
        if(!obj)setup();
        obj.enabled=true;
        const key=[input.aperture,input.feather,input.offset,...input.color,...input.blend,camera.fov,camera.aspect];
        if(last&&key.every((value,i)=>value===last[i]))return;
        last=key;
        const inv=camera.getTransform().getInvertedWorldTransform();
        const edge=inv.multiplyPoint(camera.screenSpaceToWorldSpace(new vec2(1,0),40));
        const {shift,rings}=polyComfortProfile(input,Math.abs(edge.x),Math.abs(edge.y));
        const data=[],indices=[],initial=!builder.getIndicesCount();
        for(let j=0;j<rings.length;j++){
            const {radius,rgba}=rings[j];
            for(let k=0;k<segments;k++){
                const [x,y]=circle[k];
                data.push(x*radius,y*radius+shift,edge.z,0,0,1,0,0,...rgba);
                if(initial&&j+1<rings.length){
                    const p=j*segments+k,q=j*segments+(k+1)%segments;
                    indices.push(p,p+segments,q,q,p+segments,q+segments);
                }
            }
        }
        if(builder.getVerticesCount())builder.eraseVertices(0,builder.getVerticesCount());
        builder.appendVerticesInterleaved(data);
        if(indices.length)builder.appendIndices(indices);
        builder.updateMesh();
        if(initial)visual.mesh=builder.getMesh();
    }
    function close(){if(obj&&!isNull(obj))obj.destroy()}
    return {draw,close,mesh:()=>obj?.enabled?visual.mesh:null};
}
