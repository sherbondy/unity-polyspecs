import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene,play,polyMath} from '../tools/runtime.mjs';

const ref=JSON.parse(readFileSync('Validation/Fixtures/effectors/reference.json','utf8'));
const report=JSON.parse(readFileSync('Validation/physics.json','utf8'));
const {v,v2}=polyMath();

test('Trigger fields, contact modifiers and one-way platforms reproduce Unity force and impulse timing',()=>{
    const app=play('../Validation/Fixtures/effectors'),s=app.state;
    const nodes=ref.names.map(name=>s.find(name));
    for(const row of ref.rows){
        app.tick(1,row.step===1?.0001:.02);
        const counters=s.physics.planar.steps;
        if(process.env.POLYSPECS_TEST_PLANAR==='1'){
            assert.equal(counters.native,row.step);
            assert.equal(counters.script,0);
        }
        for(const [i,n] of nodes.entries()){
            const b=n.body,t=row.poses[i],label=n.name+' @ step '+row.step;
            const {p,q}=s.world(n);
            assert(Math.hypot(p.x-t[0],p.y-t[1])<.00012,label+' position');
            assert(Math.abs(((2*Math.atan2(q.z,q.w)*180/Math.PI-t[2]+180)%360+360)%360-180)<.03,label+' rotation');
            assert(Math.hypot(b.velocity.x-t[3],b.velocity.y-t[4])<.0003,label);
            assert(Math.abs(b.angular.z*180/Math.PI-t[5])<.06,label);
            assert(Math.hypot((b.totalForce?.x||0)-t[6],(b.totalForce?.y||0)-t[7])<.01,label);
            assert(Math.abs((b.totalTorque||0)-t[8])<.002,label);
        }
    }
    assert.equal(report.effectors.within1mmAnd1deg,840);
    assert(report.effectors.maxAngleErrorDegrees<.03);
    assert(report.effectors.maxPositionErrorMm<.12);
});

test('C# effector, cast, filter and slide checks work at six render rates',()=>{
    for(const rate of [15,24,30,60,90,120]){
        const eff=play('../Validation/Fixtures/effectors');
        eff.tick(rate,1/rate);
        assert.equal(eff.script('EffectorProbe').checks,ref.checks);
        assert.deepEqual(eff.messages,[['effector.result','10']]);
        const slides=play('../Validation/Fixtures/slides');
        slides.tick(rate,1/rate);
        assert.deepEqual(slides.messages,[['slide.result','10']]);
    }
});

test('Planar casts retain collider identity and all slide endpoints and iteration counts',()=>{
    for(const row of Object.values(report.casts2D)){
        assert.equal(row.samples,360);
        assert.equal(row.matches,row.samples);
        assert(row.maxDistanceErrorMm<5);
        assert(row.pointsWithin5mm>=row.hits-4);
        assert(row.normalsWithin3deg>=row.hits-2);
    }
    assert.equal(report.slides.samples,56);
    assert.equal(report.slides.within1mm,56);
    assert.equal(report.slides.sameIterations,56);
});

const moving={id:1,body:{d2:true,gravity:0},shapes:[{d2:true}]};
test('Runtime construction, masks, enable, removal and cloning respect independent component state',()=>{
    const s=polyScene({v:1,world2D:{},effectors2D:true,nodes:[moving,
        {id:2,shapes:[{d2:true,trigger:true,size:[6,6,1]}]}]},[]);
    const field=s.map[2],go=s.component(field,'GameObject'),body=s.map[1].body;
    const c=s.call('GameObject','AddComponent',go,[],'AreaEffector2D');
    const step=()=>s.physics.step(.02);
    const collider=s.component(field,'Collider2D');
    s.call('Collider2D','set_usedByEffector',collider,[1]);step();
    assert.equal(body.totalForce.x,10);assert.equal(body.velocity.x,0);
    s.call('Effector2D','set_colliderMask',c,[0]);step();
    assert.equal(body.totalForce,null);
    // Ten newtons integrated for a single step. Both solvers use
    // single precision for both the timestep and the resulting velocity.
    const single=Math.fround(Math.fround(.02)*10);
    assert.equal(body.velocity.x,single);
    s.call('Effector2D','set_useColliderMask',c,[0]);step();
    assert.equal(body.totalForce.x,10);
    s.call('Behaviour','set_enabled',c,[0]);step();
    assert.equal(body.totalForce,null);
    const other=s.call('Object','Instantiate',null,[go]).$node;
    const copy=s.component(other,'Effector2D');
    assert.notEqual(c,copy);assert.equal(copy.$enabled,false);
    s.call('Behaviour','set_enabled',copy,[1]);step();
    assert.equal(body.totalForce.x,10);
    s.call('Object','Destroy',null,[copy]);
    assert.equal(s.component(other,'Effector2D'),copy);
    assert.equal(s.call('Behaviour','get_enabled',copy,[]),0);
    step();
    assert.equal(body.totalForce,null);
    s.tick(.02);
    assert.equal(s.component(other,'Effector2D'),null);
    assert(!other.dead);
});
test('ConstantForce2D applies at fixed ticks, including relative channels and a mass change',()=>{
    const s=polyScene({v:1,world2D:{},effectors2D:true,nodes:[moving]},[]);
    const n=s.map[1],b=n.body;
    const force=s.call('GameObject','AddComponent',s.component(n,'GameObject'),[],'ConstantForce2D');
    const f=(k,a)=>s.call('ConstantForce2D',k,force,[a]);
    f('set_force',v2(0,5));f('set_relativeForce',v2(3,0));
    s.turn(n,polyMath().euler(0,0,90));
    s.tick(.001);assert(Math.abs(b.velocity.y-.16)<1e-6);
    b.mass=2;f('set_torque',.1);s.tick(.02);
    assert(Math.abs(b.velocity.y-.24)<1e-6&&b.angular.z>0);
});
test('Discrete and continuous bodies keep distinct collision behavior when crossing a thin barrier',()=>{
    for(const continuous of [false,true]){
        const s=polyScene({v:1,world2D:{},nodes:[{...moving,p:[-1,0,0],body:{...moving.body,continuous}},
            {id:2,shapes:[{d2:true,size:[.1,2,1]}]}]},[]);
        s.map[1].body.velocity=v(100,0);s.physics.step(.02);
        assert.equal(s.map[1].p.x<-.5,continuous);
    }
});

test('Slide advances to a blocking surface before stopping in Unity 6.7',()=>{
    const app=play('../Validation/Fixtures/slides'),s=app.state,Q=s.queries2D;
    const mover=app.script('SlideProbe').mover;
    const settings={...Q.movement(),surfaceAnchor:v2(),gravity:v2(),surfaceSlideAngle:30,useNoMove:1};
    const observe=()=>Q.slide(mover,v2(1.35,0),1,settings);
    assert.equal(s.doc.physicsVersion,67);
    const current=observe();
    assert(Math.abs(current.position.x-.9850001)<1e-5);
    assert(Math.abs(current.position.y-30)<1e-5);
    assert.equal(current.iterationsUsed,1);
    // The Unity 6000.2.6f2 reference stops the whole iteration at the
    // original position. Both versions report the same obstacle and cast.
    delete s.doc.physicsVersion;
    const prior=observe();
    assert.equal(prior.position.x,0);
    assert.equal(prior.position.y,30);
    assert.equal(prior.iterationsUsed,1);
    for(const hit of [prior.slideHit,current.slideHit]){
        assert.equal(hit.collider.$node.name,'Wall');
        assert(Math.abs(hit.distance-.995000064)<1e-5);
    }
});
