// Unity resolves muscle limits, Avatar proportions, foot IK and mirroring
// during export. The Lens samples compact local poses and integrates the
// relative root step, so a game can still steer its Animator at runtime.
function polyHumanMotion(M,S){
    const {v,q,add,sub,mul,scale,mix,copy,rotate,product,inv,qnorm,slerp,clamp}=M;
    const {rigs,clips}=S.doc.humanoid||{};
    const feet=S.doc.groundFeet?polyGroundFeet(M,S,key):null;
    const ik=S.doc.humanoidIK?polyHumanoidIK(M,S):null;
    const targets=S.doc.motionTargets?polyMotionTargets(M,S,step,key,blend):null;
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
        c.feetPivotActive=data.feetPivotActive??1;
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
        h.previous=h.pending=h.mixer=h.rootP=h.rootQ=null;
        if(targets)targets.reset(c);
        c.deltaPosition=v();c.deltaRotation=q();c.velocity=v();c.angularVelocity=v();
    }
    function mask(h,root,parts,exclude){
        if(parts.includes(0))exclude(root.id);
        for(let i=0;i<h.nodes.length;i++){
            if(h.nodes[i]&&parts.includes(h.rig.regions?.[i]))exclude(h.nodes[i].id);
        }
    }
    // The exporter shares one clock across densely keyed joints. Expand
    // a channel once per scene, including when several actors use the clip.
    const decoded=new WeakMap();
    const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let digits;
    function unpack(row,times){
        const source=row[2];
        if(typeof source!=='string')return source;
        if(decoded.has(row))return decoded.get(row);
        if(!digits){
            digits=new Int16Array(128).fill(-1);
            for(let i=0;i<64;i++)digits[alphabet.charCodeAt(i)]=i;
        }
        function invalid(){throw S.exception('Invalid humanoid keyframe channel')}
        let at=0;
        function read(){
            let n=0;
            for(let shift=0;shift<=30;shift+=5){
                const d=digits[source.charCodeAt(at++)];
                if(!(d>=0)||shift===30&&d>3)invalid();
                n|=(d&31)<<shift;
                if(d<32)return n>>>0;
            }
            invalid();
        }
        const count=read(),stride=row[1]?5:4;
        if(!times||count<2||count>times.length||count*stride>source.length-at)invalid();
        const result=new Float32Array(stride*count);
        const step=[0,0,0,0,0],value=[0,0,0,0,0];
        let index=0;
        for(let i=0;i<result.length;i+=stride){
            const gap=read();
            index+=gap;
            if((i===0)!==(gap===0)||index>=times.length)invalid();
            result[i]=times[index];
            for(let k=1;k<stride;k++){
                const n=read();
                step[k]=(step[k]+((n>>>1)^-(n&1)))|0;
                value[k]=(value[k]+step[k])|0;
                result[i+k]=value[k]/1e7;
            }
        }
        if(at!==source.length||index!==times.length-1)invalid();
        decoded.set(row,result);
        return result;
    }
    function bind(c,raw,groups){
        const h=c.human||c.$node?.animator?.human;
        const variants=h&&clips[raw.human]?.[h.index];
        if(!variants)return null;
        const fallback=+Object.keys(variants)[0];
        for(const mode of Object.keys(variants)){
            for(const row of variants[mode].channels){
                const [index,rotation]=row;
                const n=h.nodes[index];
                if(!n)continue;
                const key=rotation?'q':'p',id=n.id+'_'+key;
                const prop=c.props[id]||(c.props[id]={id,n,key,rest:copy(n[key])});
                const group=groups[id]||(groups[id]={prop,tracks:[]});
                (group.human||(group.human=[]))[mode]=unpack(row,variants[mode].clock);
            }
        }
        return {variants,fallback};
    }
    function pose(clip,channel,t,flags){
        const mode=clip.human.variants[flags]?flags:clip.human.fallback;
        const values=channel.human[mode];
        return values?key(values,t,channel.prop.key==='q'):copy(channel.prop.rest);
    }
    // Measure a sole's step in its own previous frame. The joint pose and
    // the relative step are separate quantities when a mixer changes weight.
    function soleStep(tracks,first,last,delta){
        return tracks.map(k=>{
            const sample=t=>({p:key(k.p,t,false),q:key(k.q,t,true)});
            const a=sample(first),b=sample(last),step=concat(inverse(a),concat(delta,b));
            return {p:b.p,q:b.q,shift:step.p,turn:step.q};
        });
    }
    function setPivot(delta,absolute=0){
        const [left,right]=delta.soles;
        const length=a=>Math.hypot(a.x,a.y,a.z);
        const l=length(left.shift),r=length(right.shift);
        // An absolute placement has no preferred support foot of its own.
        const w=l+r>1e-7?l/(l+r):delta.pivotWeight??.5;
        delta.pivotWeight=mix(w,.5,absolute);
        delta.pivot=add(left.p,scale(sub(right.p,left.p),delta.pivotWeight));
        return delta;
    }
    function mixSoles(a,b,t,lerp){
        if(!a||!b)return a||b;
        function turn(x,y){
            const k=(x.x*y.x+x.y*y.y+x.z*y.z+x.w*y.w)<0?-t:t;
            return qnorm(q(x.x*(1-t)+y.x*k,x.y*(1-t)+y.y*k,x.z*(1-t)+y.z*k,x.w*(1-t)+y.w*k));
        }
        return a.map((x,i)=>{
            const y=b[i];
            return {p:lerp(x.p,y.p),q:turn(x.q,y.q),shift:lerp(x.shift,y.shift),turn:turn(x.turn,y.turn)};
        });
    }
    function step(clip,flags,from,to,loop,placement=false){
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
        if(placement){
            const end=i?concat(cycles(concat(at(1),inverse(at(0))),i),b):b;
            delta.placement=concat(inverse(at(0)),end);
        }
        if(tracks.mix)delta.recipe={tracks,time:t};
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
        if(tracks.soles){
            delta.soles=soleStep(tracks.soles,clamp(from-i),t,delta);
            setPivot(delta);
        }
        return delta;
    }
    function blend(a,b,t,absolute=0){
        if(!a&&!b)return null;
        if(t>=1)return absolute&&b?.soles?setPivot({...b},absolute):b;
        if(t<=0)return a;
        const left=a||identity(),right=b||identity();
        const mixV=(x,y)=>add(x,scale(sub(y,x),t));
        const result={p:mixV(left.p,right.p),q:slerp(left.q,right.q,t),gravity:mix(left.gravity||0,right.gravity||0,t),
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
        if(a?.recipe&&b?.recipe)result.recipe={left:a.recipe,right:b.recipe,weight:t};
        if(a?.soles||b?.soles){
            result.soles=mixSoles(a?.soles,b?.soles,t,mixV);
            setPivot(result,absolute);
        }
        return result;
    }
    function layer(c,l,a,b,fraction){
        if(targets&&(c.motion.match||c.motion.query))targets.observe(c,l,a);
        l.retargeted=null;
        if(l.excluded[c.$node.id]||!l.weight)return;
        let next=b?blend(a.delta,b.delta,fraction):a.delta;
        if(!next)return;
        const h=c.motion;
        if(c.human&&!l.index&&(a.seek||b||h.previous?.contact))
            next=anchor(c,a,b,next,fraction);
        if(next.recipe?.left&&c.human&&!l.layer.additive&&a.data?.influence===1&&(!b||b.data?.influence===1)){
            if(!h.mixer)h.mixer=S.muscles.mixer(c,unpack,key);
            l.retargeted=h.mixer(next);
        }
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
    function support(c,delta,previous,weight){
        const contact=weight*(c.feetPivotActive??1);
        if(!delta?.soles||!previous?.pivot||!(contact>0))return delta;
        // Recover the start of this step in each foot's previous axes.
        // Differencing two already blended poses would add an extra stride
        // whenever the weight changes, including the first frame off a track.
        const {p,q}=delta;
        const [l,h]=delta.soles.map(s=>sub(s.p,rotate(product(s.q,inv(s.turn)),s.shift)));
        const start=add(l,scale(sub(h,l),previous.pivotWeight));
        const anchored=sub(previous.pivot,rotate(q,start));
        const correction=rotate(q,sub(anchored,p));
        // Elevation follows the authored climb or controller gravity.
        correction.y=0;
        return {...delta,p:add(p,scale(correction,contact))};
    }
    // The animation stream stores avatar-scaled sole coordinates for
    // jobs and IK. The Animator controller plants the actual foot bottom.
    // Rebase both ends of a step in the same frame before mixing.
    function contact(c,delta){
        const scale=c.human.rig.scale??1;
        if(scale===1)return delta;
        const soles=delta.soles.map((f,i)=>{
            const height=(i?c.rightFeetBottomHeight:c.leftFeetBottomHeight)||0;
            const offset=v(height*(1-scale),0,0);
            return {...f,p:add(f.p,rotate(f.q,offset)),shift:add(f.shift,sub(rotate(f.turn,offset),offset))};
        });
        return setPivot({p:delta.p,q:delta.q,soles});
    }
    function anchor(c,a,b,next,fraction){
        const h=c.motion,prior=h.previous;
        if(!prior?.soles||!next.soles||!c.feetPivotActive)return next;
        const before=prior.contact||contact(c,prior);
        const now=b&&a.delta?.soles&&b.delta?.soles?
            blend(contact(c,a.delta),contact(c,b.delta),fraction):contact(c,next);
        const placed=support(c,now,before,1);
        // Animator.Play re-anchors the feet even on Update(0).
        return {...next,p:placed.p,jump:!!a.seek&&!b,contact:b&&fraction<1?now:null};
    }
    function commit(c,dt,culled=false){
        const h=c.motion,n=c.$node;
        let delta=h.pending;
        h.rootP=h.rootQ=null;
        if(dt&&c.human&&delta?.soles){
            const weight=delta.placed?delta.support:(h.previous?.placed?1:0);
            if(weight)delta=support(c,delta,h.previous,weight);
        }
        if(targets){delta=targets.adjust(c,delta);h.base=null}
        h.pending=null;h.previous=delta;
        c.gravityWeight=delta?.gravity||0;c.animationDelta=dt;
        const callback=n.scripts.some(s=>s.$running&&!s.$dead&&!s.$retiring&&
            Number.isInteger(S.doc.types?.[s.$type]?.OnAnimatorMove));
        c.trackRoot=callback||c.rootMotion;
        c.deltaPosition=v();c.deltaRotation=q();c.velocity=v();c.angularVelocity=v();c.applied=false;
        if(delta&&(callback||c.rootMotion)&&(dt!==0||delta.placed||delta.jump)){
            const world=S.world(n);
            c.deltaPosition=rotate(world.q,mul(world.s,delta.p));
            let r=qnorm(delta.q);
            if(r.w<0)r=q(-r.x,-r.y,-r.z,-r.w);
            c.deltaRotation=r;
            if(dt!==0)c.velocity=scale(c.deltaPosition,1/dt);
            const length=Math.hypot(r.x,r.y,r.z);
            if(length>1e-9&&dt!==0)c.angularVelocity=scale(v(r.x,r.y,r.z),2*Math.atan2(length,r.w)/(length*dt));
        }
        if(callback)S.hook(n,'OnAnimatorMove');
        else if(delta&&c.rootMotion&&(dt!==0||delta.placed||delta.jump))apply(c);
        // The root stream is a snapshot. A Transform write after
        // Animator.Update becomes visible to these getters on the next
        // evaluation, while explicit root setters update the stream.
        if(!n.dead&&!c.$dead){
            const pose=S.world(n);
            h.rootP??=copy(pose.p);h.rootQ??=copy(pose.q);
        }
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
                // The latest sampled stream, controller time and delta
                // remain visible until the next animator evaluation.
                c.rootMotion=!!args[0];
                return;
            case 'set_rootPosition':c.motion.rootP=copy(args[0]);return;
            case 'set_rootRotation':c.motion.rootQ=qnorm(args[0]);return;
            case 'get_rootPosition':return copy(c.motion.rootP||S.world(n).p);
            case 'get_rootRotation':return copy(c.motion.rootQ||S.world(n).q);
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
            case 'get_feetPivotActive':return c.feetPivotActive;
            case 'set_feetPivotActive':c.feetPivotActive=clamp(args[0]);return;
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
                if(targets&&['SetTarget','get_targetPosition','get_targetRotation','MatchTarget','InterruptMatchTarget','get_isMatchingTarget'].includes(name))
                    return targets.call(c,name,args);
                if(ik)return ik.call(c,name,args);
                throw Error('Animator.'+name);
        }
    }
    return {attach,prepare,bind,pose,key,step,blend,layer,commit,solve,call,mask};
}
