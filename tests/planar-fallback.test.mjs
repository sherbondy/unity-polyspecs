import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
// These tests supply their own native opens, including deliberate failures.
import {sceneFactory as polyScene} from '../tools/runtime.mjs';
import {nativePlanar,driverPath} from '../tools/planar-host.mjs';

const host=existsSync(driverPath);
const needsDriver={skip:!host&&'Compile the planar host driver before testing native contacts'};
const box=(id,x,y,w=1,h=1,body=null)=>({id,p:[x,y,0],body,shapes:[
    {kind:'BoxCollider2D',d2:true,size:[w,h,1],center:[0,0,0],friction:.5}
]});
function scene(openPlanar,world2D={},body={d2:true,gravity:1,mass:2},y=.49){
    const log=[];
    const doc={v:1,world2D:{nativeStep:true,...world2D},nodes:[
        box(1,0,-.5,12,1),box(2,0,y,1,1,body)
    ]};
    const s=polyScene(doc,[],{openPlanar,log:line=>log.push(line)});
    const n=s.map[2];
    function step(){
        s.physics.step(.02);
        const w=s.world(n),u=n.body.velocity;
        return [w.p.x,w.p.y,u.x,u.y];
    }
    return {s,log,n,step,steps:s.physics.planar.steps,pairs:()=>s.physics.pairs2D()};
}

test('An unavailable native world uses script Box2D for the entire step',()=>{
    const a=scene(null);
    a.step();
    assert.equal(a.pairs().length,1);
    assert.equal(a.steps.script,1);
    assert.equal(a.steps.native,0);
});

test('A rejected first solve restores script proxies and applies forces once',()=>{
    const calls=[];
    const failed=scene(()=>input=>{calls.push(input.byteLength);return -2});
    const script=scene(null);
    for(let i=0;i<20;i++){
        const a=failed.step(),b=script.step();
        assert.deepEqual(a,b);
        assert.equal(failed.pairs().length,1);
    }
    assert.equal(calls.length,1);
    assert(calls[0]>0);
    assert.equal(failed.steps.script,20);
    assert.equal(failed.log.length,1);
    assert.match(failed.log[0],/script solver/);
});

test('Dropping to the script solver mid-flight neither loses velocity nor tunnels through a stationary floor',needsDriver,()=>{
    const {openPlanar}=nativePlanar();
    let calls=0;
    const failAfter=()=>{
        const step=openPlanar();
        return (a,b)=>a.byteLength&&++calls===8?-2:step(a,b);
    };
    const a=scene(failAfter,{},undefined,2),b=scene(null,{},undefined,2);
    let hit=false;
    for(let i=0;i<60;i++){
        const l=a.step(),r=b.step();
        assert(l.every((x,k)=>Math.abs(x-r[k])<.0001),'diverged at step '+i);
        if(a.pairs().length){
            hit=true;
            assert.equal(a.pairs()[0].contacts.length,2);
        }
    }
    assert(hit);
    assert.equal(a.steps.native,7);
    assert.equal(a.steps.script,53);
    assert.equal(calls,8);
    assert.equal(a.log.length,1);
});

test('A native frame keeps unobserved contacts queryable and re-filters a stationary layer pair immediately',needsDriver,()=>{
    const a=scene(nativePlanar().openPlanar);
    const collider=i=>a.s.component(a.s.map[i],'BoxCollider2D');
    const call=(name,...args)=>a.s.call('Physics2D',name,null,args);
    a.step();a.step();
    assert.equal(a.pairs().length,1);
    assert.equal(a.pairs()[0].contacts.length,2);
    const old=a.pairs()[0].contacts.map(t=>[t.point.x,t.point.y,t.normalImpulse]);
    assert.deepEqual(a.pairs()[0].contacts.map(t=>[t.point.x,t.point.y,t.normalImpulse]),old);
    call('IgnoreCollision',collider(1),collider(2),true);
    a.step();assert.equal(a.pairs().length,0);
    call('IgnoreCollision',collider(1),collider(2),false);
    a.step();assert.equal(a.pairs().length,1);
    call('IgnoreLayerCollision',0,0,true);
    a.step();assert.equal(a.pairs().length,0);
    call('IgnoreLayerCollision',0,0,false);
    a.step();assert.equal(a.pairs().length,1);
    assert.equal(a.steps.native,6);
    assert.deepEqual(a.log,[]);
});

test('planar layer edits publish symmetric masks and validate indices before touching any pair',()=>{
    const {s}=scene(null);
    const call=(op,...args)=>s.call('Physics2D',op,null,args);
    const old=(1<<5)|(1<<31);
    call('SetLayerCollisionMask',8,old);
    assert.equal(call('GetLayerCollisionMask',8),old);
    for(let i=0;i<32;i++){
        assert.equal(!!(call('GetLayerCollisionMask',i)&256),!!(old&(1<<i)));
        assert.equal(!!call('GetIgnoreLayerCollision',i,8),!(old&(1<<i)));
    }
    call('IgnoreLayerCollision',31,8);
    assert.equal(call('GetLayerCollisionMask',8),32);
    for(const [op,...args] of [['SetLayerCollisionMask',32,0],['GetLayerCollisionMask',-1],
        ['IgnoreLayerCollision',8,32],['GetIgnoreLayerCollision',-1,8]])
        assert.throws(()=>call(op,...args),e=>e.$type==='System.ArgumentOutOfRangeException');
    assert.equal(call('GetLayerCollisionMask',8),32);
});

test('explicit 2D steps use every layer unless supplied a mask, even with no automatic layers',()=>{
    for(const native of host?[null,nativePlanar().openPlanar]:[null]){
        const s=polyScene({v:1,scenePhysics:true,world2D:{nativeStep:!!native,simulationMode:2,simulationLayers:0},
            nodes:[{...box(1,0,0,1,1,{d2:true,mass:1,gravity:0}),layer:8}]},[],{openPlanar:native});
        const p=(op,...args)=>s.call('Physics2D',op,null,args);
        const local=p('get_defaultPhysicsScene');
        const step=(...args)=>s.call('PhysicsScene2D','Simulate',local,[1/32,...args]);
        s.call('Rigidbody2D','set_linearVelocity',s.component(s.map[1],'Rigidbody2D'),[{x:4,y:0}]);
        const x=()=>s.world(s.map[1]).p.x;
        assert.equal(p('Simulate',1/32,1<<9),1);
        assert.equal(x(),0);
        assert.equal(p('Simulate',1/32),1);
        assert.equal(x(),.125);
        assert.equal(step(0),1);
        assert.equal(x(),.125);
        assert.equal(step(),1);
        assert.equal(x(),.25);
        assert.equal(p('get_simulationLayers'),0);
    }
});
