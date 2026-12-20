// Unity resolves muscle limits, Avatar proportions, foot IK and mirroring
// during export. The Lens samples compact local poses and integrates the
// relative root step, so a game can still steer its Animator at runtime.
function polyHumanMotion(M,S){
    const {v,q,add,sub,mul,scale,mix,copy,rotate,product,inv,qnorm,slerp,clamp}=M;
    const {rigs,clips}=S.doc.humanoid||{};
    const feet=S.doc.groundFeet?polyGroundFeet(M,S,key):null;
    const ik=S.doc.humanoidIK?polyHumanoidIK(M,S):null;
    const identity=()=>({p:v(),q:q()});
    const concat=(a,b)=>({p:add(a.p,rotate(a.q,b.p)),q:qnorm(product(a.q,b.q))});
    const inverse=a=>{const r=inv(a.q);return {p:rotate(r,scale(a.p,-1)),q:r}};
    function cycles(step,count){
        if(count<0){step=inverse(step);count=-count}
        if(!Number.isSafeInteger(count))throw S.exception('Invalid animation time');
        let result=identity();
        while(count){
            if(count%2)result=concat(result,step);
            count=Math.floor(count*.5);
            if(count)step=concat(step,step);
        }
        return result;
    }
    function key(a,t,rotation){
        const stride=rotation?5:4;
        function value(i){return rotation?q(a[i],a[i+1],a[i+2],a[i+3]):v(a[i],a[i+1],a[i+2])}
        if(a.length===stride-1)return value(0);
        let lo=0,hi=a.length/stride-1;
        if(t<=0)return value(1);
        if(t>=1)return value(hi*stride+1);
        while(hi-lo>1){
            const middle=Math.floor((hi+lo)/2);
            if(a[middle*stride]>t)hi=middle;else lo=middle;
        }
        lo*=stride;hi*=stride;
        const f=(t-a[lo])/(a[hi]-a[lo]);
        if(rotation)return slerp(value(lo+1),value(hi+1),f);
        return v(mix(a[lo+1],a[hi+1],f),mix(a[lo+2],a[hi+2],f),mix(a[lo+3],a[hi+3],f));
    }
    function attach(c,data){
        c.rootMotion=!!data.rootMotion;
        if(data.legacy)return;
        // The motion accumulator is common to both avatar types. A
        // Generic actor never gets the human pose, feet or IK bindings.
        c.motion={};
        if(data.humanRig==null)return;
        const rig=rigs[data.humanRig];
        if(rig)c.motion=c.human={index:data.humanRig,rig};
    }
    function prepare(c){
        const h=c.motion;
        if(c.human)h.nodes=h.rig.paths.map(path=>c.$node.poseRig?.paths[path]||S.find(path,c.$node));
        h.previous=h.pending=null;
        c.deltaPosition=v();c.deltaRotation=q();c.velocity=v();c.angularVelocity=v();
    }
    function mask(h,root,parts,exclude){
        if(parts.includes(0))exclude(root.id);
        for(let i=0;i<h.nodes.length;i++){
            if(h.nodes[i]&&parts.includes(h.rig.regions?.[i]))exclude(h.nodes[i].id);
        }
    }
    function bind(c,raw,groups){
        const h=c.human||c.$node?.animator?.human;
        const variants=h&&clips[raw.human]?.[h.index];
        if(!variants)return null;
        const fallback=+Object.keys(variants)[0];
        for(const mode of Object.keys(variants)){
            for(const [index,rotation,values] of variants[mode].channels){
                const n=h.nodes[index];
                if(!n)continue;
                const key=rotation?'q':'p',id=n.id+'_'+key;
                const prop=c.props[id]||(c.props[id]={id,n,key,rest:copy(n[key])});
                const group=groups[id]||(groups[id]={prop,tracks:[]});
                (group.human||(group.human=[]))[mode]=values;
            }
        }
        return {variants,fallback};
    }
    function pose(clip,channel,t,flags){
        const mode=clip.human.variants[flags]?flags:clip.human.fallback;
        const values=channel.human[mode];
        return values?key(values,t,channel.prop.key==='q'):copy(channel.prop.rest);
    }
    function step(clip,flags,from,to,loop){
        let tracks=clip?.motionRoot;
        if(clip?.human){
            const {variants,fallback}=clip.human;
            tracks=variants[flags]||variants[fallback];
        }
        if(!tracks)return null;
        const at=t=>({p:key(tracks.p,t,false),q:key(tracks.q,t,true)});
        const i=loop?Math.floor(from):0,j=loop?Math.floor(to):0;
        const a=at(clamp(from-i)),t=clamp(to-j);
        const sampled=at(t);
        let b=sampled;
        // Multiply transforms across a wrap. Adding a translation per
        // cycle would move a turning walk along a straight line.
        if(i!==j)b=concat(cycles(concat(at(1),inverse(at(0))),j-i),b);
        const delta=concat(inverse(a),b);
        delta.gravity=tracks.gravity??0;
        if(tracks.feet)delta.feet=feet.read(tracks.feet,t,sampled.q);
        if(tracks.goals)delta.goals=tracks.goals.map(g=>({axes:g.axes&&M.vec(g.axes),
            flex:g.flex&&key(g.flex,t,false),p:key(g.p,t,false),q:key(g.q,t,true),
            hint:key(g.hint,t,false),w:key(g.w,t,false)}));
        if(tracks.pivot){
            delta.pivot=key(tracks.pivot,t,false);
            delta.pivotWeight=key(tracks.pivotWeight,t,false).x;
        }
        if(tracks.bodyP){
            delta.bodyP=key(tracks.bodyP,t,false);delta.bodyQ=key(tracks.bodyQ,t,true);
        }
        return delta;
    }
    function blend(a,b,t){
        if(!a&&!b)return null;
        if(t>=1)return b;
        if(t<=0)return a;
        const left=a||identity(),right=b||identity();
        const mixV=(x,y)=>add(x,scale(sub(y,x),t));
        return {p:mixV(left.p,right.p),q:slerp(left.q,right.q,t),gravity:mix(left.gravity||0,right.gravity||0,t),
            feet:feet?.blend(a?.feet,b?.feet,t),
            goals:a?.goals&&b?.goals?a.goals.map((x,i)=>{
                const y=b.goals[i];
                return {axes:x.axes||y.axes,flex:x.flex&&y.flex?mixV(x.flex,y.flex):x.flex||y.flex,
                    p:mixV(x.p,y.p),q:slerp(x.q,y.q,t),hint:mixV(x.hint,y.hint),w:mixV(x.w,y.w)};
            }):(a||b).goals,
            pivot:a?.pivot&&b?.pivot?mixV(a.pivot,b.pivot):(a||b).pivot,
            pivotWeight:a&&b?mix(a.pivotWeight||0,b.pivotWeight||0,t):(a||b).pivotWeight,
            bodyP:a?.bodyP&&b?.bodyP?mixV(a.bodyP,b.bodyP):a?.bodyP||b?.bodyP,
            bodyQ:a?.bodyQ&&b?.bodyQ?slerp(a.bodyQ,b.bodyQ,t):a?.bodyQ||b?.bodyQ};
    }
    function layer(c,l,a,b,fraction){
        if(l.excluded[c.$node.id]||!l.weight)return;
        const next=b?blend(a.delta,b.delta,fraction):a.delta;
        if(!next)return;
        const h=c.motion;
        if(l.layer.additive&&h.pending){
            const value=concat(h.pending,blend(null,next,l.weight));
            h.pending={...h.pending,...value};
        }else h.pending=blend(h.pending,next,l.weight);
    }
    function apply(c){
        if(c.applied||c.$dead||c.$node.dead)return;
        const n=c.$node,w=S.world(n);
        if(n.character?.$enabled&&S.characters)
            S.characters.applyRoot(n.character,c.deltaPosition,c.animationDelta,c.gravityWeight);
        else S.move(n,add(w.p,c.deltaPosition));
        S.turn(n,qnorm(product(w.q,c.deltaRotation)));
        c.applied=true;
    }
    function commit(c,dt,culled=false){
        const h=c.motion,n=c.$node;
        const delta=h.pending;
        h.pending=null;h.previous=delta;
        c.gravityWeight=delta?.gravity||0;c.animationDelta=dt;
        const callback=n.scripts.some(s=>s.$running&&!s.$dead&&!s.$retiring&&
            Number.isInteger(S.doc.types?.[s.$type]?.OnAnimatorMove));
        c.trackRoot=callback||c.rootMotion;
        c.deltaPosition=v();c.deltaRotation=q();c.velocity=v();c.angularVelocity=v();c.applied=false;
        if(delta&&(callback||c.rootMotion)&&dt!==0){
            const world=S.world(n);
            c.deltaPosition=rotate(world.q,mul(world.s,delta.p));
            let r=qnorm(delta.q);
            if(r.w<0)r=q(-r.x,-r.y,-r.z,-r.w);
            c.deltaRotation=r;
            c.velocity=scale(c.deltaPosition,1/dt);
            const length=Math.hypot(r.x,r.y,r.z);
            if(length>1e-9)c.angularVelocity=scale(v(r.x,r.y,r.z),2*Math.atan2(length,r.w)/(length*dt));
        }
        if(callback)S.hook(n,'OnAnimatorMove');
        else if(delta&&c.rootMotion&&dt!==0)apply(c);
        if(c.listeners)S.animation.listeners.flush(c,'OnStateMove');
        if(c.human&&!culled)solve(c);
    }
    function solve(c){
        if(c.human?.previous?.feet&&!c.$dead&&!c.$node.dead)feet.solve(c,c.human,c.human.previous.feet);
        if(ik&&!c.$dead&&!c.$node.dead)for(const l of c.layers)
            if(l.layer.ikPass&&l.weight>0)ik.evaluate(c,l.index);
    }
    function call(c,name,args){
        const h=c.human,n=c.$node;
        switch(name){
            case 'get_isHuman':return +!!h;
            case 'get_gravityWeight':return c.gravityWeight||0;
            case 'get_humanScale':return h?.rig.scale??1;
            case 'get_applyRootMotion':return +!!c.rootMotion;
            case 'set_applyRootMotion':
                if(!!args[0]!==c.rootMotion){
                    c.rootMotion=!!args[0];
                    S.animation.prepare(c,c.remap);
                }
                return;
            case 'get_rootPosition':return copy(S.world(n).p);
            case 'get_rootRotation':return copy(S.world(n).q);
            case 'get_deltaPosition':case 'get_velocity':case 'get_angularVelocity':return copy(c[name.slice(4)]||v());
            case 'get_deltaRotation':return copy(c.deltaRotation||q());
            case 'ApplyBuiltinRootMotion':if(c.motion&&c.deltaPosition)apply(c);return;
            case 'GetBoneTransform':{
                if(!h)throw S.exception('GetBoneTransform requires a Humanoid Avatar');
                const id=args[0];
                if(!Number.isInteger(id)||id<0||id>=h.rig.links.length)throw S.exception('Human bone index out of range');
                const node=h.nodes[h.rig.links[id]];
                const bone=node?.socket||node;
                return bone&&!bone.dead?S.component(bone,'Transform'):null;
            }
            case 'get_pivotWeight':return h?.previous?.pivotWeight||0;
            case 'get_pivotPosition':{
                if(!h||!c.trackRoot)return v();
                const w=S.world(n),pivot=h.previous?.pivot;
                return pivot?add(w.p,rotate(w.q,mul(w.s,pivot))):copy(w.p);
            }
            case 'get_bodyPosition':case 'get_bodyRotation':{
                if(!h)throw S.exception('Body pose requires a Humanoid Avatar');
                const w=S.world(n),pose=h.previous;
                if(name==='get_bodyPosition')return pose?add(w.p,rotate(w.q,mul(w.s,pose.bodyP))):copy(w.p);
                return pose?qnorm(product(w.q,pose.bodyQ)):copy(w.q);
            }
            default:
                if(ik)return ik.call(c,name,args);
                throw Error('Animator.'+name);
        }
    }
    return {attach,prepare,bind,pose,step,blend,layer,commit,solve,call,mask};
}
