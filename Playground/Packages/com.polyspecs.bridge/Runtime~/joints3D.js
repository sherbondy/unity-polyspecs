// A component owns a pair of local joint frames. Capture their relative
// orientation once, before the first FixedUpdate. Rebuilding from the current
// positions each tick would quietly move the zero of a motor or spring.
function polyJoints3D(M,S){
    const {v,q,ar,copy,vec,mul,div,add,sub,scale,rotate,inv,product,unit,cross,look,len,rad,deg,clamp,qnorm,axisAngle}=M;
    const fields=['axis','anchor','connectedAnchor','connectedOrientation','swingAxis','secondaryAxis','targetPosition','targetVelocity',
        'targetRotation','targetAngularVelocity'];
    const angular=['angularXMotion','angularYMotion','angularZMotion'];
    const motion=['xMotion','yMotion','zMotion',...angular];
    const drives=['xDrive','yDrive','zDrive','angularYZDrive','angularXDrive','slerpDrive'];
    const live=new Set();
    let next=0,ordered=true;
    function registrations(){
        if(!ordered){
            const sorted=Array.from(live).sort((a,b)=>(a.$joint3D.sequence||Infinity)-(b.$joint3D.sequence||Infinity));
            live.clear();
            for(const c of sorted)live.add(c);
            ordered=true;
        }
        return live;
    }
    const limit=(limit=0)=>({...S.zero('SoftJointLimit'),limit});
    const spring=()=>S.zero('SoftJointLimitSpring');
    function defaults(kind){
        const j={kind,connectedBody:null,anchor:v(),axis:v(1),connectedAnchor:v(),autoConfigureConnectedAnchor:true,
            connectedOrientation:q(),autoConfigureConnectedOrientation:true,
            breakForce:Infinity,breakTorque:Infinity,enableCollision:false,enablePreprocessing:true,
            massScale:1,connectedMassScale:1,currentForce:v(),currentTorque:v()};
        if(kind==='HingeJoint'){
            Object.assign(j,{motor:S.zero('JointMotor'),limits:{...S.zero('JointLimits'),bounceMinVelocity:.2},
                spring:S.zero('JointSpring'),useMotor:false,useLimits:false,useSpring:false,useAcceleration:false,
                extendedLimits:false,angle:0,velocity:0});
        }else if(kind==='SpringJoint'){
            Object.assign(j,{spring:10,damper:.2,minDistance:0,maxDistance:0,tolerance:.025});
        }else if(kind==='CharacterJoint'){
            Object.assign(j,{swingAxis:v(0,1),twistLimitSpring:spring(),swingLimitSpring:spring(),lowTwistLimit:limit(-20),
                highTwistLimit:limit(70),swing1Limit:limit(40),swing2Limit:limit(40),enableProjection:false,
                projectionDistance:.1,projectionAngle:180});
        }else if(kind==='ConfigurableJoint'){
            Object.assign(j,{secondaryAxis:v(0,1),linearLimitSpring:spring(),angularXLimitSpring:spring(),
                angularYZLimitSpring:spring(),linearLimit:limit(),lowAngularXLimit:limit(),highAngularXLimit:limit(),
                angularYLimit:limit(),angularZLimit:limit(),targetPosition:v(),targetVelocity:v(),targetRotation:q(),
                targetAngularVelocity:v(),rotationDriveMode:0,projectionMode:0,projectionDistance:.1,projectionAngle:180,
                configuredInWorldSpace:false,swapBodies:false});
            for(const k of motion)j[k]=2;
            for(const k of drives)j[k]={...S.zero('JointDrive'),maximumForce:3.4028234663852886e38};
        }else if(kind!=='FixedJoint')throw Error('Unknown Joint '+kind);
        return j;
    }
    function attach(n,raw){
        const j=defaults(raw.kind);
        for(const k in raw){
            const value=raw[k];
            j[k]=fields.includes(k)&&Array.isArray(value)?vec(value):copy(value);
        }
        const c={$node:n,$type:j.kind,$joint3D:j,id:++next,dirty:true};
        (n.joints3D||(n.joints3D=[])).push(c);
        if(j.sequence)ordered=false;
        live.add(c);
        return c;
    }
    function point(n,a){
        if(!n)return a;
        const w=S.world(n);
        return add(w.p,rotate(w.q,mul(a,w.s)));
    }
    const frame=n=>n?S.world(n).q:q();
    function calibrate(c,anchor=true,orientation=true){
        const j=c.$joint3D,n=c.$node,m=j.connectedBody?.$node;
        if(anchor&&j.autoConfigureConnectedAnchor){
            const p=point(n,j.anchor);
            if(m){
                const w=S.world(m);
                j.connectedAnchor=div(rotate(inv(w.q),sub(p,w.p)),w.s);
            }else j.connectedAnchor=p;
        }
        if(orientation){
            c.initial=frame(n);c.other=frame(m);
            if(j.autoConfigureConnectedOrientation)
                j.connectedOrientation=qnorm(product(inv(c.other),jointFrame(c)));
        }
        c.dirty=true;
    }
    function hydrate(n,remap){
        for(const c of n.joints3D){
            const j=c.$joint3D;
            j.connectedBody=S.decode(j.connectedBody,remap);
            calibrate(c);
        }
    }
    function addJoint(n,kind){
        const c=attach(n,{kind});
        calibrate(c);
        return c;
    }
    function snapshot(n){
        return n.joints3D.filter(c=>!c.$dead).map(c=>{
            const j=c.$joint3D,raw={...j,connectedBody:j.connectedBody?{$id:j.connectedBody.$node.id,kind:j.connectedBody.$type}:null};
            for(const k of fields)if(j[k])raw[k]=ar(j[k]);
            delete raw.sequence;
            delete raw.angle;delete raw.velocity;delete raw.currentForce;delete raw.currentTorque;
            return raw;
        });
    }
    function remove(c){
        c.$dead=true;
        live.delete(c);
    }
    const matches=(c,type)=>!c.$dead&&(type==='Joint'||c.$type===type);
    function call(c,name,value){
        const j=c.$joint3D,k=name.endsWith('_connectedArticulationBody')?'connectedBody':name.slice(4);
        if(k==='connectedBody'&&name.startsWith('get_')){
            const expected=name==='get_connectedBody'?'Rigidbody':'ArticulationBody';
            const x=j.connectedBody;
            return x&&!x.$dead&&!x.$node.dead&&x.$type===expected?x:null;
        }
        if(name.startsWith('get_'))return typeof j[k]==='boolean'?+j[k]:copy(j[k]);
        if(!name.startsWith('set_'))throw Error('Unsupported Joint member '+name);
        if(k==='connectedBody'&&value?.$node===c.$node)return;
        if(k==='connectedOrientation'){
            if(j.autoConfigureConnectedOrientation)return;
            value=qnorm(value);
        }
        if(typeof j[k]==='boolean')value=!!value;
        if(j[k]===value)return;
        j[k]=copy(value);c.dirty=true;
        if(k==='connectedBody')calibrate(c);
        if(k==='autoConfigureConnectedAnchor'||k==='anchor')calibrate(c,true,false);
        if(k==='autoConfigureConnectedOrientation'||k==='axis'||k==='swingAxis'||k==='secondaryAxis'||k==='configuredInWorldSpace')calibrate(c,false,true);
    }

    const force=f=>!Number.isFinite(f)||f>=3.40282e38?-1:Math.max(f,0);
    const positive=f=>clamp(f||0,0,1e8);
    const angle=f=>clamp(f*rad,-Math.PI*2+.0001,Math.PI*2-.0001);
    const cone=f=>clamp(Math.abs(f*rad),.0001,Math.PI-.0001);
    const packDrive=d=>d?[positive(d.positionSpring),positive(d.positionDamper),force(d.maximumForce),+!!d.useAcceleration]:[0,0,0,0];
    function parameters(l,s,factor=rad,automatic=0){
        // Angular restitution resolves at the stop, even with a nonzero
        // serialized contact distance. An early constraint bounces too soon.
        const contact=factor===rad&&l.bounciness>0?0:
            positive(l.contactDistance)*factor||((s?.spring||s?.damper)?0:automatic);
        return [clamp(l.bounciness),factor===1?2:.5,positive(s?.spring),positive(s?.damper),contact];
    }
    function basis(axis,up){
        const x=len(axis)>.0001?unit(axis):v(1);
        let z=cross(x,up||v(0,1));
        if(len(z)<.0001)z=cross(x,Math.abs(x.y)<.9?v(0,1):v(0,0,1));
        return qnorm(look(z,cross(z,x)));
    }
    function jointFrame(c){
        const j=c.$joint3D,hinge=j.kind==='HingeJoint';
        // A hinge specifies one axis. Build its second axis from a
        // perpendicular tangent. Using world up as the second axis
        // directly can rotate the solver rows by a quarter turn. That
        // changes the load transmitted through another joint and the
        // contact manifold when the load is released.
        const axis=j.axis;
        const tangent=hinge?cross(axis,Math.abs(axis.y)>.9999*len(axis)?v(0,0,-1):v(0,1)):null;
        const orientation=basis(axis,tangent||j.secondaryAxis||j.swingAxis);
        return j.configuredInWorldSpace?orientation:product(c.initial,orientation);
    }
    function packet(c,a,b,sa,sb){
        const j=c.$joint3D,hinge=j.kind==='HingeJoint',character=j.kind==='CharacterJoint';
        const kind=j.kind==='FixedJoint'?1:hinge&&!j.useSpring?2:j.kind==='SpringJoint'?3:4;
        const swap=!!j.swapBodies;
        const flags=(j.enableCollision?1:0)|(j.enablePreprocessing?0:2)|(j.enableProjection||j.projectionMode?4:0)|
            (j.extendedLimits?8:0)|(j.rotationDriveMode?16:0);
        const reference=jointFrame(c);
        const owner=[...ar(mul(j.anchor,sa)),...ar(qnorm(product(inv(c.initial),reference)))];
        const other=[...ar(mul(j.connectedAnchor,sb)),...ar(j.connectedOrientation)];
        const s0=clamp(j.massScale,0,1e6),s1=clamp(j.connectedMassScale,0,1e6);
        const data=[30,c.id,kind,swap?b:a,swap?a:b,flags,force(j.breakForce),force(j.breakTorque),
            swap?s1:s0,swap?s0:s1,...(swap?other:owner),...(swap?owner:other)];
        if(kind===1)return data;
        if(kind===3){
            const min=positive(j.minDistance);
            data.push(min,Math.max(min,positive(j.maxDistance)),positive(j.tolerance),positive(j.spring),positive(j.damper));
            return data;
        }
        if(hinge){
            const l=j.limits;
            // In the Unity 6 reference a hard hinge reverses at the same
            // tick for contactDistance values 0..12 degrees. Keep the public
            // setting for read-back, without moving the hard stop earlier.
            const pair=[-angle(Math.max(l.min,l.max)),-angle(l.min),clamp(l.bounciness),positive(l.bounceMinVelocity),0,0,
                j.useSpring?positive(l.contactDistance)*rad:0];
            if(kind===2){
                const motor=j.motor;
                data.push((j.useLimits?1:0)|(j.useMotor?2:0)|(motor.freeSpin?4:0),-motor.targetVelocity*rad,
                    force(motor.force),...pair);
            }else{
                const spring=j.spring;
                data.push(.1,Math.PI,0,0,0,j.useLimits?1:2,0,0,1,0,2,0,0,0,
                    ...pair,1,1,0,.5,0,0,0);
                for(let i=0;i<6;i++)data.push(...(i===4?[positive(spring.spring),positive(spring.damper),-1,+!!j.useAcceleration]:[0,0,0,0]));
                data.push(0,0,0,...ar(axisAngle(-spring.targetPosition,v(1))),0,0,0,0,0,0);
            }
            return data;
        }
        const linear=j.linearLimit,low=j.lowAngularXLimit||j.lowTwistLimit,high=j.highAngularXLimit||j.highTwistLimit;
        const y=j.angularYLimit||j.swing1Limit,z=j.angularZLimit||j.swing2Limit;
        const modes=character?[0,0,0,1,1,1]:motion.map(k=>clamp(j[k]|0,0,2));
        for(let i=0;i<3;i++)if(modes[i]===1&&!(linear?.limit>0))modes[i]=0;
        if(modes[3]===1&&low.limit===high.limit&&low.limit===0)modes[3]=0;
        if(modes[4]===1&&!y.limit)modes[4]=0;
        if(modes[5]===1&&!z.limit)modes[5]=0;
        data.push(positive(j.projectionDistance),clamp(j.projectionAngle*rad,0,Math.PI),...modes);
        data.push(...(linear?[clamp(linear.limit,.000001,1e8),...parameters(linear,j.linearLimitSpring,1,.01)]:[1,0,2,0,0,0]));
        data.push(angle(low.limit),angle(Math.max(high.limit,low.limit)),...parameters(high,j.angularXLimitSpring||j.twistLimitSpring,rad,
            clamp((high.limit-low.limit)*rad*.49,0,.1)));
        // PhysX has one material for the cone. CharacterJoint uses the
        // second swing's restitution, ConfigurableJoint the Y limit's.
        data.push(cone(y.limit),cone(z.limit),...parameters(character?z:y,j.angularYZLimitSpring||j.swingLimitSpring,rad,
            // A locked axis has no angular stop. Including it would shrink
            // the remaining swing's contact distance almost to zero and let
            // fast limbs cross that limit before a constraint is generated.
            Math.min(modes[4]===1?cone(y.limit)*.49:.1,modes[5]===1?cone(z.limit)*.49:.1,.1)));
        for(const k of drives)data.push(...packDrive(k==='slerpDrive'?!j.rotationDriveMode?null:j[k]:
            k.startsWith('angular')&&j.rotationDriveMode?null:j[k]));
        data.push(...ar(j.targetPosition||v()),...ar(qnorm(j.targetRotation||q())),...ar(j.targetVelocity||v()),...ar(j.targetAngularVelocity||v()));
        return data;
    }
    const equal=(a,b)=>a&&a.x===b.x&&a.y===b.y&&a.z===b.z;
    const one=v(1,1,1);
    // Each native scene has its own actor and constraint IDs. A joint
    // can move between scenes without changing its managed identity.
    function solver(){
        const byId=new Map();
        let stream=new Float32Array(90);
        function synchronize(send,actors){
            for(const c of registrations()){
                const j=c.$joint3D,n=c.$node;
                if(j.connectedBody?.$dead||j.connectedBody?.$node.dead){
                    j.connectedAnchor=c.lastAnchor||j.connectedAnchor;
                    j.connectedBody=null;calibrate(c,false,true);
                }
                const m=j.connectedBody?.$node,left=actors.get(n),right=m&&actors.get(m);
                if(!left?.body||m&&!right?.body||n===m){
                    if(c.attached===byId)c.attached=null;
                    continue;
                }
                const a=left.id,b=right?.id||0,sa=S.world(n).s,sb=m?S.world(m).s:one;
                if(m)c.lastAnchor=point(m,j.connectedAnchor);
                if(c.attached===byId&&!c.dirty&&a===c.a&&b===c.b&&equal(sa,c.sa)&&equal(sb,c.sb))continue;
                send(packet(c,a,b,sa,sb));
                c.a=a;c.b=b;c.sa=copy(sa);c.sb=copy(sb);c.dirty=false;c.attached=byId;
                byId.set(c.id,c);
            }
            for(const [id,c] of byId)if(c.attached!==byId||c.$dead){
                send([31,id]);byId.delete(id);
            }
        }
        function results(send){
            if(!byId.size)return;
            const count=byId.size*9;
            if(stream.length<count)stream=new Float32Array(count*2);
            if(send([32],stream)!==count)throw Error('Incomplete PhysX joint results');
            for(let i=0;i<count;i+=9){
                const c=byId.get(stream[i]),j=c.$joint3D;
                j.currentForce=v(stream[i+1],stream[i+2],stream[i+3]);
                j.currentTorque=v(stream[i+4],stream[i+5],stream[i+6]);
                if(j.kind==='HingeJoint'){
                    j.angle=-stream[i+7]*deg;
                    if(!j.extendedLimits)j.angle=(j.angle+540)%360-180;
                    j.velocity=-stream[i+8]*deg;
                }
            }
        }
        function broken(id){
            const c=byId.get(id);
            if(!c||c.$dead||c.$node.dead)return;
            const j=c.$joint3D;
            S.hook(c.$node,'OnJointBreak',[Math.min(j.breakForce,j.breakTorque)]);
            remove(c);
        }
        return {synchronize,results,broken};
    }
    return {matches,call,calibrate,add:addJoint,attach,hydrate,snapshot,remove,solver};
}
