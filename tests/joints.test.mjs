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

test('Removing a 2D body or a single delayed collider keeps the object and its other components',()=>{
    const source=box(1),target=box(2,.5);
    source.shapes[0].trigger=true;
    const s=run(source,target),n=s.map[1],go=s.component(n,'GameObject');
    const sensor=s.component(n,'BoxCollider2D'),old=s.component(n,'Rigidbody2D');
    const add=type=>s.call('GameObject','AddComponent',go,[],type);
    const remove=(item,delay=0)=>s.call('Object','Destroy',null,[item,delay]);
    const alive=item=>!!s.call('Object','op_Implicit',null,[item]);
    const circle=add('CircleCollider2D');
    s.call('Collider2D','set_isTrigger',circle,[1]);
    step(s);assert.equal(s.physics.pairs2D().length,2);
    remove(sensor,.03);
    s.tick(.02);assert(alive(sensor));
    s.tick(.02);assert(!alive(sensor));
    assert(alive(circle)&&alive(old)&&alive(go));
    assert.equal(s.physics.pairs2D().length,1);
    remove(old);step(s);
    // A simulation boundary alone does not finalize a queued Destroy.
    assert(alive(old));
    assert.equal(s.call('Collider2D','get_attachedRigidbody',circle,[]),old);
    s.tick(.02);
    assert(alive(circle)&&!alive(old)&&alive(go));
    assert.equal(s.call('Collider2D','get_attachedRigidbody',circle,[]),null);
    assert.equal(s.physics.pairs2D().length,0);
    step(s);
    assert.equal(s.physics.pairs2D().length,1);
    const body=add('Rigidbody2D');
    assert.notEqual(old,body);
    s.call('Rigidbody2D','set_isKinematic',body,[1]);
    assert.equal(s.call('Rigidbody2D','get_bodyType',body,[]),1);
    step(s);assert.equal(s.call('Collider2D','get_attachedRigidbody',circle,[]),body);
    remove(circle);step(s);
    assert.equal(s.physics.pairs2D().length,0);
    assert(alive(circle));
    assert.equal(s.call('Collider2D','get_enabled',circle,[]),0);
    s.tick(.02);
    assert(!alive(circle)&&alive(go)&&alive(body));
});

test('Unity 6.7 joint limits preserve the public fields and report the boundary at solve time',()=>{
    const rows=JSON.parse(readFileSync('Validation/Fixtures/joint-limits.json','utf8'));
    assert.equal(rows.length,8);
    let values=0;
    for(const {hinge,speed,limits:[min,max],series} of rows){
        const kind=hinge?'HingeJoint2D':'SliderJoint2D';
        const limits={min,max,$struct:true,$type:hinge?'JointAngleLimits2D':'JointTranslationLimits2D'};
        const s=polyScene({v:1,world2D:{},nodes:[{
            id:1,p:[0,0,0],body:{d2:true,mass:1,gravity:0,angularDrag:.05},
            joints2D:[{kind,enabled:true,anchor:[0,0],connectedAnchor:[0,0],angle:0,
                useLimits:true,limits,useConnectedAnchor:true,motor:{motorSpeed:0,maxMotorTorque:10000}}],
            shapes:[{kind:'BoxCollider2D',center:[0,0,0],size:[1,1,1],d2:true}]
        }]},[]);
        const n=s.map[1],j=n.joints2D[0].$joint,b=n.body;
        if(hinge)b.angular.z=speed*Math.PI/180;
        else b.velocity.x=speed*.01;
        const frames=[0,1,2,5,10,20];
        assert.equal(series.length,frames.length);
        for(let k=0;k<=20;k++){
            if(k)s.physics.step(.02);
            const i=frames.indexOf(k);
            if(i<0)continue;
            const w=s.world(n);
            const sample=hinge?
                [2*Math.atan2(w.q.z,w.q.w)*180/Math.PI,j.jointAngle,b.angular.z*180/Math.PI,j.limitState]:
                [w.p.x,j.jointTranslation,b.velocity.x,j.limitState];
            for(const [field,value] of sample.entries()){
                const expected=series[i][field];
                if(field===3)assert.equal(value,expected);
                else assert(Math.abs(value-expected)<(hinge?.0002:.00001),
                    [kind,min,max,k,field,value,expected].join(' '));
                values++;
            }
        }
        const {steps}=s.physics.planar;
        assert.equal(steps[process.env.POLYSPECS_TEST_PLANAR==='1'?'native':'script'],20);
        assert.deepEqual([j.limits.min,j.limits.max],[min,max]);
        const reversed={...j.limits,min:4,max:2};
        s.call(kind,'set_limits',n.joints2D[0],[reversed]);
        assert.equal(reversed.max,2);
        assert.deepEqual([j.limits.min,j.limits.max],[4,hinge?2:4]);
    }
    assert.equal(values,192);
});

test('Target joints damp rotation once per physics step, including custom fixed timesteps',()=>{
    for(const dt of [1/30,.02,1/60,1/90,1/120]){
        const s=run(box(1),box(2,3));
        const [held,free]=[s.map[1],s.map[2]];
        const joint=s.physics.planar.joints.add(held,'TargetJoint2D');
        assert.equal(s.component(held,'TargetJoint2D'),joint);
        // Keep the anchor at the centre to isolate the angular damping from the spring torque.
        held.body.angular.z=free.body.angular.z=2;
        for(let i=1;i<=5;i++){
            s.physics.step(dt);
            assert(free.body.angular.z>1);
            const ratio=held.body.angular.z/free.body.angular.z;
            assert(Math.abs(ratio-.98**i)<1e-6,`step ${i} at ${dt}s returned ${ratio}`);
        }
    }
});
