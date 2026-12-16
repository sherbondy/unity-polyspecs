import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyMass} from '../tools/mass-evidence.mjs';
import {available,digest,nativeReport,openDriver} from '../tools/compare-native.mjs';
import {polyMath,play,polyScene} from '../tools/runtime.mjs';

const saved=JSON.parse(readFileSync('Validation/native-physics.json','utf8'));
const withDriver={skip:!available&&'Use Native~/build-physics.py --targets host with --node-include for the native replay'};
function check(report){
    for(const [key,count] of [['rigid',2160],['hinges',2640]]){
        const r=report[key];
        assert.equal(r.samples,count);
        assert.equal(r.steps,120);
        assert.equal(r.checks,key==='rigid'?18:12);
        assert.equal(r.within1mmAnd1deg,count,JSON.stringify(r.firstMiss));
        assert(r.maxPositionErrorMm<=1&&r.maxAngleErrorDegrees<=1);
    }
    assert(report.hinges.maxMotorAngleError<.02);
    assert(report.hinges.maxMotorSpeedError<.01);
    assert(report.hinges.maxForceError<.01);
    assert(report.hinges.maxTorqueError<.01);
    for(const row of Object.values(report.penetration)){
        assert.equal(row.matches,row.samples);
        assert.equal(row.within2mmAnd3deg,row.hits);
    }
    for(const row of Object.values(report.overlaps))assert.equal(row.matches,row.samples);
    for(const [shape,row] of Object.entries(report.sweeps)){
        assert.equal(row.matches,row.samples);
        for(const metric of ['distancesWithin1mm','pointsWithin5mm','normalsWithin3deg','matchingTriangles'])
            assert(row[metric]===row.hits,shape+' '+metric+' '+row[metric]+'/'+row.hits);
    }
}

test('Archived Unity 3D comparisons match the complete exports and reference inputs',()=>{
    for(const key of ['rigid','hinges','surfaces','sweeps'])assert.equal(digest(key),saved.fixtures[key],key);
    check(saved);
});
test('PhysX host replay follows Unity poses, joint limits, cast hits and callbacks',withDriver,()=>{
    check(nativeReport());
});
test('mass properties match Unity for all eight automatic and manual modes',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/mass.json'));
    assert(verifyMass(proof)<=1e-5);
    const bytes=Buffer.from(proof.comparison.simulator,'base64');
    bytes.writeFloatLE(.5,16*4*(13*4+3));
    proof.comparison.simulator=bytes.toString('base64');
    assert.throws(()=>verifyMass(proof));
});
test('a kinematic prop retains its current centre until dynamic simulation resumes',withDriver,()=>{
    const s=polyScene({v:1,world3D:{simulationMode:2},nodes:[{id:1,p:[1,.2,0],body:{
        mass:1,gravity:0,kinematic:true,savedCenter:[.36,.15,0],savedInertia:[4,5,6],
        savedInertiaRotation:[0,0,0,1],inertia:[.1666667,.1666667,.1666667]},
        shapes:[{enabled:true,size:[1,1,1],center:[0,0,0]}]}]},[],{},openDriver());
    const body=s.component(s.map[1],'Rigidbody');
    const call=(name,...args)=>s.call('Rigidbody',name,body,args);
    const near=(v,w)=>assert(Math.abs(v-w)<1e-5,v+' vs '+w);
    try{
        call('set_automaticCenterOfMass',false);
        assert(!call('get_automaticCenterOfMass'));
        near(call('get_worldCenterOfMass').x,1);
        call('set_isKinematic',false);
        near(call('get_worldCenterOfMass').x,1.36);
        call('ResetCenterOfMass');
        near(call('get_worldCenterOfMass').x,1);
        call('set_automaticInertiaTensor',false);
        near(call('get_inertiaTensor').y,5);
        call('ResetInertiaTensor');
        near(call('get_inertiaTensor').y,1/6);
        const shape=s.component(s.map[1],'BoxCollider');
        s.call('BoxCollider','set_center',shape,[polyMath().v(.2,0,0)]);
        near(call('get_worldCenterOfMass').x,1.2);
    }finally{s.physics.close()}
});

test('3D state belongs to one scene and survives variable render rates',withDriver,()=>{
    const native=openDriver();
    for(const rate of [15,24,30,60,90,120]){
        const a=play('../Validation/Fixtures/hinges',new Map(),{native});
        const b=play('../Validation/Fixtures/rigid',new Map(),{native});
        try{
            a.tick(1);b.tick(1);
            for(let i=0;i<rate*2;i++){a.tick(1,1/rate);b.tick(1,1/rate)}
            a.tick(rate,1/rate);
            assert.equal(a.script('HingeProbe').breaks,1);
            assert.equal(a.script('HingeProbe').threshold,5);
            assert.equal(a.script('HingeProbe').checks,12);
            assert.equal(a.script('HingeProbe').fuse.$dead,true);
            a.state.physics.world3D.close();
            b.tick(rate,1/rate);
            assert.equal(b.script('RigidProbe').checks,18);
            assert.deepEqual(a.logs,[]);assert.deepEqual(b.logs,[]);
        }finally{
            a.state.physics.world3D.close();b.state.physics.world3D.close();
        }
    }
});
test('Cloned and disabled constraints keep their own settings and release native actors',withDriver,()=>{
    const native=openDriver(),app=play('../Validation/Fixtures/hinges',new Map(),{native});
    const {state:s}=app,{v,q}=polyMath(),joints=s.physics.joints3D;
    try{
        app.tick(10,.02);
        const original=s.find('Motor'),motor=s.component(original,'HingeJoint');
        const copy=s.duplicate(original,[v(0,6,-4),q()]),clone=s.component(copy,'Joint');
        assert.notEqual(clone,motor);
        assert.equal(clone.$joint3D.connectedAnchor.y,6);
        const config=joints.call(clone,'get_motor');
        config.targetVelocity=15;
        assert.equal(joints.call(clone,'get_motor').targetVelocity,90);
        joints.call(clone,'set_motor',config);
        assert.equal(joints.call(motor,'get_motor').targetVelocity,90);
        app.tick(10,.02);
        assert(Math.abs(clone.$joint3D.velocity-15)<.01);
        s.enable(copy,false);app.tick(2,.02);
        assert(!clone.attached);
        s.enable(copy,true);app.tick(2,.02);assert(clone.attached);
        const body=s.component(copy,'Rigidbody'),shape=s.component(copy,'Collider');
        s.call('Object','Destroy',null,[shape]);
        app.tick(2,.02);
        assert(!copy.dead&&shape.$dead&&s.component(copy,'Collider')===null);
        s.call('Object','Destroy',null,[clone]);
        app.tick(2,.02);
        assert(!s.component(copy,'Joint'));
        s.call('Object','Destroy',null,[body]);
        app.tick(2,.02);
        assert(!copy.dead&&body.$dead&&!s.component(copy,'Rigidbody'));
        assert(s.component(original,'Joint')===motor);
    }finally{s.physics.world3D.close()}
});

const moving=(id,extra={},parent=0)=>({id,name:'Body '+id,parent,active:true,p:[0,0,0],q:[0,0,0,1],s:[1,1,1],
    body:{mass:1,gravity:0,initialVelocity:[1,0,0],...extra},
    shapes:[{size:[.1,.1,.1],center:[0,0,0],enabled:true,d2:!!extra.d2}]});
function interpolation(d2,native){
    const seen=[];
    const s=polyScene({v:1,dt:.02,world3D:native?{}:null,world2D:d2?{}:null,nodes:[moving(1,{d2,interpolation:1})]},[],
        {sync:state=>seen.push(state.world(state.map[1]).p.x)},native);
    const n=s.map[1],b=s.component(n,d2?'Rigidbody2D':'Rigidbody'),near=(x,y)=>assert(Math.abs(x-y)<1e-5,x+' vs '+y);
    try{
        s.tick(.005);near(seen.at(-1),.005);near(s.world(n).p.x,.02);
        s.tick(.01);near(seen.at(-1),.015);near(s.world(n).p.x,.02);
        s.tick(.01);near(seen.at(-1),.025);near(s.world(n).p.x,.04);
        s.call(b.$type,'set_interpolation',b,[2]);
        s.tick(.02);near(seen.at(-1),.065);near(s.world(n).p.x,.06);
        assert.throws(()=>s.physics.present(.01,()=>{throw Error('interrupted render')}),/interrupted/);
        near(s.world(n).p.x,.06);
        s.move(n,{x:4,y:1,z:0});s.tick(.001);near(seen.at(-1),4);
        s.call(b.$type,'set_interpolation',b,[0]);s.tick(.02);
        near(seen.at(-1),s.world(n).p.x);assert.equal(s.physics.smooth.size,0);
    }finally{s.physics.world3D?.close()}
}
test('Interpolation and extrapolation affect presentation only, including Box2D',()=>{
    interpolation(false,null);interpolation(true,null);
});
test('PhysX interpolation leaves authoritative poses intact',withDriver,()=>interpolation(false,openDriver()));
test('Parent and child rigidbodies consume a world-space step in hierarchy order',withDriver,()=>{
    const parent=moving(2),child=moving(1,{initialVelocity:[-1,0,0]},2);
    child.p=[0,1,0];
    for(const nodes of [[parent,child],[child,parent]]){
        const s=polyScene({v:1,dt:.02,world3D:{},nodes},[],{},openDriver());
        try{
            s.tick(.001);
            for(let i=0;i<9;i++)s.tick(.02);
            assert(Math.abs(s.world(s.map[2]).p.x-.2)<1e-6);
            assert(Math.abs(s.world(s.map[1]).p.x+.2)<1e-6);
        }finally{s.physics.world3D.close()}
    }
});

test('Unity additive clock and interpolation agree at Update for Transform and Rigidbody separately',withDriver,()=>{
    const rows=JSON.parse(readFileSync('Validation/physics-clock.json','utf8')).data;
    assert.equal(rows.length,14);
    const nodes=[0,1,2].map((interpolation,i)=>({
        ...moving(i+1,{interpolation,initialAngular:[0,1,0],angularDrag:.05}),p:[0,0,i*2]
    }));
    const s=polyScene({v:1,dt:.02,world3D:{},nodes},[],{},openDriver());
    try{
        const c=s.time;
        c.loadedAt=c.time=c.unscaledTime=rows[0].seconds-1/60;
        c.fixedTime=c.fixedUnscaledTime=rows[0].fixedSeconds;
        for(const r of rows){
            s.tick(1/60);
            assert(Math.abs(c.fixedTime-r.fixedSeconds)<1e-6);
            assert.equal(r.values.length,12);
            const actual=[];
            for(let i=1;i<=3;i++){
                for(const [name,axis] of [['position','x'],['rotation','y']]){
                    for(const type of ['Rigidbody','Transform']){
                        const comp=s.component(s.map[i],type);
                        actual.push(s.call(type,'get_'+name,comp,[])[axis]);
                    }
                }
            }
            for(const [i,a] of actual.entries())
                assert(Math.abs(a-r.values[i])<2e-6,`${r.frame}/${i}  ${a} vs ${r.values[i]}`);
        }
        const n=s.map[2];
        s.call('Transform','set_localPosition',s.component(n,'Transform'),[polyMath().v(5,6,7)]);
        assert.equal(s.world(n).p.y,6);
        assert.equal(s.unityWorld(n).p.y,6);
    }finally{s.physics.world3D.close()}
});
