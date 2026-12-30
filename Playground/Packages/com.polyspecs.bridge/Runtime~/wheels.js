// PhysX owns suspension, road queries, contact impulses and wheel dynamics.
// Unity scripts own the drivetrain. Transfer control changes before each
// step, then publish the hits together with the rigidbody results.
function polyWheels(M,S){
    const {v,q,ar,copy,add,sub,scale,mul,rotate,inv,product,qnorm,axisAngle,rad,deg,dot}=M;
    const configs=new WeakMap();
    const curve=(extremumSlip,asymptoteSlip,asymptoteValue)=>({
        $type:'WheelFrictionCurve',$struct:true,extremumSlip,extremumValue:1,asymptoteSlip,asymptoteValue,stiffness:1
    });
    const spring=()=>({$type:'JointSpring',$struct:true,spring:35000,damper:4500,targetPosition:.5});
    function attach(c){
        c.empty=true;
        c.mass??=20;c.radius??=.5;c.wheelDampingRate??=.25;c.suspensionDistance??=.3;
        c.forceAppPointDistance??=0;
        c.suspensionSpring=copy(c.suspensionSpring)||spring();
        c.forwardFriction=copy(c.forwardFriction)||curve(.4,.8,.5);
        c.sidewaysFriction=copy(c.sidewaysFriction)||curve(.2,.5,.75);
        c.steerAngle??=0;c.brakeTorque??=0;c.motorTorque??=0;
        // Dynamic state lives on the component, separate from the shape data
        // copied by Instantiate. Each cloned wheel starts with fresh contacts.
        c.component.$wheel={speed:0,angle:0,mass:0};
    }
    function vehicle(n){
        const root=S.physics.owner(n,false);
        if(!root)return null;
        let config=configs.get(root.body);
        if(!config)configs.set(root.body,config={root,threshold:5,low:5,high:1,limit:false,generation:0});
        return config;
    }
    function frame(c,visible=false){
        // The solver mounts on fixed-time body transforms. GetWorldPose
        // belongs to the displayed frame, including interpolation of any
        // ancestor, even when the wheel object has no body of its own.
        const n=c.component.$node,t=visible?S.unityWorld(n):S.world(n);
        return {p:add(t.p,rotate(t.q,mul(c.center,t.s))),q:t.q,size:Math.abs(t.s.y)};
    }
    function pose(c,state,position,rotation){
        const t=frame(c,true);
        const distance=state.distance??c.suspensionDistance*t.size;
        S.write(position,M.single(add(t.p,rotate(t.q,v(0,-distance,0)))));
        S.write(rotation,M.single(qnorm(product(t.q,product(axisAngle(c.steerAngle,v(0,1,0)),axisAngle(state.angle*deg,v(1)))))));
    }
    function call(x,name,a,b,d){
        const c=x.shape,w=x.$wheel;
        const config=vehicle(x.$node);
        const k=name.slice(4);
        const hit=w.hit?.collider&&!w.hit.collider.$dead&&!w.hit.collider.$node.dead&&c.enabled&&S.active(x.$node)?w.hit:null;
        switch(name){
            case 'GetWorldPose':return pose(c,w,a,b);
            case 'GetGroundHit':
                if(hit)S.write(a,copy(hit));
                return +!!hit;
            case 'get_isGrounded':return +!!hit;
            case 'get_rpm':return Math.fround(w.speed*deg/6);
            case 'get_rotationSpeed':return Math.fround(w.speed*deg);
            case 'set_rotationSpeed':w.speed=Math.fround(a*rad);w.override=true;return;
            case 'get_sprungMass':
                if(!config)return 0;
                if(w.generation===config.generation&&w.overrideMass>0)return w.overrideMass;
                if(!w.mass||w.generation!==config.generation||config.root.body.massDirty)
                    S.physics.spatial(config.root)?.mass(config.root);
                return w.mass;
            case 'set_sprungMass':
                if(config&&a>0){w.overrideMass=a;w.generation=config.generation}
                return;
            case 'ResetSprungMasses':if(config)config.generation++;return;
            case 'get_suspensionExpansionLimited':return +!!config?.limit;
            case 'set_suspensionExpansionLimited':if(config)config.limit=!!a;return;
            case 'ConfigureVehicleSubsteps':
                if(config&&a>=0&&b>0&&d>0){
                    if(b>1024||d>1024)throw S.exception('Vehicle substep count exceeds 1024','System.ArgumentOutOfRangeException');
                    config.threshold=a;config.low=b;config.high=d;
                }
                return;
        }
        if(name.startsWith('get_'))return copy(c[k]);
        if(name.startsWith('set_')){
            if((k==='mass'||k==='radius')&&!(a>0))return;
            if(k==='brakeTorque'||k==='wheelDampingRate'||k==='suspensionDistance')a=Math.max(0,a);
            c[k]=copy(a);
        }
    }

    function solver(){
        const rigs=new Map();
        function forget(rig){
            for(const c of rig.list){
                const w=c.component.$wheel;
                if(w.attached!==rig)continue;
                w.attached=w.hit=null;w.distance=undefined;w.mass=w.speed=w.angle=0;
            }
        }
        function remove(id){const rig=rigs.get(id);if(rig){forget(rig);rigs.delete(id)}}
        function close(){for(const rig of rigs.values())forget(rig);rigs.clear()}
        function appendCurve(packet,t){
            for(const k of ['extremumSlip','extremumValue','asymptoteSlip','asymptoteValue','stiffness'])
                packet.push(Math.max(0,t[k]));
        }
        function synchronize(send,actors,idFor,owns,same){
            const groups=new Map();
            for(const n of S.physical){
                if(!n.shapes||!S.active(n)||!owns(n,false))continue;
                for(const c of n.shapes)if(c.enabled&&c.kind==='WheelCollider'){
                    const config=vehicle(n),owner=config?.root;
                    const actor=actors.get(owner);
                    if(!actor||actor.body.kinematic)continue;
                    let group=groups.get(actor);
                    if(!group)groups.set(actor,group={list:[],config});
                    group.list.push(c);
                }
            }
            for(const [id,rig] of rigs)if(!groups.has(rig.actor)){
                send([41,id]);remove(id);
            }
            for(const [actor,{list,config}] of groups){
                if(list.length>20)throw S.exception('A vehicle supports up to 20 wheels','System.InvalidOperationException');
                list.sort((a,b)=>(a.sequence||Infinity)-(b.sequence||Infinity));
                const t=S.world(actor.n),body=actor.body,iq=inv(t.q),id=actor.id;
                const packet=[40,id,config.threshold,config.low,config.high,+config.limit,list.length];
                const inputs=[42,id,list.length];
                const prev=rigs.get(id);
                let replace=false;
                for(const c of list){
                    const {component:x,suspensionSpring:s}=c,w=x.$wheel;
                    const n=x.$node,filter=S.doc.matrix?.[n.layer]??-1,key=idFor(c);
                    const include=c.include|body.include,exclude=c.exclude|body.exclude;
                    const mount=frame(c);
                    // Unity registers wheel centres from single-precision
                    // world transforms. Rounding only after subtracting the
                    // body changes load distribution, which can accumulate
                    // into a different slip state. Keep the registered
                    // offset as the vehicle moves. Re-register only when
                    // the mount moves relative to its owner or the vehicle
                    // is rebuilt, so translation can't jitter the springs.
                    const relative=rotate(iq,sub(mount.p,t.p));
                    const rot=qnorm(product(iq,mount.q));
                    const old=w.anchor;
                    if(!prev||w.attached!==prev||!old||w.generation!==config.generation||
                        Math.abs(relative.x-old.x)>1e-5||Math.abs(relative.y-old.y)>1e-5||Math.abs(relative.z-old.z)>1e-5){
                        const f=Math.fround;
                        const delta=v(f(mount.p.x)-f(t.p.x),f(mount.p.y)-f(t.p.y),f(mount.p.z)-f(t.p.z));
                        w.anchor=relative;
                        w.registered=rotate(iq,delta);
                    }
                    const pos=w.registered;
                    const size=mount.size;
                    if(w.generation!==config.generation||w.owner!==undefined&&w.owner!==config)w.overrideMass=0;
                    w.generation=config.generation;w.owner=config;
                    packet.push(key,...ar(pos),...ar(rot),n.layer,filter&65535,filter>>>16,
                        include&65535,include>>>16,exclude&65535,exclude>>>16,M.clamp(c.priority||0,-16777215,16777215),
                        c.mass,Math.max(.0001,c.radius*size),c.wheelDampingRate,c.suspensionDistance*size,
                        Math.max(0,s.spring),Math.max(0,s.damper),M.clamp(s.targetPosition),
                        w.overrideMass||0,c.forceAppPointDistance);
                    appendCurve(packet,c.forwardFriction);appendCurve(packet,c.sidewaysFriction);
                    const forward=rotate(rot,v(0,0,1));
                    const heading=Math.atan2(forward.x,forward.z);
                    inputs.push(key,c.motorTorque,c.brakeTorque,c.steerAngle*rad+heading,w.override?w.speed:0,+!!w.override);
                    replace||=!!w.override;
                }
                let rig=prev;
                if(!prev||body.massDirty||prev.attributes!==actor.attributes||!same(prev.packet,packet,0,1e-5)){
                    const mass=new Float32Array(list.length);
                    if(send(packet,mass)!==list.length)throw Error('Incomplete suspension data');
                    rig={actor,packet,list,attributes:actor.attributes,values:new Float32Array(20*list.length)};
                    rigs.set(id,rig);
                    list.forEach((c,i)=>{
                        const w=c.component.$wheel;
                        w.mass=mass[i];w.attached=rig;
                    });
                    if(prev)forget(prev);
                }
                if(replace||!same(rig.inputs,inputs)){
                    send(inputs);
                    rig.inputs=inputs;
                    for(const c of list)c.component.$wheel.override=false;
                }
            }
        }
        function results(send,byId,idFor){
            for(const [id,{values:p,list}] of rigs){
                if(send([43,id],p)!==p.length)throw Error('Incomplete PhysX wheel stream');
                for(let i=0;i<list.length;i++){
                    const j=i*20,c=list[i],w=c.component.$wheel;
                    if(p[j]!==idFor(c))throw Error('Unexpected wheel id');
                    w.speed=p[j+1];w.angle=p[j+2];w.distance=p[j+3];
                    const collider=byId.get(p[j+4])?.b.source.component;
                    const vec=k=>v(p[j+k],p[j+k+1],p[j+k+2]);
                    w.hit=collider?{$type:'WheelHit',$struct:true,collider,point:vec(5),normal:vec(8),
                        forwardDir:vec(11),sidewaysDir:vec(14),force:p[j+17],forwardSlip:p[j+18],sidewaysSlip:p[j+19]}:null;
                }
            }
        }
        return {synchronize,results,remove,close};
    }
    return {solver,call,attach};
}
