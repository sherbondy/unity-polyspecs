// Bind an exported clip's relative paths to the specific Animator selected
// by an output. Assets are shared, pose defaults are per target and graph.
function polyClipPlayables(M,S){
    const {q,add,sub,qnorm,product,inv,rotate,vec,clamp}=M;
    const {prepare,bindClip,poseAt,reference,relative,contribute,continuous,assign,tween,events,hasEvents,cues,humans}=S.animation;
    const edits=S.doc.clipEdits?polyClipEdits(M,S,{cues}):null;
    const library=S.doc.clipLibrary||[],assets=[];
    const fail=message=>{throw S.exception('Animation: '+message)};
    function asset(info){
        const id=info.$clip;
        if(!library[id])fail('missing clip '+id);
        return assets[id]||(assets[id]={...info,$clipData:library[id]});
    }
    const masks=(S.doc.avatarMasks||[]).map(a=>({$type:'AvatarMask',$asset:true,name:a.name,paths:a.paths.map(p=>p.slice()),body:(a.body||[]).slice()}));
    const maskAsset=ref=>masks[ref.$avatarMask];
    function maskCall(name,x,a,b){
        if(name==='.ctor')return {$type:'AvatarMask',$asset:true,$clone:true,name:'',paths:[],body:[]};
        if(name==='GetHumanoidBodyPartActive'||name==='SetHumanoidBodyPartActive'){
            if(!Number.isInteger(a)||a<0||a>=13)fail('body part out of range');
            const body=x.body||(x.body=[]),i=body.indexOf(a);
            if(name==='GetHumanoidBodyPartActive')return +(i===-1);
            if(b&&i>=0)body.splice(i,1);
            else if(!b&&i<0)body.push(a);
            return;
        }
        const paths=x.paths;
        if(name==='get_transformCount')return paths.length;
        if(name==='set_transformCount'){
            if(!Number.isInteger(a)||a<0||a>16384)fail('invalid mask size');
            while(paths.length<a)paths.push(['',false]);
            paths.length=a;return;
        }
        if(name==='AddTransformPath'||name==='RemoveTransformPath'){
            const names=[];
            let n=a?.$node;
            if(!n)fail('mask transform required');
            while(S.map[n.parent]){names.unshift(n.name);n=S.map[n.parent]}
            const entries=[];
            function collect(node,path){
                entries.push(path);
                if(b===undefined||b)for(const child of S.childNodes(node))collect(child,path?path+'/'+child.name:child.name);
            }
            collect(a.$node,names.join('/'));
            if(name==='AddTransformPath'){
                if(paths.length+entries.length>16384)fail('mask size limit exceeded');
                for(const p of entries)paths.push([p,true]);
            }else{
                const removed=new Set(entries);
                x.paths=paths.filter(([p])=>!removed.has(p));
            }
            return;
        }
        if(!paths[a])fail('mask transform index out of range');
        if(name==='GetTransformPath')return paths[a][0];
        if(name==='SetTransformPath'){paths[a][0]=b||'';return}
        if(name==='GetTransformActive')return +paths[a][1];
        if(name==='SetTransformActive'){paths[a][1]=!!b;return}
        fail('AvatarMask.'+name);
    }
    // Generic transform masks address descendants. Unity treats the
    // empty path as the animator root, controlled by the root channel.
    function excludedPaths(mask){
        const paths=mask.paths.filter(p=>p[0]&&!p[1]).map(p=>p[0]);
        if(mask.body?.length)paths.body=mask.body.slice();
        return paths;
    }
    function excluded(ctx,paths){
        if(!paths?.length&&!paths?.body?.length)return null;
        if(!ctx.masks.has(paths)){
            const ids=new Set();
            for(const path of paths){
                const target=S.find(path,ctx.$node);
                if(target)ids.add(target.id);
            }
            const h=ctx.$node.animator?.human;
            if(h&&paths.body)humans.mask(h,ctx.$node,paths.body,id=>ids.add(id));
            ctx.masks.set(paths,ids);
        }
        return ctx.masks.get(paths);
    }
    const controllers=[];
    function control(ref){
        const i=ref.$controller;
        if(controllers[i])return controllers[i];
        const raw=S.doc.controllerLibrary?.[i];
        if(!raw)fail('missing controller '+i);
        if(raw.base){
            const overlay={$type:'AnimatorOverrideController',$asset:true};
            configure(overlay,control(raw.base));
            for(const pair of raw.changes)overlay.changes.set(asset(pair.clip),asset(pair.value));
            overlay.name=raw.name;
            return controllers[i]=overlay;
        }
        const clips=raw.config.clips.map(asset);
        const config={...raw.config,clips:clips.map(c=>c.$clipData)};
        return controllers[i]={$type:'RuntimeAnimatorController',$asset:true,name:raw.name,clips,config};
    }
    const values=()=>Object.create(null);
    function bindings(obj){
        return {$node:obj,entry:{p:M.copy(obj.p),q:M.copy(obj.q)},positions:new Map(),props:values(),clips:new Map(),samples:new Map(),baseline:new Map(),motion:new Map(),masks:new WeakMap(),seen:new WeakSet()};
    }
    function bind(ctx,clip){
        if(!clip)return null;
        if(!clip.$clipData)fail('unbound clip '+clip.name);
        const raw=clip.$clipData,prior=ctx.clips.get(clip);
        if(prior&&prior.revision===raw.revision)return prior;
        const data=bindClip(raw,ctx);
        ctx.clips.set(clip,data);
        return data;
    }
    function at(clip,time,flags=0){
        const t=clip.time>0?time/clip.time:0;
        return poseAt(clip,clip.loop?t-Math.floor(t):clamp(t),{},flags);
    }
    function rotation(a,b,t){
        const dot=a.x*b.x+a.y*b.y+a.z*b.z+a.w*b.w;
        const k=dot<0?-t:t;
        return qnorm(q(a.x*(1-t)+b.x*k,a.y*(1-t)+b.y*k,a.z*(1-t)+b.z*k,a.w*(1-t)+b.w*k));
    }
    const interpolate=(prop,a,b,t)=>prop.key==='q'?rotation(a,b,t):tween(prop,a,b,t);
    function mix(prop,entries){
        // Non-rotation channels retain the scale of the weights. If the
        // connected inputs contribute less than one, the rest pose fills it.
        let total=0,chosen,largest=-1,anchor,vector;
        const rest=prop.rest,quat=prop.key==='q';
        const axes=quat?'xyzw':prop.key==='p'||prop.key==='s'?'xyz':rest?.r!=null?'rgba':'';
        if(axes)vector=quat?q(0,0,0,0):axes==='xyz'?M.v():M.color(0,0,0,0);
        let sum=0;
        const scalar=continuous(prop);
        function addValue(value,w){
            if(w<=0)return;
            if(axes){
                if(quat){
                    if(!anchor)anchor=value;
                    if(value.x*anchor.x+value.y*anchor.y+value.z*anchor.z+value.w*anchor.w<0)w=-w;
                }
                for(const axis of axes)vector[axis]+=value[axis]*w;
            }else if(scalar)sum+=value*w;
            else if(w>largest){chosen=value;largest=w}
        }
        for(const e of entries)if(e.pose[prop.id]!==undefined){
            addValue(e.pose[prop.id],e.weight);total+=e.weight;
        }
        if(total<1)addValue(rest,1-total);
        return quat?qnorm(vector):axes?vector:scalar?sum:chosen;
    }
    function offset(ctx,pose,clip,settings){
        if(!settings)return;
        const pivot=ctx.$node.id+'_',p=pivot+'p',r=pivot+'q';
        const first=settings.removeStart?at(clip,0):null;
        const rotation=settings.rotation?vec(settings.rotation):q();
        const delta=first?.[r]?product(rotation,inv(first[r])):rotation;
        if(pose[p])pose[p]=add(rotate(delta,first?.[p]?sub(pose[p],first[p]):pose[p]),vec(settings.position||[0,0,0]));
        if(pose[r])pose[r]=product(delta,pose[r]);
    }
    // Timeline offsets describe a placement in the Animator parent's
    // space. Keep those separate from a clip's frame-to-frame root motion.
    function place(x,s){
        if(!s||!s.rotation&&!s.position)return x;
        const r=s.rotation?vec(s.rotation):q();
        return {p:add(rotate(r,x.p),vec(s.position||[0,0,0])),q:product(r,x.q)};
    }
    function placements(ctx,n,entries){
        let x,total=0;
        for(const e of entries){
            const t=ctx.positions.get(e.src);
            if(!t||e.weight<=0||e.mask?.has(ctx.$node.id))continue;
            const w=t.weight*e.weight;
            const weight=n.layers?clamp(w):w/(total+w);
            if(!x)x=t;
            else x={p:add(x.p,M.scale(sub(t.p,x.p),weight)),q:rotation(x.q,t.q,weight)};
            total=n.layers?total+(1-total)*weight:total+w;
        }
        if(x)ctx.positions.set(n,{p:x.p,q:x.q,weight:clamp(total)});
    }
    function placeMotion(rig,o,ctx,step,lower){
        const target=ctx.positions.get(o.source);
        if(!target)return lower?lower.delta:step;
        const root=ctx.$node,prior=lower?.delta;
        const w=clamp(target.weight*o.weight);
        const t=place(target,o.offset);
        const back=inv(root.q),turn=qnorm(product(back,t.q));
        const distance=M.div(rotate(back,sub(t.p,root.p)),root.s);
        const result=humans.blend(prior,step,w,w)||{};
        // The offset playable produces a local root delta. A controller
        // contributes its own relative step while an output is fading.
        // Leave the final decision to OnAnimatorMove/ApplyBuiltinRootMotion.
        const base=prior?.q||q(),r=rotation(base,turn,w);
        let p=distance;
        if(prior&&w<1){
            p=add(M.scale(prior.p,1-w),M.scale(distance,w));
            // Timeline sets the mixer clock even during ordinary playback.
            // Only the director can distinguish a seek from a moving clip.
            if(step?.soles&&prior.soles&&!o.timelineSeek)
                return {...result,p,q:r,placed:true,support:1-w};
        }else if(w<1){
            const rest=ctx.entry;
            const partial=add(rest.p,M.scale(sub(t.p,rest.p),w));
            p=M.div(rotate(back,sub(partial,root.p)),root.s);
            return {...result,p,q:product(back,rotation(rest.q,t.q,w)),placed:true};
        }
        return {...result,p,q:r,placed:true};
    }
    // A controller playable owns its parameters and layer clocks. Bind
    // its channels to an output without restarting those clocks.
    function createMachine(asset){
        const config=machine(asset);
        if(config.unbound)fail('controller required');
        const c={$enabled:true,asset,config,speed:1,playing:true,fireEvents:1,machineBase:original(asset)};
        prepare(c);
        asset.bound?.add(c);
        return c;
    }
    function sampleMachine(n,ctx,initial){
        const c=n.controller,root=ctx.$node;
        if(c.$node!==root){
            const previous=c.layers,parameters=c.parameters;
            c.$node=root;
            const human=root.animator?.human;
            c.human=human?{index:human.index,rig:human.rig}:null;
            c.motion=c.human||(root.animator?.motion?{}:null);
            prepare(c);
            c.parameters=parameters;
            // Writes made before a playable's first evaluation supply its
            // parameter defaults for subsequent unkeyed states.
            for(const p of Object.values(c.props))if(p.parameter!=null)p.rest=parameters[p.parameter];
            for(let i=0;i<c.layers.length;i++){
                const {weight,current,blend}=previous[i];
                Object.assign(c.layers[i],{weight,current,blend});
            }
        }
        for(const [id,p] of Object.entries(c.props))if(p.parameter==null&&!ctx.props[id])ctx.props[id]=p;
        if(initial){
            const rest=values();
            for(const [id,p] of Object.entries(c.props))if(p.parameter==null)rest[id]=p.rest;
            return rest;
        }
        const result=values();
        const dt=n.frame?.effectivePlayState===1&&n.controllerFrame!==n.g.frame?n.frame.deltaTime*n.frame.effectiveSpeed:0;
        n.controllerFrame=n.g.frame;
        if(c.motion)c.motion.pending=null;
        S.animation.update(c,dt,result);
        if(c.motion?.pending)ctx.motion.set(n,c.motion.pending);
        return result;
    }
    function evaluate(o,stream=null){
        const rig=o.target,root=rig?.$node;
        if(!root||!rig.$enabled||!S.active(root)||!o.source||o.weight<=0)return;
        const ctx=o.binding||(o.binding=bindings(root));
        ctx.samples.clear();ctx.baseline.clear();ctx.motion.clear();ctx.positions.clear();
        function initialize(props){
            for(const id of Object.keys(props)){
                const p=props[id];
                if(!('baseRest' in p))p.baseRest=p.rest;
                const base=stream.defaults[id]??(stream.defaults[id]=p.baseRest);
                p.rest=o.stream===1?(stream.values[id]??base):base;
            }
        }
        if(!stream&&ctx.stacked){
            for(const p of Object.values(ctx.props))if('baseRest' in p)p.rest=p.baseRest;
        }
        ctx.stacked=!!stream;
        function read(n,initial=false,depth=0){
            if(depth>256)fail('clip nesting limit');
            const memo=initial?ctx.baseline:ctx.samples;
            if(memo.has(n))return memo.get(n);
            let pose=values();
            if(n.controller)pose=sampleMachine(n,ctx,initial);
            else if(n.clip){
                const k=bind(ctx,n.clip);
                if(stream)initialize(ctx.props);
                const loop=n.settings?.loop;
                const active=loop==='On'||loop==='Off'?{...k,loop:loop==='On'}:k;
                const flags=n.foot?1:0;
                pose=initial?{...reference(k,flags)}:at(active,n.time,flags);
                if(!initial&&(k.human||k.motionRoot)&&k.time>0){
                    const to=n.time/k.time;
                    const from=n.frame?.seekOccurred||n.frame?.effectivePlayState===0?to:n.previous/k.time;
                    const absolute=!!(n.settings&&k.human);
                    const start=absolute&&!n.timelineSeek?n.previous/k.time:from;
                    const motion=humans.step(k,flags,start,to,active.loop,absolute);
                    ctx.motion.set(n,motion);
                    if(motion?.placement){
                        const x=motion.placement;
                        x.p=M.mul(x.p,root.s);
                        const t=place(x,n.settings);
                        ctx.positions.set(n,{p:t.p,q:t.q,weight:1});
                    }
                }
                if(n.settings)offset(ctx,pose,k,n.settings);
                if(!initial&&hasEvents(k)&&k.time>0){
                    const first=!ctx.seen.has(n);ctx.seen.add(n);
                    const from=n.previous/k.time,to=n.time/k.time;
                    if(first||from!==to)events(rig,k,from,to,active.loop,first,Infinity,cues&&{
                        info:cues.clipInfo(n.clip,n.frame?.effectiveWeight??1),state:cues.emptyState()
                    });
                }
            }else{
                const entries=[],ids=new Set();
                for(let i=0;i<n.inputs.length;i++){
                    const edge=n.inputs[i];
                    if(!edge)continue;
                    const src=edge.src,values=read(src,initial,depth+1);
                    const additive=n.additive?.has(i);
                    const weight=n.layers&&n.single&&n.inputs.length===1?1:n.weights[i];
                    entries.push({pose:values,weight,mask:excluded(ctx,n.masks?.get(i)),first:additive?read(src,true,depth+1):null,src});
                    for(const k of Object.keys(values))ids.add(k);
                }
                if(!initial&&rig.motion){
                    if(ctx.positions.size)placements(ctx,n,entries);
                    let delta=null,total=0;
                    for(const e of entries){
                        if(e.weight<=0||e.mask?.has(root.id))continue;
                        const next=ctx.motion.get(e.src);
                        total+=e.weight;
                        if(n.layers&&!next)continue;
                        delta=humans.blend(delta,next,n.layers?clamp(e.weight):e.weight/total);
                    }
                    if(delta)ctx.motion.set(n,!n.layers&&total<1?humans.blend(null,delta,total):delta);
                }
                for(const id of ids){
                    const prop=ctx.props[id];
                    if(!n.layers){pose[id]=mix(prop,entries);continue}
                    let result=prop.rest;
                    for(const e of entries){
                        const v=e.pose[id];
                        if(v===undefined||e.weight<=0||e.mask?.has(prop.n.id))continue;
                        result=e.first?contribute(prop,result,relative(prop,v,e.first[id]??prop.rest),e.weight):interpolate(prop,result,v,e.weight);
                    }
                    pose[id]=result;
                }
            }
            if(n.job&&!initial){
                if(!n.job.process){pose=values();ctx.motion.delete(n)}
                S.animationJobs.evaluate(rig,ctx,n,pose);
            }
            memo.set(n,pose);
            return pose;
        }
        const result=read(o.source);
        if(o.offset)offset(ctx,result,null,o.offset);
        for(const id of Object.keys(result)){
            const p=ctx.props[id],v=result[id];
            // The stream source supplies missing channels inside the
            // mixer. Output weight always blends over the prior output.
            const base=stream?.values[id]??p.rest;
            const written=o.weight>=1?v:interpolate(p,base,v,o.weight);
            if(stream)stream.values[id]=written;
            assign(p,written);
        }
        if(rig.motion){
            const prior=o.offset&&S.directors?.takeMotion(rig);
            const step=ctx.motion.get(o.source);
            const delta=prior&&rig.motion.pending;
            rig.motion.pending=o.offset&&rig.human?placeMotion(rig,o,ctx,step,prior&&{delta}):
                humans.blend(null,step,clamp(o.weight));
            humans.commit(rig,prior?.dt??(o.source.frame?.deltaTime||0),prior?.culled);
        }
    }
    function original(value){
        return value?.$type==='AnimatorOverrideController'?value.base:value;
    }
    function configure(x,value){
        x.base=original(value)||null;x.changes=new Map();
        x.name=x.base?.name||'';x.bound=new Set();
    }
    function lookup(controller,key){
        return controller.base?.clips.find(c=>typeof key==='string'?c.name===key:c===key);
    }
    function machine(value){
        const base=original(value);
        if(!base)return {unbound:true,clips:[],layers:[],parameters:[]};
        if(!base.config)fail('controller has no exported state machine');
        return value===base?base.config:{...base.config,clips:base.clips.map(clip=>(value.changes.get(clip)||clip).$clipData)};
    }
    function controller(rig,value,changed=false){
        const old=rig.asset;
        if(old===value&&!changed)return;
        const config=machine(value);
        const keep=value?.changes&&value.base&&value.base===rig.machineBase;
        const layers=rig.layers,parameters=rig.parameters,props=rig.props;
        if(old?.bound)old.bound.delete(rig);
        rig.asset=value;rig.machineBase=original(value);
        value?.bound?.add(rig);
        rig.config=config;
        prepare(rig,rig.remap,keep);
        if(keep&&layers){
            rig.parameters=parameters;
            for(let i=0;i<layers.length;i++){
                const {weight,current,blend}=layers[i];
                Object.assign(rig.layers[i],{weight,current,blend});
            }
        }
        // A controller assignment preserves existing transform defaults.
        // Rebuilding an override map binds against the pose at ApplyOverrides.
        if(!changed&&props)for(const key of Object.keys(rig.props)){
            const prior=props[key];
            if(prior&&(keep||prior.parameter==null))rig.props[key].rest=prior.rest;
        }
    }
    function call(type,name,x,args){
        const [a,b]=args;
        if(type==='AvatarMask')return maskCall(name,x,a,b);
        if(type==='AnimationClip'&&name==='SampleAnimation'){
            if(!a?.$node)throw S.exception('go','System.ArgumentNullException');
            // The player requires an Animator on the target of a non-legacy
            // sample. An Animation component or an Animator on a child cannot bind it.
            if(!x.legacy&&!a.$node.components.Animator)return;
            const ctx=bindings(a.$node),clip=bind(ctx,x);
            let time=clip.time>0?b/clip.time:0;
            if(x.wrapMode===4){
                time-=2*Math.floor(time*.5);
                if(time>1)time=2-time;
            }else if(x.wrapMode===2||!x.wrapMode&&clip.loop)time-=Math.floor(time);
            const seconds=x.wrapMode===4||x.wrapMode===2||!x.wrapMode&&clip.loop?time*clip.time:b;
            const pose=poseAt(clip,clamp(time),{},0,false,seconds);
            for(const id of Object.keys(pose))assign(ctx.props[id],pose[id]);
            return;
        }
        if(type==='Animator')return controller(x,a);
        if(name==='.ctor'){
            const o={$type:'AnimatorOverrideController',$asset:true,$clone:true};
            configure(o,a);
            return o;
        }
        const refresh=()=>{for(const rig of Array.from(x.bound))controller(rig,x,true)};
        switch(name){
            case 'get_animationClips':return (x.base?.clips||[]).map(c=>x.changes.get(c)||c);
            case 'get_runtimeAnimatorController':return x.base;
            case 'set_runtimeAnimatorController':{
                const owners=x.bound;
                configure(x,a);x.bound=owners;refresh();return;
            }
            case 'get_overridesCount':return x.base?.clips.length||0;
            case 'get_Item':{const key=lookup(x,a);return key?(x.changes.get(key)||key):null}
            case 'set_Item':{const key=lookup(x,a);if(key){x.changes.set(key,b);refresh()}return}
            case 'GetOverrides':
                a.length=0;
                for(const clip of x.base?.clips||[])
                    a.push({$type:'System.Collections.Generic.KeyValuePair`2',Key:clip,Value:x.changes.get(clip)||null});
                return;
            case 'ApplyOverrides':
                for(const entry of a){
                    const key=lookup(x,entry.Key);
                    if(key)x.changes.set(key,entry.Value);
                }
                refresh();return;
        }
        fail(type+'.'+name);
    }
    return {edits,asset,call,evaluate,control,machine,createMachine,maskAsset,excludedPaths};
}
