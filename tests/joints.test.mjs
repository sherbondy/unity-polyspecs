import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene,play,polyMath} from '../tools/runtime.mjs';

const demo='../Validation/Fixtures/joints';
const ref=JSON.parse(readFileSync('Validation/Fixtures/joints/reference.json','utf8'));
const angleError=(x,y)=>Math.abs(((x-y+180)%360+360)%360-180);
const {euler,v,v2}=polyMath();

test('All nine joints run the captured C# behaviour with break events at six render rates',()=>{
    for(const rate of [15,24,30,60,90,120]){
        const app=play(demo),probe=app.script('JointProbe');
        app.tick(rate,1/rate);
        assert.equal(probe.checks,ref.checks);assert.equal(ref.checks,11);
        assert.equal(probe.breaks,1);
        assert.deepEqual(app.messages,[['joint.result','11/1']]);
        assert.deepEqual(app.logs,[]);
        assert.equal(probe.brace.$enabled,false);
        assert.equal(probe.$node.joints2D[0].$enabled,false);
        assert(!probe.$node.dead);
    }
});

test('Unity reference agrees for 1,900 poses, motor reversals, slider stops and wheel suspension',()=>{
    const app=play(demo),s=app.state,p=app.script('JointProbe');
    const nodes=ref.names.map(name=>s.find(name));
    assert.equal(nodes.length*ref.rows.length,1900);
    for(const row of ref.rows){
        app.tick(1,row.step===1?.0001:.02);
        assert.equal(p.steps,row.step);
        for(let i=0;i<nodes.length;i++){
            const n=nodes[i],w=s.world(n),[x,y,a]=row.poses[i];
            assert(Math.hypot(x-w.p.x,y-w.p.y)<.0001,n.name+' position '+row.step);
            assert(angleError(n.body.angle||0,a)<.01,n.name+' angle '+row.step);
        }
        for(const [expected,actual] of [
            [row.jointAngle,p.hinge.$joint.jointAngle],[row.jointSpeed,p.hinge.$joint.jointSpeed],
            [row.jointTranslation,p.slider.$joint.jointTranslation],[row.sliderSpeed,p.slider.$joint.jointSpeed],
            [row.wheelAngle,p.wheel.$joint.jointAngle],[row.motor,p.hinge.$joint.reactionTorque]
        ])assert(Math.abs(actual-expected)<.005,'joint reading '+row.step+' '+actual+' vs '+expected);
    }
});

const box=(id,x=0,settings={},shape={})=>({id,p:[x,0,0],body:{d2:true,gravity:0,...settings},shapes:[{d2:true,...shape}]});
const run=(...nodes)=>polyScene({v:1,world2D:{},nodes},[]);
const step=s=>s.physics.step(.02);
test('Directional impulses keep both masses in the calculation and leave the non-receiving side untouched',()=>{
    for(const direction of ['send','receive','freeze']){
        const s=run(box(1,0,{constraints:direction==='freeze'?3:0},direction==='receive'?{receive:0}:{}),
            box(2,1.04,{},direction==='send'?{send:0}:{}));
        s.map[2].body.velocity.x=-3;
        step(s);step(s);
        assert.equal(s.map[1].p.x,0);
        assert(Math.abs(s.map[2].body.velocity.x+.01171875)<.00001);
        assert(Math.abs(s.map[2].p.x-.987869)<.0003);
    }
});
test('Removal and reactivation drop stale joints and reconnect to the correct bodies',()=>{
    const s=run(box(1,0),box(2,2));
    const a=s.map[1],b=s.map[2],api=s.physics.planar.joints;
    const j=api.add(a,'DistanceJoint2D');
    api.call(j,'set_connectedBody',s.component(b,'Rigidbody2D'));
    assert.equal(api.call(j,'get_distance'),2);
    step(s);
    s.enable(b,false);step(s);
    s.enable(b,true);b.body.velocity=v(2);step(s);
    assert(Math.abs(b.p.x-a.p.x-2)<1e-5);
    api.remove(j);
    assert(!s.component(a,'Joint2D'));assert(!a.dead);
    b.body.velocity=v(2);step(s);
    assert(b.p.x-a.p.x>2.01);
});
test('Transforms, compound shape edits and heterogeneous colliders sync across steps',()=>{
    const parent=box(1),floor=box(4,-3,{bodyType:2,kinematic:true});
    parent.shapes=[];
    const child={id:2,parent:1,p:[1,0,0],shapes:[{d2:true,sphere:true}]};
    const s=run(parent,child,floor);
    step(s);assert.equal(s.map[1].body.com.x,1);
    s.map[2].p.x=2;step(s);
    assert.equal(s.map[1].body.com.x,2);
    s.turn(s.map[1],euler(0,0,90));step(s);
    assert(Math.abs(s.map[1].body.com.x-2)<1e-6);
    const call=(k,...args)=>s.call('Rigidbody2D',k,s.component(s.map[1],'Rigidbody2D'),args);
    const p=call('GetRelativePoint',v2(1,0));
    assert(Math.abs(p.y-1)<1e-6);
    call('MovePositionAndRotation',v2(.5,.2),45);step(s);
    assert(Number.isFinite(s.map[1].p.x));
});
test('Planar world honours authored high-speed translation and spin caps',()=>{
    const s=run(box(1));
    s.map[1].body.velocity.x=10000;s.map[1].body.angular.z=20000;
    step(s);
    assert(Math.abs(s.map[1].p.x-100)<1e-6);
    assert(Math.abs(s.map[1].body.angle-360)<1e-5);
});
