// Sample the exported motion curves without advancing the controller,
// sending events or evaluating user code a second time.
function polyMotionTargets(M,S,step,key,blend){
    const {v,q,add,sub,mul,rotate,inv,product,qnorm,clamp,copy}=M;
    const origin=()=>({p:v(),q:q()});
    const combine=(w,d,s)=>({p:add(w.p,rotate(w.q,mul(s,d.p))),q:qnorm(product(w.q,d.q))});
    function relative(w,end){
        const p=rotate(inv(w.q),sub(end.p,w.p)),s=w.s;
        return {p:v(s.x?p.x/s.x:0,s.y?p.y/s.y:0,s.z?p.z/s.z:0),q:qnorm(product(inv(w.q),end.q))};
    }
    function landmark(c,k,t,part){
        if(!part||!k.clip.human)return origin();
        const {variants,fallback}=k.clip.human;
        const tracks=variants[k.flags]||variants[fallback];
        const point=part===1?{p:tracks.bodyP,q:tracks.bodyQ}:tracks.landmarks?.[part-2];
        if(!point?.p||!point.q)return origin();
        const rot=key(point.q,t,true),p=key(point.p,t,false);
        const heel=part===2?c.leftFeetBottomHeight:part===3?c.rightFeetBottomHeight:0;
        return {p:heel?add(p,rotate(rot,v(0,-heel,0))):p,q:rot};
    }
    function predict(c,data,from,to,part){
        let sum=0,delta=null,local=null;
        for(const k of data.clips){
            if(k.weight<=0)continue;
            const sign=k.speed<0?-1:1;
            const start=(from+data.phase)*sign+k.offset,end=(to+data.phase)*sign+k.offset;
            const t=data.loop?end-Math.floor(end):clamp(end);
            const share=k.weight/(sum+=k.weight);
            delta=blend(delta,step(k.clip,k.flags,start,end,data.loop),share);
            if(part)local=blend(local,landmark(c,k,t,part),share);
        }
        return {delta:delta||origin(),local:local||origin()};
    }
    // The animation stream stores the Avatar's landmark axes. Public
    // targetRotation projects that same sample into the selected IK frame
    // immediately, including between SetTarget and the next evaluation.
    const d=Math.SQRT1_2,sole=q(.5,-.5,.5,.5);
    const axes=[null,null,sole,sole,q(d,0,d,0),q(0,d,0,d)];
    function select(c,part,time){
        const layer=c.layers[0];
        c.motion.query={part,time,owner:layer.request?null:layer.current};
    }
    function sample(h,pose,part){
        const basis=axes[part];
        h.target={p:pose.p,q:basis?qnorm(product(pose.q,inv(basis))):pose.q};
    }
    function reset(c){
        c.motion.match=c.motion.base=c.motion.query=null;
        const w=S.world(c.$node);
        c.motion.target={p:copy(w.p),q:copy(w.q)};
    }
    function observe(c,l,a){
        if(l.index!==0)return;
        c.motion.base={data:a.data,from:a.from,to:a.to,item:a.owner,transition:!!l.blend};
    }
    function request(c,args){
        const h=c.motion;
        if(!h||h.match||!c.layers[0]?.current)return;
        const [p,r,part,mask,start,end=1,complete=1]=args;
        if(!p||!r||!mask||part<0||part>5||(!c.human&&part>0)||
           !Number.isFinite(start)||!Number.isFinite(end)||start>=end)return;
        if(c.rootMotion)select(c,part,end);
        const axes=mask.m_PositionXYZWeight||v();
        h.match={p:copy(p),q:qnorm(r),part,start,end,complete:!!complete,
            axes:v(clamp(axes.x),clamp(axes.y),clamp(axes.z)),turn:clamp(mask.m_RotationWeight),
            owner:c.layers[0].request?null:c.layers[0].current};
    }
    // Each frame weights the remaining error in the current root's
    // axes. The deadline is inclusive, including a step that lands on
    // the start time. A partial mask is applied at every update.
    function correct(task,w,goal,natural,amount){
        const local=rotate(inv(w.q),sub(task.p,goal.p));
        const p=add(natural.p,rotate(w.q,M.scale(mul(local,task.axes),amount)));
        const turn=product(task.q,inv(goal.q));
        const t=amount*task.turn,sign=turn.w<0?-t:t;
        const twist=qnorm(q(turn.x*sign,turn.y*sign,turn.z*sign,1-t+turn.w*sign));
        return {p,q:qnorm(product(twist,natural.q))};
    }
    function adjust(c,delta){
        const h=c.motion,base=h.base,task=h.match;
        // Disabling application leaves a queued request observable, but
        // does not evaluate it or advance the predicted target.
        if(!c.rootMotion)return delta;
        if(!base||(!h.query&&!task)){
            const w=S.world(c.$node);
            sample(h,delta?combine(w,delta,w.s):{p:copy(w.p),q:copy(w.q)},0);
            return delta;
        }
        const {from,to,data,item,transition}=base,n=c.$node,w=S.world(n);
        if(h.query){
            const q=h.query;
            q.owner=q.owner||item;
            // SetTarget takes an absolute normalized time, including loops
            // already traversed. MatchTarget uses a relative interval.
            const targetTime=data.loop?q.time:clamp(q.time);
            const aim=predict(c,data,from,targetTime,q.part);
            sample(h,combine(combine(w,aim.delta,w.s),aim.local,w.s),q.part);
            // A new state produces one last sample, then resets the
            // selection. Manual updates within one state retain it.
            if(item!==q.owner)h.query=null;
        }
        if(!task)return delta;
        if(!task.started){
            task.started=true;
            task.owner=task.owner||item;
            if(data.loop){
                const phase=from-Math.floor(from);
                const shift=Math.floor(from)+(phase>=task.end?1:0);
                task.start+=shift;task.end+=shift;
            }else if(from>=task.end){h.match=null;return delta}
        }
        const cut=transition||item!==task.owner||c.layers[0]?.current!==task.owner;
        if(cut||task.finish){
            h.match=null;
            if(!task.finish&&!task.complete)return delta;
            const prior=task.last||base;
            const future=predict(c,prior.data,prior===base?from:prior.to,task.end,task.part);
            const end=combine(w,future.delta,w.s);
            const placed=correct(task,w,combine(end,future.local,w.s),end,1);
            return {...delta,...relative(w,placed),jump:true};
        }
        task.last=base;
        if(to<task.start||to<=from)return delta;
        const future=predict(c,data,from,task.end,task.part);
        const end=combine(w,future.delta,w.s);
        const goal=combine(end,future.local,w.s);
        const amount=clamp((to-from)/(task.end-from));
        // Keep the full measured stride in the old root's frame. If
        // the tick crosses the deadline, applying its tail after the
        // turn would rotate the overshoot for a second time.
        const natural=combine(w,delta||origin(),w.s);
        const result=correct(task,w,goal,natural,amount);
        if(h.query){
            const q=h.query,aim=predict(c,data,to,data.loop?q.time:clamp(q.time),q.part);
            sample(h,combine(combine(result,aim.delta,w.s),aim.local,w.s),q.part);
        }
        if(to>=task.end)h.match=null;
        return {...delta,...relative(w,result)};
    }
    function call(c,name,args){
        const h=c.motion;
        switch(name){
            case 'SetTarget':
                if(c.rootMotion&&args[0]>=0&&args[0]<=5&&Number.isFinite(args[1]))
                    select(c,args[0],args[1]);
                return;
            case 'get_targetPosition':return copy(h.target?.p||v());
            case 'get_targetRotation':{
                const r=h.target?.q||q(),basis=axes[h.query?.part];
                return basis?qnorm(product(r,basis)):copy(r);
            }
            case 'MatchTarget':return request(c,args);
            case 'InterruptMatchTarget':
                if(h.match){
                    if(c.rootMotion&&(args[0]??1))h.match.finish=true;
                    else h.match=null;
                }
                return;
            case 'get_isMatchingTarget':return +(!!h.match&&!h.match.finish);
            default:throw Error('Animator.'+name);
        }
    }
    return {reset,observe,adjust,call};
}
