// Probe volumes stay aligned to the world axes. Their center and size are
// in world units even under a scaled or rotated transform.
function polyReflectionProbes(M,S){
    const {v,q,add,sub,scale,copy,ar,clamp,color}=M;
    const config=S.doc.probes,all=new Set(),jobs=new Map(),events=Object.create(null);
    let sequence=0,last=null,custom=config.custom;
    const live=t=>t&&!t.$dead?t:null;
    const texture=id=>id?live(S.visual.texture(id)):null;
    const complete=job=>job.last!=null&&S.time.frameCount>job.last&&!S.cubes.pending(job.target);
    const defaults=()=>({type:0,size:v(10,10,10),center:v(),nearClipPlane:.3,farClipPlane:1000,intensity:1,exposureValue:0,hdr:true,
        renderDynamicObjects:false,shadowDistance:100,resolution:128,cullingMask:-1,clearFlags:1,
        backgroundColor:color(.19215686,.30196078,.4745098,0),blendDistance:1,boxProjection:false,
        mode:0,importance:1,refreshMode:0,timeSlicingMode:0,bakedTexture:null,customBakedTexture:null,realtimeTexture:null});
    // A scene can contain hundreds of static renderers. Invalidate their
    // overlap query when a volume changes, and keep image uploads independent
    // so a realtime probe can refresh without repeating all those queries.
    const poses=new WeakMap(),cache=new WeakMap();
    let version=0,activeCount=0,blend=true,project=true;
    function prepare(){
        const policy=S.lightProfile();
        if(blend!==policy.blendProbes||project!==policy.boxProbes){
            blend=policy.blendProbes;
            project=policy.boxProbes;
            version++;
        }
        activeCount=0;
        for(const n of all)if(n.probeActive){
            const pose=S.world(n);
            if(poses.get(n)!==pose){poses.set(n,pose);version++}
            activeCount++;
        }
    }
    function binding(n,slot){
        if(activeCount){
            const box=S.rendererBounds(n),usage=(n.renderFlags||n.raw?.renderFlags)?.[4]??1;
            let entry=cache.get(n);
            if(!entry||entry.version!==version||entry.usage!==usage||entry.box!==box){
                const list=[];
                // The shader reads only the first probe when URP blending
                // is off. GetClosestReflectionProbes still reports the
                // renderer selection, independent of the shader variant.
                if(usage)closest(n,box,list,blend?usage:3);
                const picks=[];
                for(const hit of list){
                    if(!(hit.weight>0))continue;
                    const subject=hit.probe.$node,h=subject.reflection,b=bounds(subject);
                    picks.push({subject,weight:hit.weight,position:S.world(subject).p,lo:b.min,hi:b.max,box:project&&h.boxProjection});
                }
                cache.set(n,entry={usage,box,picks,version});
            }
            return entry.picks[slot];
        }
    }
    function attach(n,row={}){
        if(n.reflection)throw S.exception('ReflectionProbe already attached');
        const item=S.attach(n,'ReflectionProbe');
        item.$enabled=row.enabled!==false;
        const state=n.reflection={...defaults(),...row};
        delete state.enabled;
        for(const k of ['center','size'])if(row[k])state[k]=v(...row[k]);
        if(row.backgroundColor)state.backgroundColor=color(...row.backgroundColor);
        for(const k of ['bakedTexture','customBakedTexture','realtimeTexture'])state[k]=texture(row[k]);
        all.add(n);
        return item;
    }
    function snapshot(n){
        const state=n.reflection;
        const raw={...state,enabled:n.components.ReflectionProbe.$enabled};
        for(const k of ['center','size','backgroundColor'])raw[k]=ar(state[k]);
        for(const k of ['bakedTexture','customBakedTexture','realtimeTexture'])raw[k]=state[k]?.id;
        if(n.ownedReflection)raw.realtimeTexture=null;
        return raw;
    }
    function activate(n,on){
        const item=n.components.ReflectionProbe;
        on=!!(on&&item?.$enabled&&!item.$dead&&!n.prefab&&!n.dead);
        if(!!n.probeActive===on)return;
        n.probeActive=on;version++;
        n.needsReflection=on;
        S.broadcast(events.reflectionProbeChanged,[item,on?0:1]);
    }
    function release(n){
        activate(n,false);
        all.delete(n);
        for(const [id,j] of jobs)if(j.n===n)jobs.delete(id);
        if(n.ownedReflection)S.targets.release(n.ownedReflection,true);
        n.ownedReflection=null;n.reflection=null;
    }
    function bounds(n){
        const h=n.reflection,center=add(S.world(n).p,h.center),size=copy(h.size),extents=scale(size,.5);
        return {center,size,extents,min:sub(center,extents),max:add(center,extents)};
    }
    function closest(n,box,list,override){
        if(!list)throw S.exception('Missing ReflectionProbeBlendInfo list','System.ArgumentNullException');
        list.length=0;
        const usage=override??(n.renderFlags||n.raw.renderFlags)?.[4]??1;
        if(!usage)return;
        const hits=[];
        for(const node of all){
            if(!node.probeActive)continue;
            const b=bounds(node);
            let amount=1;
            for(const k of ['x','y','z']){
                const overlap=Math.min(box.max[k],b.max[k])-Math.max(box.min[k],b.min[k]);
                if(overlap<0){amount=-1;break}
                if(box.size[k]>0)amount*=overlap/box.size[k];
            }
            if(amount>=0)hits.push({node,b,amount,importance:node.reflection.importance});
        }
        if(!hits.length)return;
        hits.sort((a,b)=>b.importance-a.importance||b.amount-a.amount||a.node.id-b.node.id);
        const [a,b]=hits;
        const inside=(a,b)=>['x','y','z'].every(k=>a.b.min[k]>=b.b.min[k]&&a.b.max[k]<=b.b.max[k]);
        let left=1,right=0;
        if(usage!==3){
            if(!b)left=usage===2?a.amount:1;
            else{
                if(a.importance>b.importance||inside(a,b)&&!inside(b,a))left=a.amount;
                else if(inside(b,a)&&!inside(a,b))left=1-b.amount;
                else left=a.amount+b.amount?a.amount/(a.amount+b.amount):.5;
                right=1-left;
                if(usage===2){left=Math.min(left,a.amount);right=Math.min(right,b.amount)}
            }
        }
        const push=(x,weight)=>list.push({$type:'Rendering.ReflectionProbeBlendInfo',$struct:true,
            probe:x.node.components.ReflectionProbe,weight});
        push(a,left);
        if(b)push(b,right);
    }
    function current(state){
        return live(state.mode===1?state.realtimeTexture:state.mode===2?state.customBakedTexture:state.bakedTexture);
    }
    function output(n){
        const h=n.reflection;
        if(live(h.realtimeTexture)&&!n.ownedReflection)return h.realtimeTexture;
        const edge=Math.min(1024,Math.max(1,h.resolution));
        if(live(n.ownedReflection)&&n.ownedReflection.width===edge&&n.ownedReflection.hdr===h.hdr)return n.ownedReflection;
        if(n.ownedReflection)S.targets.release(n.ownedReflection,true);
        const descriptor=S.targets.descriptor([edge,edge,24,h.hdr?2:0],true);
        descriptor.dimension=4;descriptor.useMipMap=true;
        const t=S.targets.make([descriptor],false,'');
        t.name=n.name+' reflection';t.hdr=h.hdr;
        h.realtimeTexture=n.ownedReflection=t;
        return t;
    }
    function schedule(n,destination){
        if(!n.probeActive)return -1;
        const h=n.reflection;
        if(!destination&&h.mode!==1)return -1;
        const target=destination||output(n);
        if(!target.target||!S.cubes.owned(target))return -1;
        for(const [id,job] of jobs)if(job.n===n&&job.target===target&&!complete(job))return id;
        S.targets.create(target);
        const id=++sequence;
        // Keep one generation in flight per target. Later requests cannot
        // overwrite an unfinished face of a time-sliced capture.
        jobs.set(id,{n,target,next:0,last:null,mode:h.timeSlicingMode,
            info:{near:h.nearClipPlane,far:h.farClipPlane,clearFlags:h.clearFlags,
                mask:h.cullingMask,color:true,clear:ar(h.backgroundColor)}});
        return id;
    }
    function tick(){
        for(const n of all)if(n.probeActive){
            const h=n.reflection;
            if(h.mode===1&&(h.refreshMode===1||h.refreshMode===0&&n.needsReflection))schedule(n);
            n.needsReflection=false;
        }
        for(const [id,job] of jobs){
            if(complete(job)||job.target.$dead||job.n.dead){
                if(!job.n.dead&&!job.target.$dead&&job.n.reflection?.mode===1)
                    job.n.reflection.exposureValue=S.post?.probeExposure?.(job.n)??0;
                jobs.delete(id);continue;
            }
            if(job.last!=null)continue;
            const one=job.mode===1;
            if(!S.cubes.capture(job.n,job.info,job.target,one?1<<job.next:63)){
                jobs.delete(id);continue;
            }
            if(!one||++job.next===6)job.last=S.time.frameCount;
        }
    }
    function sky(){
        const mode=S.harmonics?.setting('get_defaultReflectionMode')??config.defaultReflectionMode;
        return (mode===1&&texture(custom))||texture(config.sky);
    }
    function setting(name,value){
        const key=name.slice(4);
        if(key==='customReflection'||key==='customReflectionTexture'){
            if(name.startsWith('get_')){
                const out=texture(custom);
                if(key==='customReflection'&&out&&out.$type!=='Cubemap')
                    throw S.exception('The assigned reflection is not a Cubemap. Use customReflectionTexture.');
                return out;
            }
            if(value&&!S.cubes.owned(value))throw S.exception('Use a cube texture for custom reflection');
            custom=value?.id;
        }else return S.harmonics.setting(name,value);
    }
    function call(name,n,args){
        const [a,b,c,d]=args,key=name.slice(4);
        if(name.startsWith('add_')||name.startsWith('remove_')){
            const id=name.slice(name.indexOf('_')+1);
            events[id]=S.combine(events[id],a,name.startsWith('remove_'));
            return;
        }
        if(name==='get_minBakedCubemapResolution')return config.min;
        if(name==='get_maxBakedCubemapResolution')return config.max;
        if(name==='get_defaultTexture')return sky();
        if(name==='get_defaultTextureHDRDecodeValues')return q(...config.decode);
        if(name==='BlendCubemap')return S.cubes.blend(a,b,c,d);
        if(name==='UpdateCachedState'){
            for(const node of all)activate(node,S.active(node));
            const id=sky();
            if(last!==id){
                last=id;
                S.broadcast(events.defaultReflectionTexture,[id]);
                if(!id||id.$type==='Cubemap')S.broadcast(events.defaultReflectionSet,[id]);
            }
            return;
        }
        const h=n.reflection;
        if(name==='Reset'){
            if(n.ownedReflection)S.targets.release(n.ownedReflection,true);
            n.ownedReflection=null;n.reflection=defaults();n.needsReflection=true;return;
        }
        if(name==='RenderProbe')return schedule(n,a);
        if(name==='IsFinishedRendering'){
            const job=jobs.get(a);
            return +(a>0&&a<=sequence&&(!job||job.n===n&&complete(job)));
        }
        if(name==='get_bounds')return bounds(n);
        if(name==='get_texture')return current(h);
        if(name==='get_textureHDRDecodeValues')return q(1,1,0,0);
        if(!(key in h))throw S.exception('Unknown ReflectionProbe member '+name);
        if(name.startsWith('get_'))return key.endsWith('Texture')?live(h[key]):typeof h[key]==='boolean'?+h[key]:copy(h[key]);
        if(key==='realtimeTexture'&&n.ownedReflection&&a!==n.ownedReflection){
            S.targets.release(n.ownedReflection,true);
            n.ownedReflection=null;
        }
        if(key==='mode'||key==='refreshMode'||key==='resolution'||key==='hdr')n.needsReflection=true;
        version++;
        if(key==='importance')h[key]=Math.max(0,a<<16>>16);
        else h[key]=typeof h[key]==='boolean'?!!a:copy(a);
    }
    return {prepare,binding,attach,snapshot,activate,release,closest,bounds,tick,setting,call,sky,current,all};
}
