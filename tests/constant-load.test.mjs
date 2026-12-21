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
