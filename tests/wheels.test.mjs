import test from 'node:test';
import assert from 'node:assert/strict';
import {available,openDriver} from '../tools/compare-native.mjs';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const withDriver={skip:!available&&'Build the host PhysX module with the Node driver'};
const {v,q}=polyMath();
function fixture(dynamic=false){
    const scene={index:0,name:'Main',path:'Assets/Main.unity',scale:100,offset:[0,0,0],rotation:[0,0,0,1],origin:[0,0,-1],dt:.02,aspect:1.5,fov:40};
    const tire={kind:'WheelCollider',radius:.35,center:[0,0,0]};
    const nodes=[{id:1,name:'Ground',p:[0,-.5,0],shapes:[{size:[400,1,400]}]},
        {id:2,name:'Truck',p:[0,.55,0],body:{mass:1200,gravity:1,angularDrag:.05},shapes:[{size:[1.6,.3,3]}]},
        ...[0,1,2,3].map(i=>({id:i+3,name:'Hub '+i,parent:2,p:[i%2?.8:-.8,0,i<2?1.25:-1.25],shapes:dynamic?[]:[tire]}))];
    const s=polyScene({...scene,v:1,wheels:true,world3D:{simulationMode:2},scenePhysics:true,scenes:[scene],
        nodes:nodes.map(n=>({...n,scene:0}))},[],{},openDriver());
    const call=(x,name,...args)=>s.call(x.$type,name,x,args);
    const road=s.component(s.map[1],'BoxCollider'),body=s.component(s.map[2],'Rigidbody');
    const wheels=[3,4,5,6].map(id=>{
        if(!dynamic)return s.component(s.map[id],'WheelCollider');
        const w=s.call('GameObject','AddComponent',s.component(s.map[id],'GameObject'),[],'WheelCollider');
        call(w,'set_radius',.35);
        return w;
    });
    const step=(n=1)=>{for(let i=0;i<n;i++)s.call('Physics','Simulate',null,[.02])};
    const ref=key=>({$ref:true,key,owner:{}});
    const pose=w=>{
        const p=ref('p'),r=ref('q');
        call(w,'GetWorldPose',p,r);
        return {...p.owner,...r.owner};
    };
    const hit=w=>{
        const target=ref('hit');
        const ok=call(w,'GetGroundHit',target);
        assert.equal(ok,call(w,'get_isGrounded'));
        return target.owner.hit;
    };
    call(wheels[0],'ConfigureVehicleSubsteps',5,5,2);
    return {s,road,body,call,wheels,step,pose,hit};
}

for(const dynamic of [false,true])test((dynamic?'Runtime':'Authored')+' wheels transfer traction, steer and brake without solid wheel colliders',withDriver,()=>{
    const {s,road,body,call,wheels,step,pose,hit}=fixture(dynamic);
    const drive=(power,brake,angle)=>{
        wheels.forEach((w,i)=>{
            call(w,'set_motorTorque',power);
            call(w,'set_brakeTorque',brake);
            call(w,'set_steerAngle',i<2?angle:0);
        });
    };
    try{
        assert.equal(s.physics.all(false).length,2);
        for(const wheel of wheels)assert.equal(call(wheel,'get_sprungMass'),300);
        step(80);
        const w=wheels[0];
        assert(Math.abs(pose(w).p.y-.35)<.01);
        const contact=hit(w);
        assert.equal(contact.collider,road);
        assert(contact.normal.y>.99&&contact.force>0);
        assert(contact.forwardDir.z>.99&&contact.sidewaysDir.x>.99);
        contact.normal.y=0;
        assert(hit(w).normal.y>.99);
        assert(wheels.every(x=>call(x,'get_attachedRigidbody')===body));
        drive(400,0,0);
        step(100);
        assert(call(body,'get_linearVelocity').z>4);
        assert(call(w,'get_rpm')>30);
        assert(Math.abs(call(w,'get_rotationSpeed')-call(w,'get_rpm')*6)<.002);
        drive(120,0,10);
        step(40);
        assert(call(body,'get_position').x>.5);
        drive(0,1500,0);
        step(100);
        assert(Math.abs(call(body,'get_linearVelocity').z)<.5);
        assert(Math.abs(call(w,'get_rpm'))<1);
    }finally{s.physics.close()}
});

test('wheel settings survive reconfiguration, disable, clone and collision filter changes',withDriver,()=>{
    const {s,road,body,call,wheels,step,hit}=fixture();
    try{
        const [w,other]=wheels;
        const f=call(w,'get_forwardFriction');
        f.stiffness=3;
        assert.equal(call(w,'get_forwardFriction').stiffness,1);
        call(w,'set_forwardFriction',f);
        f.stiffness=5;
        assert.equal(call(w,'get_forwardFriction').stiffness,3);
        assert.equal(call(other,'get_forwardFriction').stiffness,1);
        call(w,'set_suspensionExpansionLimited',true);
        assert.equal(call(other,'get_suspensionExpansionLimited'),1);
        call(other,'set_suspensionExpansionLimited',false);
        call(w,'set_sprungMass',201);
        step(1);
        assert.equal(call(w,'get_sprungMass'),201);
        call(other,'ResetSprungMasses');
        assert.equal(call(w,'get_sprungMass'),300);
        step(20);
        s.call('Physics','IgnoreCollision',null,[w,road,true]);
        call(w,'set_motorTorque',10);
        step();
        assert(!hit(w)&&hit(other));
        s.call('Physics','IgnoreCollision',null,[w,road,false]);
        step();assert(hit(w));
        s.call('Collider','set_enabled',w,[false]);
        step();assert(!hit(w));
        s.call('Collider','set_enabled',w,[true]);
        step();assert(hit(w));
        const duplicate=s.duplicate(body.$node,[v(4,2,0),q()]);
        const child=s.nodes.find(n=>n.parent===duplicate.id&&n.name==='Hub 0');
        const copy=s.component(child,'WheelCollider');
        assert(copy&&copy!==w);
        assert.equal(call(copy,'get_forwardFriction').stiffness,3);
        assert(!hit(copy));
        call(copy,'set_rotationSpeed',720);
        assert.equal(Math.round(call(copy,'get_rpm')),120);
        step();
        assert(!hit(copy)&&hit(w));
        assert(call(copy,'get_rpm')>100);
        s.dispose(duplicate);
        step();
        assert(hit(w));
    }finally{s.physics.close()}
});

test('a private PhysicsScene simulates a cloned car independently and releases its constraints',withDriver,()=>{
    const {s,body,step,call,hit,wheels}=fixture();
    const manager=(name,...args)=>s.call('SceneManagement.SceneManager',name,null,args);
    try{
        step(12);
        const scene=manager('CreateScene','Prediction',{localPhysicsMode:2});
        const physics=s.call('PhysicsSceneExtensions','GetPhysicsScene',null,[scene]);
        manager('SetActiveScene',scene);
        const copy=s.duplicate(body.$node,[v(4,.55,0),q()]);
        const tire=s.component(s.nodes.find(n=>n.parent===copy.id&&n.name==='Hub 0'),'WheelCollider');
        assert.equal(s.physics.domain(copy,false),physics.domain);
        const before=call(body,'get_position').y;
        for(let i=0;i<10;i++)s.call('PhysicsScene','Simulate',physics,[.02]);
        assert(call(s.component(copy,'Rigidbody'),'get_position').y<.5);
        assert(!hit(tire)&&hit(wheels[0]));
        assert.equal(before,call(body,'get_position').y);
        manager('UnloadSceneAsync',scene);
        s.tick(.02);s.tick(.02);
        step();
        assert(copy.dead&&hit(wheels[0]));
    }finally{s.physics.close()}
});

test('GetWorldPose follows an interpolated parent without feeding visible positions into the next vehicle step',withDriver,()=>{
    const {s,wheels,pose,body,call}=fixture();
    const root=s.map[2],near=(a,b)=>assert.ok(Math.abs(a-b)<.0001,a+' vs '+b);
    try{
        s.call('Physics','set_simulationMode',null,[0]);
        call(body,'set_interpolation',1);
        call(body,'set_useGravity',0);
        call(body,'set_position',v(0,4,0));
        call(body,'set_linearVelocity',v(0,0,10));
        for(const [delta,physical,visible] of [[.005,.2,.05],[.01,.2,.15],[.01,.4,.25]]){
            s.tick(delta);
            near(call(body,'get_position').z,physical);
            near(s.world(root).p.z,physical);
            near(pose(wheels[0]).p.z,visible+1.25);
            near(pose(wheels[3]).p.z,visible-1.25);
        }
    }finally{s.physics.world3D.close()}
});

test('registration rounds world centres once and does not change loads in transit',withDriver,()=>{
    const {s,body,call,wheels,step}=fixture();
    try{
        call(body,'set_mass',1000);
        call(body,'set_centerOfMass',v(0,-.5,0));
        call(body,'set_position',v(0,5,9.46));
        for(let i=0;i<4;i++)s.map[i+3].p.z=i<2?1.433:-1.298;
        step();
        const mass=()=>wheels.map(w=>call(w,'get_sprungMass'));
        const initial=mass(),installed=wheels[0].$wheel.attached;
        // The desktop control has two identical axles across all 60 frames.
        assert.deepEqual(initial,[237.64193725585938,237.64193725585938,262.3580322265625,262.3580322265625]);
        for(const z of [1,128,2800,4999,0]){
            call(body,'set_position',v(0,5,z));step();
            assert.deepEqual(mass(),initial);
            assert.equal(wheels[0].$wheel.attached,installed);
        }
        s.map[3].p.z+=.25;
        step();
        assert.notDeepEqual(mass(),initial);
    }finally{s.physics.close()}
});
