// Standalone XRI follow targets. Dynamic input updates one target pose.
// Kinematic and velocity-driven bodies consume it on the physics clock.
function polyXRGrabs(M,S){
    const {v,copy,add,sub,scale,len,unit,inv,product,clamp,slerp}=M;
    const blend=(a,b,t)=>add(a,scale(sub(b,a),t));
    const rotationDelta=(a,b,dt)=>{
        const diff=product(b,inv(a)),axis=v(diff.x,diff.y,diff.z);
        const angle=2*Math.atan2(len(axis),Math.abs(diff.w))*(diff.w<0?-1:1);
        return dt>1e-7?scale(unit(axis),angle/dt):v();
    };
    const bounded=(x,limit)=>{
        const d=len(x);
        return limit>=0&&d>limit?scale(x,limit/d):x;
    };
    function target(x){
        const w=S.world(x.$node);
        return {position:copy(w.p),rotation:copy(w.q),size:copy(x.$node.s)};
    }
    function begin(x){
        const n=x.$node,b=n.body;
        x.follow=target(x);x.ease=0;x.samples=[];x.lastRaw=null;
        if(!b)return;
        x.restore.drag=b.drag;x.restore.angularDrag=b.angularDrag;
        b.kinematic=x.motion.movementType!==0;b.gravity=false;b.drag=b.angularDrag=0;
        b.angular=v();b.velocity=v();
    }
    function sample(x,position,rotation,dt){
        if(!x.config.throw||dt<=1e-7)return;
        const last=x.lastRaw;
        const linear=last?scale(sub(position,last.position),1/dt):v();
        const angular=last?rotationDelta(last.rotation,rotation,dt):v();
        x.samples.push({time:S.time.time,linear,angular});
        if(x.samples.length>20)x.samples.shift();
        x.lastRaw={position:copy(position),rotation:copy(rotation)};
    }
    function step(x,position,rotation,size){
        const dt=S.time.deltaTime,m=x.motion,t=x.follow,c=x.config,n=x.$node;
        sample(x,position,rotation,dt);
        const ease=m.attachEaseInTime>0&&x.ease<=m.attachEaseInTime?x.ease/m.attachEaseInTime:null;
        x.ease+=dt;
        function amount(field){
            if(ease!==null)return ease;
            if(!m['smooth'+field])return 1;
            const rate=m['smooth'+field+'Amount']*dt;
            return rate+(1-rate)*m['tighten'+field];
        }
        if(c.position!==false)t.position=blend(t.position,position,amount('Position'));
        if(c.rotation!==false)t.rotation=slerp(t.rotation,rotation,amount('Rotation'));
        if(c.trackScale!==false)t.size=blend(t.size,size,amount('Scale'));
        n.s=copy(t.size);
        if(!n.body||m.movementType===2){
            if(c.position!==false)S.move(n,copy(t.position));
            if(c.rotation!==false)S.turn(n,copy(t.rotation));
        }
    }
    function fixed(x,dt){
        if(!x.follow||!x.restore||!x.selectors.length||!x.$enabled||!S.active(x.$node))return;
        const n=x.$node,b=n.body,m=x.motion,t=x.follow,c=x.config;
        if(!b||m.movementType===2)return;
        if(m.movementType===1){
            if(c.position!==false)S.move(n,copy(t.position));
            if(c.rotation!==false)S.turn(n,copy(t.rotation));
            return;
        }
        const w=S.world(n);
        if(c.position!==false){
            let delta=scale(sub(t.position,w.p),m.velocityScale/dt);
            if(m.limitLinearVelocity)delta=bounded(delta,m.maxLinearVelocityDelta);
            b.velocity=add(scale(b.velocity,1-m.velocityDamping),delta);
        }
        if(c.rotation!==false){
            let delta=scale(rotationDelta(w.q,t.rotation,dt),m.angularVelocityScale);
            if(m.limitAngularVelocity)delta=bounded(delta,m.maxAngularVelocityDelta);
            b.angular=add(scale(b.angular,1-m.angularVelocityDamping),delta);
        }
    }
    function detach(x,canceled){
        const b=x.$node.body,m=x.motion;
        if(b){
            b.drag=x.restore.drag;b.angularDrag=x.restore.angularDrag;
            b.kinematic=x.restore.kinematic;b.gravity=x.config.forceGravity?1:x.restore.gravity;
            if(canceled||b.kinematic){b.velocity=v();b.angular=v()}
            else if(x.config.throw){
                let linear=v(),angular=v(),sum=0;
                for(let i=x.samples.length-1;i>=0;i--){
                    const s=x.samples[i],age=Math.max(0,S.time.time-s.time),duration=m.throwSmoothingDuration;
                    const t=duration>0?clamp(1-age/duration):1;
                    const weight=m.throwSmoothingCurve&&duration>0?S.curves.evaluate(m.throwSmoothingCurve,t):1;
                    linear=add(linear,scale(s.linear,weight));angular=add(angular,scale(s.angular,weight));
                    sum+=weight;
                    if(age>duration||duration<=0)break;
                }
                b.velocity=sum>1e-6?scale(linear,m.throwVelocityScale/sum):v();
                b.angular=sum>1e-6?scale(angular,m.throwAngularVelocityScale/sum):v();
                if(m.limitLinearVelocity)b.velocity=bounded(b.velocity,m.maxLinearVelocityDelta);
                if(m.limitAngularVelocity)b.angular=bounded(b.angular,m.maxAngularVelocityDelta);
            }
        }
        x.follow=x.samples=x.lastRaw=null;
    }
    const flags={trackPosition:'position',trackRotation:'rotation',trackScale:'trackScale',throwOnDetach:'throw',
        forceGravityOnDetach:'forceGravity',useDynamicAttach:'dynamic'};
    const booleans=new Set('matchAttachPosition matchAttachRotation snapToColliderVolume smoothPosition smoothRotation smoothScale limitLinearVelocity limitAngularVelocity'.split(' '));
    const fields=new Set('attachEaseInTime velocityDamping velocityScale angularVelocityDamping angularVelocityScale smoothPositionAmount tightenPosition smoothRotationAmount tightenRotation smoothScaleAmount tightenScale throwSmoothingDuration throwVelocityScale throwAngularVelocityScale maxLinearVelocityDelta maxAngularVelocityDelta movementType throwSmoothingCurve'.split(' '));
    function handles(name){
        const k=name.slice(4);
        return !!flags[k]||booleans.has(k)||fields.has(k)||k==='attachTransform'||
            ['GetTargetPose','SetTargetPose','GetTargetLocalScale','SetTargetLocalScale'].includes(name);
    }
    function call(x,name,a){
        const k=name.slice(4),set=name.startsWith('set_');
        if(k==='attachTransform'){
            if(set){x.attach=a?.$node?.id||0;return}
            return S.component(S.map[x.attach],'Transform');
        }
        if(flags[k]){
            if(set){x.config={...x.config,[flags[k]]:!!a};return}
            return +!!x.config[flags[k]];
        }
        if(fields.has(k)||booleans.has(k)){
            if(set){
                x.motion[k]=booleans.has(k)?!!a:a;
                if(k==='movementType'&&x.restore&&x.$node.body)x.$node.body.kinematic=a!==0;
                return;
            }
            return booleans.has(k)?+!!x.motion[k]:x.motion[k];
        }
        const t=x.follow||target(x);
        if(name==='GetTargetPose')return {position:copy(t.position),rotation:copy(t.rotation)};
        if(name==='GetTargetLocalScale')return copy(t.size);
        if(name==='SetTargetLocalScale'){
            t.size=copy(a);x.$node.s=copy(a);
        }else if(name==='SetTargetPose'){
            t.position=copy(a.position);t.rotation=copy(a.rotation);
            if(!x.follow||x.motion.movementType===2){S.move(x.$node,copy(t.position));S.turn(x.$node,copy(t.rotation))}
        }
    }
    return {begin,step,fixed,detach,handles,call};
}
