// Unity orders the attached rigidbody first and measures positive relative
// rotation towards the connected body. A missing connection means the world.
// Only TargetJoint2D uses Box2D's ground -> dragged body convention.
function polyJoints2D(M,S,B,world,ground){
    const {v2,rad,deg,copy}=M;
    const built=new Map();
    const types={
        HingeJoint2D:B.b2RevoluteJointDef,SliderJoint2D:B.b2PrismaticJointDef,WheelJoint2D:B.b2WheelJointDef,
        DistanceJoint2D:B.b2DistanceJointDef,SpringJoint2D:B.b2DistanceJointDef,
        RelativeJoint2D:B.b2MotorJointDef,TargetJoint2D:B.b2MouseJointDef,
        FrictionJoint2D:B.b2FrictionJointDef,FixedJoint2D:B.b2WeldJointDef
    };
    const anchored=type=>type!=='TargetJoint2D'&&type!=='RelativeJoint2D';
    function matches(c,type){return !c.$dead&&(type===c.$type||type==='Joint2D'||type==='AnchoredJoint2D'&&anchored(c.$type))}
    function scaled(node,p){
        if(!node)return p;
        const s=S.world(node).s;
        return v2(p.x*s.x,p.y*s.y);
    }
    const angle=n=>{if(!n)return 0;const q=S.world(n).q;return 2*Math.atan2(q.z,q.w)};
    function point(n,p,inv=false){
        if(!n)return copy(p);
        const w=S.world(n),a=angle(n),c=Math.cos(a),s=Math.sin(a);
        if(inv){
            const x=p.x-w.p.x,y=p.y-w.p.y;
            return v2((c*x+s*y)/(w.s.x||1),(c*y-s*x)/(w.s.y||1));
        }
        const {x,y}=scaled(n,p);
        return v2(w.p.x+c*x-s*y,w.p.y+s*x+c*y);
    }
    function offset(n,p){
        const a=angle(n),c=Math.cos(a),s=Math.sin(a),w=S.world(n).p;
        return v2((p.x-w.x)*c+(p.y-w.y)*s,(p.y-w.y)*c-(p.x-w.x)*s);
    }
    function configure(c,reference=false){
        const j=c.$joint,n=c.$node,m=j.connectedBody?.$node;
        const diff=(angle(m)-angle(n))*deg;
        if(reference)j.referenceAngle=diff;
        if(j.autoConfigureOffset){
            j.linearOffset=offset(n,m?S.world(m).p:v2());
            j.angularOffset=diff;
        }
        if(!j.anchor)return;
        const a=point(n,j.anchor);
        if(j.autoConfigureTarget)j.target=a;
        if(j.autoConfigureConnectedAnchor&&c.$type!=='WheelJoint2D')j.connectedAnchor=point(m,a,true);
        if(!j.connectedAnchor)return;
        const b=point(m,j.connectedAnchor);
        if(j.autoConfigureDistance)j.distance=Math.hypot(b.x-a.x,b.y-a.y);
        if(j.autoConfigureAngle)j.angle=Math.atan2(b.y-a.y,b.x-a.x)*deg;
    }
    function attach(n,raw){
        const type=raw.kind;
        if(!Object.prototype.hasOwnProperty.call(types,type))throw Error('Invalid Joint2D '+type);
        const j={enableCollision:false,breakAction:3,breakForce:Infinity,breakTorque:Infinity,
            connectedBody:null,reactionForce:v2(),reactionTorque:0,jointTranslation:0,jointAngle:0,
            jointLinearSpeed:0,jointSpeed:0,limitState:0,referenceAngle:0,...raw};
        for(const k of ['anchor','connectedAnchor','target','linearOffset'])if(raw[k])j[k]=v2(...raw[k]);
        for(const k of ['limits','motor','suspension'])if(raw[k])j[k]=copy(raw[k]);
        const c={$node:n,$type:type,$enabled:raw.enabled!==false,$joint:j};
        (n.joints2D||(n.joints2D=[])).push(c);
        return c;
    }
    // An instantiated joint keeps its live settings. Connections inside
    // the copied hierarchy resolve through remap after all bodies exist.
    // Discard the old solver rank, reaction impulses and measured speeds.
    function snapshot(n){
        return n.joints2D.filter(c=>!c.$dead).map(c=>{
            const j=c.$joint,b=j.connectedBody;
            const raw={kind:c.$type,enabled:c.$enabled,
                connectedBody:b&&!b.$dead&&!b.$node.dead?{$id:b.$node.id,kind:'Rigidbody2D'}:null};
            for(const k of ['anchor','connectedAnchor','target','linearOffset'])if(j[k])raw[k]=[j[k].x,j[k].y];
            for(const k of ['enableCollision','breakAction','breakForce','breakTorque','useConnectedAnchor',
                'autoConfigureConnectedAnchor','autoConfigureAngle','autoConfigureDistance','autoConfigureOffset',
                'autoConfigureTarget','useMotor','motor','suspension','useLimits','limits','angle','distance',
                'maxDistanceOnly','maxForce','maxTorque','correctionScale','angularOffset','frequency','dampingRatio'])
                if(j[k]!==undefined)raw[k]=copy(j[k]);
            return raw;
        });
    }
    function hydrate(n,remap){
        for(const c of n.joints2D){
            const j=c.$joint;
            j.connectedBody=S.decode(j.connectedBody,remap);
            j.referenceAngle=(angle(j.connectedBody?.$node)-angle(n))*deg;
        }
    }
    function add(n,kind){
        const raw={kind};
        if(anchored(kind))Object.assign(raw,{anchor:[0,0],connectedAnchor:[0,0],
            autoConfigureConnectedAnchor:!['SpringJoint2D','DistanceJoint2D','SliderJoint2D'].includes(kind)});
        if(['HingeJoint2D','SliderJoint2D','WheelJoint2D'].includes(kind))
            raw.motor={...S.zero('JointMotor2D'),maxMotorTorque:10000};
        switch(kind){
            case 'HingeJoint2D':raw.limits={...S.zero('JointAngleLimits2D'),max:359};raw.useConnectedAnchor=true;break;
            case 'SliderJoint2D':raw.limits=S.zero('JointTranslationLimits2D');raw.autoConfigureAngle=true;break;
            case 'WheelJoint2D':raw.suspension={...S.zero('JointSuspension2D'),frequency:2,dampingRatio:.7,angle:90};break;
            case 'FixedJoint2D':Object.assign(raw,{frequency:0,dampingRatio:0});break;
            case 'SpringJoint2D':Object.assign(raw,{frequency:1,dampingRatio:0,autoConfigureDistance:true});break;
            case 'DistanceJoint2D':raw.autoConfigureDistance=true;break;
            case 'FrictionJoint2D':Object.assign(raw,{maxForce:1,maxTorque:1});break;
            case 'RelativeJoint2D':Object.assign(raw,{maxForce:10000,maxTorque:10000,correctionScale:.3,autoConfigureOffset:true});break;
            case 'TargetJoint2D':Object.assign(raw,{anchor:[0,0],target:[0,0],autoConfigureTarget:true,
                enableCollision:true,maxForce:10000,frequency:5,dampingRatio:1});break;
        }
        const c=attach(n,raw);
        configure(c,true);
        return c;
    }
    function forget(c){
        const entry=built.get(c);
        if(!entry)return;
        world.DestroyJoint(entry.constraint);
        built.delete(c);
        const j=c.$joint;
        j.reactionForce=v2();j.reactionTorque=0;j.limitState=0;
    }
    function remove(c){forget(c);c.$enabled=false;c.$dead=true}
    function call(c,name,a){
        const j=c.$joint,entry=built.get(c),constraint=entry?.constraint;
        const k=name.endsWith('_collideConnected')?'enableCollision':name.slice(4);
        switch(name){
            case 'get_attachedRigidbody':return S.component(c.$node,'Rigidbody2D');
            case 'get_connectedBody':return j.connectedBody?.$dead||j.connectedBody?.$node.dead?null:j.connectedBody;
            case 'GetReactionForce':return a>0?v2(j.reactionForce.x*(j.dt||0)/a,j.reactionForce.y*(j.dt||0)/a):v2();
            case 'GetReactionTorque':return a>0?j.reactionTorque*(j.dt||0)/a:0;
            case 'GetMotorTorque':return a>0&&constraint?constraint.GetMotorTorque(1/a):0;
            case 'GetMotorForce':return a>0&&constraint?constraint.GetMotorForce(1/a):0;
            case 'get_target':
                if(c.$type==='RelativeJoint2D'){
                    const n=c.$node,m=j.connectedBody?.$node,p=m?S.world(m).p:v2();
                    const a=angle(m)-j.angularOffset*rad,x=Math.cos(a),y=Math.sin(a);
                    return v2(p.x-j.linearOffset.x*x+j.linearOffset.y*y,p.y-j.linearOffset.x*y-j.linearOffset.y*x);
                }
                return copy(j.target);
        }
        if(name.startsWith('get_'))return typeof j[k]==='boolean'?+j[k]:copy(j[k]??0);
        if(!name.startsWith('set_'))throw Error('Unsupported Joint2D member '+name);
        if(j[k]===a)return;
        j[k]=k==='limits'?{...a}:copy(a);
        // SliderJoint2D clamps the upper field when accepting the struct.
        // A freestanding JointTranslationLimits2D retains both raw values.
        if(k==='limits'&&c.$type==='SliderJoint2D'&&j.limits.max<j.limits.min)j.limits.max=j.limits.min;
        if(k==='connectedBody'||k==='anchor'||k==='connectedAnchor'||k.startsWith('autoConfigure'))configure(c,k==='connectedBody');
        if(k==='breakForce'||k==='breakTorque'||k==='breakAction')return;
        // Keep warm starting when scripts drive the motor or drag target on every tick.
        if(constraint&&k==='target'){constraint.SetTarget(a);return}
        if(constraint&&(k==='motor'||k==='useMotor')){
            constraint.EnableMotor(!!j.useMotor);
            const slider=c.$type==='SliderJoint2D';
            constraint.SetMotorSpeed(j.motor.motorSpeed*(slider?1:rad));
            if(slider)constraint.SetMaxMotorForce(j.motor.maxMotorTorque);
            else constraint.SetMaxMotorTorque(j.motor.maxMotorTorque);
            return;
        }
        forget(c);
    }
    function create(c,a,b){
        const j=c.$joint,kind=c.$type;
        const d=new types[kind]();
        d.bodyA=a;d.bodyB=b;d.collideConnected=!!j.enableCollision;
        if(anchored(kind)){
            d.localAnchorA.Copy(scaled(c.$node,j.anchor));
            d.localAnchorB.Copy(scaled(j.connectedBody?.$node,j.connectedAnchor));
            d.referenceAngle=j.referenceAngle*rad;
        }
        if(j.motor){
            const slider=kind==='SliderJoint2D';
            d.enableMotor=!!j.useMotor;d.motorSpeed=j.motor.motorSpeed*(slider?1:rad);
            d.maxMotorTorque=d.maxMotorForce=Math.max(0,j.motor.maxMotorTorque);
            if(j.limits){
                d.enableLimit=!!j.useLimits;
                const {min,max}=j.limits;
                // HingeJoint2D preserves the authored order for get_limits
                // but feeds an ascending angular interval to the solver.
                if(slider){
                    const fixed=max-min<2*B.b2_linearSlop;
                    d.lowerTranslation=fixed?0:min;
                    d.upperTranslation=fixed?0:max;
                }else{
                    d.lowerAngle=Math.min(min,max)*rad;
                    d.upperAngle=Math.max(min,max)*rad;
                }
            }
        }
        switch(kind){
            case 'DistanceJoint2D':
                d.length=d.maxLength=Math.max(.005,j.distance);
                if(!j.maxDistanceOnly)d.minLength=d.length;
                break;
            case 'SpringJoint2D':
                d.length=Math.max(.005,j.distance);
                if(j.frequency>0)B.b2LinearStiffness(d,j.frequency,j.dampingRatio,a,b);
                else d.minLength=d.maxLength=d.length;
                break;
            case 'WheelJoint2D':case 'SliderJoint2D':{
                const u=j.suspension||j,axis=u.angle*rad;
                d.localAxisA.Set(Math.cos(axis),Math.sin(axis));
                break;
            }
            case 'FixedJoint2D':
                B.b2AngularStiffness(d,j.frequency,j.dampingRatio,a,b);
                break;
            case 'FrictionJoint2D':d.maxForce=j.maxForce;d.maxTorque=j.maxTorque;break;
            case 'RelativeJoint2D':
                d.maxForce=j.maxForce;d.maxTorque=j.maxTorque;d.correctionFactor=j.correctionScale;
                d.linearOffset.Copy(j.linearOffset);d.angularOffset=j.angularOffset*rad;
                break;
            case 'TargetJoint2D':
                d.bodyA=ground;d.bodyB=a;d.maxForce=j.maxForce;
                // A mouse joint infers its local anchor from the initial world target.
                a.GetWorldPoint(scaled(c.$node,j.anchor),d.target);
                B.b2LinearStiffness(d,j.frequency,j.dampingRatio,ground,a);
                break;
        }
        const constraint=world.CreateJoint(d);
        if(kind==='WheelJoint2D'){
            constraint.polyOmega=Math.PI*2*Math.max(0,j.suspension.frequency);
            constraint.polyRatio=j.suspension.dampingRatio;
        }
        if(kind==='HingeJoint2D')constraint.polyAngularOnly=!j.useConnectedAnchor;
        if(kind==='TargetJoint2D')constraint.SetTarget(j.target);
        a.SetAwake(true);b.SetAwake(true);
        const u=S.world(c.$node).s,v=j.connectedBody?S.world(j.connectedBody.$node).s:null;
        const entry={a,b,definition:d,constraint,ax:u.x,ay:u.y,bx:v?.x,by:v?.y};
        built.set(c,entry);
        return entry;
    }
    function prepare(bodies){
        for(const [c,e] of built){
            const m=c.$joint.connectedBody?.$node;
            if(c.$joint.connectedBody?.$dead||c.$dead||!c.$enabled||bodies.get(c.$node)?.body!==e.a||(m?bodies.get(m)?.body:ground)!==e.b){
                forget(c);continue;
            }
            const u=S.world(c.$node).s,v=m?S.world(m).s:null;
            if(e.ax!==u.x||e.ay!==u.y||e.bx!==v?.x||e.by!==v?.y)forget(c);
        }
        let pending=null;
        for(const [node,r] of bodies)if(node.joints2D){
            for(const c of node.joints2D){
                if(!c.$enabled||c.$dead)continue;
                const j=c.$joint;
                if(j.connectedBody?.$dead||j.connectedBody?.$node.dead)j.connectedBody=null;
                const m=j.connectedBody?.$node;
                if(!m&&c.$type==='WheelJoint2D')continue;
                const b=m?bodies.get(m)?.body:ground;
                if(!b||b===r.body)continue;
                if(!built.has(c))(pending||(pending=[])).push({c,a:r.body,b});
            }
        }
        if(pending){
            pending.sort((x,y)=>(x.c.$joint.solverOrder||0)-(y.c.$joint.solverOrder||0));
            for(const {c,a,b} of pending)create(c,a,b);
        }
        // limitState reports the constraint selected as velocity solving
        // begins. A motor can move away from that limit during the step.
        for(const [c,{constraint:k,definition:d}] of built){
            const j=c.$joint;
            if(!j.limits)continue;
            if(!j.useLimits){j.limitState=0;continue}
            const slider=c.$type==='SliderJoint2D';
            const at=slider?k.GetJointTranslation():k.GetJointAngle();
            const lo=slider?d.lowerTranslation:d.lowerAngle,hi=slider?d.upperTranslation:d.upperAngle;
            const slop=slider?B.b2_linearSlop:B.b2_angularSlop;
            const value=Math.fround(at);
            j.limitState=hi-lo<2*slop?3:value<=Math.fround(lo)?1:value>=Math.fround(hi)?2:0;
        }
    }
    function finish(dt){
        const failures=[];
        for(const [c,e] of built){
            const j=c.$joint,k=e.constraint;
            j.dt=dt;
            const packet=k.polyResult;
            const f=packet?v2(packet.x/dt,packet.y/dt):k.GetReactionForce(1/dt,new B.b2Vec2());
            j.reactionForce=v2(f.x,f.y);
            j.reactionTorque=packet?packet.torque/dt:k.GetReactionTorque(1/dt);
            if(k.GetJointAngle)j.jointAngle=k.GetJointAngle()*deg;
            if(k.GetJointTranslation)j.jointTranslation=k.GetJointTranslation();
            if(k.GetJointSpeed)j.jointSpeed=k.GetJointSpeed()*deg;
            if(k.GetJointLinearSpeed){
                j.jointSpeed=k.GetJointAngularSpeed()*deg;
                j.jointLinearSpeed=k.GetJointLinearSpeed();
            }
            if(j.breakAction&&(Math.hypot(f.x,f.y)>j.breakForce||Math.abs(j.reactionTorque)>j.breakTorque))failures.push(c);
        }
        for(const c of failures){
            if(c.$dead||c.$node.dead)continue;
            const action=c.$joint.breakAction;
            S.hook(c.$node,'OnJointBreak2D',[c]);
            if(action===3)remove(c);
            else if(action===2){forget(c);c.$enabled=false}
        }
    }
    return {attach,add,hydrate,snapshot,matches,call,remove,prepare,finish,links:()=>built.values()};
}
