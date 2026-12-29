import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';
import {available,openDriver} from '../tools/compare-native.mjs';
const {v}=polyMath();
const native={skip:!available&&'Build the PhysX comparison driver for this test'};
function run(manual,callback){
    const n={id:1,name:'Rotor',active:true,p:[0,0,0],q:[0,Math.SQRT1_2,0,Math.SQRT1_2],s:[1,1,1],
        body:{mass:2,gravity:0,angularDrag:0},
        constant3D:{force:[10,5,2],relativeForce:[0,0,3],torque:[0,4,0],relativeTorque:[-2,0,0]}};
    const scene=polyScene({v:1,dt:.02,physicsVersion:67,world3D:{simulationMode:manual?2:0},nodes:[n]},[],{},openDriver());
    try{
        const host=scene.map[1],c=host.components.ConstantForce,rb=host.components.Rigidbody;
        const call=(name,...args)=>scene.call('Rigidbody',name,rb,args);
        call('set_inertiaTensor',v(2,2,2));
        call('set_inertiaTensorRotation',{x:0,y:0,z:0,w:1});
        callback(scene,host,c,call);
    }finally{scene.physics.world3D.close()}
}
const close=(a,x,y,z,e=1e-5)=>assert(Math.hypot(a.x-x,a.y-y,a.z-z)<e,JSON.stringify([a,x,y,z]));

test('A continuous load combines world and body space once per fixed update, independent of manual solver calls',native,()=>{
    run(true,(s,node,c,call)=>{
        const step=()=>s.physics.simulate3D(.02);
        step();
        close(call('get_linearVelocity'),0,0,0);
        s.tick(.001);
        close(call('GetAccumulatedForce'),13,5,2);
        close(call('GetAccumulatedTorque'),0,4,2);
        step();
        close(call('get_linearVelocity'),.13,.05,.02);
        close(call('get_angularVelocity'),0,.04,.02);
        step();
        close(call('get_linearVelocity'),.13,.05,.02);
        s.call('Behaviour','set_enabled',c,[false]);
        s.tick(.02);step();
        close(call('get_linearVelocity'),.13,.05,.02);
        s.call('Behaviour','set_enabled',c,[true]);
        s.call('ConstantForce','set_relativeForce',c,[v()]);
        s.tick(.04);
        close(call('GetAccumulatedForce'),20,10,4);
        step();
        close(call('get_linearVelocity'),.33,.15,.06);
    });
});
test('Forces do not depend on render cadence and stop when the behaviour is removed',native,()=>{
    run(false,(s,node,c,call)=>{
        s.tick(.001);
        close(call('get_linearVelocity'),.13,.05,.02);
        s.call('Object','Destroy',null,[c]);
        assert.equal(c.$enabled,false);
        assert.equal(s.component(node,'ConstantForce'),c);
        s.tick(.001);s.tick(.02);
        assert.equal(s.component(node,'ConstantForce'),null);
        assert.equal(s.constants3D.size,0);
        close(call('get_linearVelocity'),.13,.05,.02);
    });
});
test('Adding, cloning and removing a force keeps its body and vector values independent',()=>{
    const s=polyScene({v:1,dt:.02,nodes:[{id:1,name:'Engine'}]},[]),n=s.map[1],go=n.components.GameObject;
    const add=()=>s.call('GameObject','AddComponent',go,[],'ConstantForce');
    const c=add(),rb=n.components.Rigidbody;
    assert(rb);
    assert.equal(s.constants3D.size,1);
    const m=v(3,1,-1);
    s.call('ConstantForce','set_relativeTorque',c,[m]);m.x=4;
    const get=component=>s.call('ConstantForce','get_relativeTorque',component,[]);
    close(get(c),3,1,-1);
    get(c).x=5;
    const copy=s.call('Object','Instantiate',null,[go]).$node;
    assert.equal(s.constants3D.size,2);
    const copyForce=copy.components.ConstantForce;
    close(get(copyForce),3,1,-1);
    s.call('ConstantForce','set_relativeTorque',c,[v(21)]);
    close(get(copyForce),3,1,-1);
    const destroy=x=>s.call('Object','DestroyImmediate',null,[x]);
    destroy(rb);
    assert.equal(n.components.Rigidbody,rb);
    destroy(copy.components.GameObject);
    assert.equal(s.constants3D.size,1);
    destroy(c);
    assert.equal(s.constants3D.size,0);
    assert.equal(s.call('Object','Instantiate',null,[go]).$node.components.ConstantForce,undefined);
    destroy(rb);
    assert(!n.body);
});

test('Queued forces keep their acceleration and impulse when mass or inertia changes before Simulate',native,()=>{
    for(const mode of [0,1,2,5])run(true,(s,node,c,call)=>{
        const impulse=mode===1||mode===2,delta=mode===2||mode===5?4:2;
        const dv=impulse?delta:delta*.02;
        call('AddForce',v(4,0,0),mode);
        call('AddTorque',v(0,4,0),mode);
        call('set_mass',3);
        call('set_inertiaTensor',v(4,4,4));
        for(const dt of [.02,.1]){
            const a=impulse?delta/dt:delta;
            close(call('GetAccumulatedForce',dt),3*a,0,0,.0001);
            close(call('GetAccumulatedTorque',dt),0,4*a,0,.0001);
        }
        s.physics.simulate3D(.02);
        close(call('get_linearVelocity'),dv,0,0);
        close(call('get_angularVelocity'),0,dv,0);
        close(call('GetAccumulatedForce'),0,0,0);
        close(call('GetAccumulatedTorque'),0,0,0);
    });
});

test('Suspending a body clears velocities, pending loads and cancelled kinematic targets before the next step',native,()=>{
    run(true,(s,node,c,call)=>{
        call('set_linearVelocity',v(1,2,3));
        call('set_angularVelocity',v(.1,-.2,.3));
        call('AddForce',v(1,0,0),1);
        call('AddTorque',v(2,1,-1),0);
        call('set_isKinematic',true);
        close(call('get_linearVelocity'),0,0,0);
        close(call('get_angularVelocity'),0,0,0);
        assert.equal(call('IsSleeping'),1);
        call('MovePosition',v(4,5,6));
        assert.equal(call('IsSleeping'),0);
        call('set_isKinematic',false);
        close(call('GetAccumulatedForce'),0,0,0);
        close(call('GetAccumulatedTorque'),0,0,0);
        s.physics.simulate3D(.02);
        assert.equal(call('IsSleeping'),0);
        close(call('get_position'),0,0,0);
        close(call('get_angularVelocity'),0,0,0);
    });
});

test('A direct spin write uses published axes while a velocity change integrates before the lock is projected',native,()=>{
    run(true,(s,node,c,call)=>{
        call('set_rotation',{x:0,y:0,z:0,w:1});
        call('set_constraints',16);
        call('set_angularVelocity',v(1,2,3));
        close(call('get_angularVelocity'),1,2,0);
        call('set_angularVelocity',v());
        call('set_constraints',32);
        call('AddTorque',v(.7,.1,1.4),2);
        close(call('GetAccumulatedTorque',.02),35,5,70);
        for(let i=0;i<3;i++){
            s.physics.simulate3D(.02);
            close(call('get_angularVelocity'),.70279819,.000049,1.39859748);
        }
    });
});

test('Publishing a locked pose preserves the previous world centre on locked position axes',native,()=>{
    for(const explicit of [true,false])run(true,(s,node,c,call)=>{
        call('set_centerOfMass',v(.1,.2,.15));
        call('set_position',v(1,2,3));
        call('set_rotation',{x:0,y:0,z:0,w:1});
        call('set_constraints',6);
        close(call('get_worldCenterOfMass'),1.1,2.2,3.15);
        if(explicit)call('PublishTransform');
        else s.physics.simulate3D(.02);
        close(call('get_worldCenterOfMass'),.15,.2,3.15);
        close(call('get_position'),.05,0,3);
        call('set_constraints',0);
        call('set_position',v(4,5,6));
        call('PublishTransform');
        close(call('get_worldCenterOfMass'),4.1,5.2,6.15);
    });
});

test('Automatic and authored mass properties expose different moments on a locked axis',native,()=>{
    for(const manual of [true,false])run(true,(s,node,c,call)=>{
        if(manual)call('set_centerOfMass',v());
        call('set_rotation',{x:0,y:0,z:0,w:1});
        call('set_inertiaTensor',v(1,2,3));
        call('set_constraints',32);
        close(call('get_inertiaTensor'),1,manual?2:0,3);
        call('AddTorque',v(1,1,1));
        if(manual)close(call('GetAccumulatedTorque'),1,1,1);
        else close(call('GetAccumulatedTorque'),1,0,1/3);
        s.physics.simulate3D(.02);
        assert(Math.abs(call('get_angularVelocity').y)<.00001);
    });
});
