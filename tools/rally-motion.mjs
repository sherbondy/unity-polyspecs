// Compare motor-driven travel and parking with Unity's isolated 2D physics scene.
// Simulated input is a ray selection on the exported XRI controls, never a pose.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {editorOf} from './unity-version.mjs';
import {checkCourseCapture,consumerBuilds,sampleRunner} from './installed-sample.mjs';
const open=sampleRunner('dusk-rally','kit-rally');
const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const mm=x=>Math.round(x*1000);
const hz=50;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)*1000;
const round=x=>+x.toFixed(5);
const run=(ref,step,record)=>{
    const app=open();
    const s=app.state;
    let g=app.script('DuskRally');
    if(ref.instantiated){
        const original=g,root=g.$node;
        s.enable(root,false);
        const copy=s.duplicate(root,[]);
        s.enable(copy,true);
        g=copy.scripts.find(c=>c.$type.endsWith('.DuskRally'));
        assert.notEqual(g.chassis,original.chassis);
        assert.equal(g.frontAxle.$joint.connectedBody,g.front);
        assert.equal(g.rearAxle.$joint.connectedBody,g.rear);
    }
    const world=c=>s.world(c.$node);
    const position=c=>world(c).p;
    const touch=c=>!!s.call('Rigidbody2D','IsTouching',c,[g.road]);
    function command(c,held){
        const p=position(c);
        s.spatial.update({slot:0,x:.5,y:.5,held,ray:[0,0,-18,p.x,p.y,p.z+18]});
    }
    // Unity's capture calls SetDrive between physics steps. XRI selects in
    // Dynamic Update, after that frame's FixedUpdates. Dispatch the real
    // ray in a zero-time frame and verify the motor before advancing physics.
    function press(control,gear){
        const clock=s.time.fixedTime,before=sample();
        command(control,true);
        app.tick(1,0);
        assert.equal(s.time.fixedTime,clock);
        assert.deepEqual(sample(),before);
        assert.equal(g.direction,gear);
    }
    function sample(){
        const {p,q}=world(g.chassis);
        return {chassis:p,front:position(g.front),rear:position(g.rear),angle:Math.atan2(q.z,q.w)*360/Math.PI,
            speed:s.call('Rigidbody2D','get_linearVelocity',g.chassis,[]).x,frontTouch:touch(g.front),rearTouch:touch(g.rear)};
    }
    // Keep the render path small. One sample per fixed tick, in mm and
    // tenths of a degree. Angles come from the tires' actual rotations.
    const sprite=c=>{
        const {p,q}=world(c);
        return [mm(p.x),mm(p.y),Math.round(Math.atan2(q.z,q.w)*3600/Math.PI)];
    };
    const frame=()=>[...sprite(g.chassis),...sprite(g.front),...sprite(g.rear)];
    assert.equal(app.doc.dt,ref.dt);
    // The runtime includes a zero-time FixedUpdate on its first frame.
    app.tick(ref.settle-1,1/hz);
    const poses=record?[sample()]:[],drivePath=record?[frame()]:[],brakePath=[];
    press(g.drive,1);
    for(let i=1;i<=step;i++){
        app.tick(1,1/hz);
        if(i===1)command(g.drive,false);
        if(record){poses.push(sample());drivePath.push(frame())}
    }
    assert.equal(g.direction,1);
    const inZone=!!g.inZone,brake=sample();
    press(g.brake,0);
    let arrival=0;
    for(let i=1;i<=ref.brake;i++){
        app.tick(1,1/hz);
        brakePath.push(frame());
        if(i===1)command(g.brake,false);
        if(g.station===1&&!arrival)arrival=i;
    }
    assert.equal(g.direction,0);
    assert.deepEqual(app.logs,[]);
    return {poses,drivePath,brakePath,station:g.station,arrival,inZone,brake,rest:sample()};
};
function compare(instantiated){
    const stem=instantiated?'rally-clone':'rally';
    const file=process.argv.includes('--consumer')?consumerBuilds()+'/Captures/'+stem+'.json':'Validation/'+stem+'-unity.json';
    if(open.receipt)checkCourseCapture(file,open.receipt);
    const ref=JSON.parse(readFileSync(file,'utf8'));
    assert.equal(ref.instantiated,instantiated);
    assert.equal(ref.version,open.receipt?.unity||editorOf());
    assert.ok(Math.abs(ref.dt*hz-1)<1e-6);
    assert.equal(ref.forward.length,151);
    assert.equal(ref.stops.length,91);
    const stats={unity:ref.version,sha256:hash(file),poseCount:0,within1mm:0,contactChecks:0,
        contactsMatched:0,matchingZone:0,matchingStation:0,matchingArrival:0,passes:0,
        maxChassisMm:0,maxTireMm:0,maxAngleDegrees:0,maxSpeedDifference:0};
    function pose(a,b){
        const p=distance(a.chassis,b.chassis);
        const tire=Math.max(distance(a.front,b.front),distance(a.rear,b.rear));
        stats.poseCount++;
        stats.contactChecks+=2;
        stats.contactsMatched+=+(a.frontTouch===b.frontTouch)+ +(a.rearTouch===b.rearTouch);
        if(Math.max(p,tire)<=1)stats.within1mm++;
        stats.maxChassisMm=Math.max(stats.maxChassisMm,round(p));
        stats.maxTireMm=Math.max(stats.maxTireMm,round(tire));
        stats.maxAngleDegrees=Math.max(stats.maxAngleDegrees,round(Math.abs(a.angle-b.angle)));
        stats.maxSpeedDifference=Math.max(stats.maxSpeedDifference,round(Math.abs(a.speed-b.speed)));
    }
    const forward=[],stops=[],braking=[];
    let drive;
    for(const [i,u] of ref.stops.entries()){
        assert.equal(u.drive,60+i);
        const t=run(ref,u.drive,u.drive===150);
        braking.push(t.brakePath);
        if(t.poses.length)drive=t.drivePath;
        if(t.poses.length)for(const [j,p] of t.poses.entries()){
            const o=ref.forward[j];
            pose(p,o);
            forward.push([mm(p.chassis.x),mm(o.chassis.x),mm(p.chassis.y),mm(o.chassis.y),
                mm(p.speed),mm(o.speed),Math.round(p.angle*100),Math.round(o.angle*100),
                +p.frontTouch+2*(+p.rearTouch),+o.frontTouch+2*(+o.rearTouch)]);
        }
        pose(t.rest,u.rest);
        if(t.inZone===u.inZone)stats.matchingZone++;
        if(t.station===u.station)stats.matchingStation++;
        if(t.arrival===u.arrival)stats.matchingArrival++;
        if(t.station)stats.passes++;
        stops.push([u.drive*20,mm(t.rest.chassis.x),mm(u.rest.chassis.x),t.arrival*20,u.arrival*20,
            +t.inZone,+u.inZone,t.station,u.station,round(distance(t.rest.chassis,u.rest.chassis))]);
    }
    console.log(instantiated?'Instantiated':'Loaded',stats);
    assert.equal(stats.matchingStation,91);
    assert.equal(stats.matchingArrival,91);
    assert.equal(stats.matchingZone,91);
    assert.equal(stats.contactsMatched,stats.contactChecks);
    assert.ok(stats.maxChassisMm<2&&stats.maxTireMm<3&&stats.maxAngleDegrees<.2);
    return {stats,forward,stops,drive,braking};
}
const report={
    course:'Dusk Rally · first stop · Unity Play Mode v translated C# on the PolySpecs CPU host',
    sceneSha256:hash('Examples/dusk-rally/scene.json'),methodsSha256:hash('Examples/dusk-rally/methods.js'),
    stepMs:20,settleSteps:20,brakeSteps:60,centerMm:-2300,radiusMm:560,
    forwardFields:'xMm unityX yMm unityY speedMmPerS unitySpeed angleCentiDegrees unityAngle tireMask unityMask',
    pathFields:'chassis, front and rear. Each triplet gives x and y in mm, then rotation in tenths of a degree.',
    stopFields:'brakeMs xMm unityX parkMs unityPark inZone unityInZone score unityScore centerErrorMm',
    loaded:compare(false),instantiated:compare(true)
};
if(process.argv.includes('--write')){
    if(open.receipt)writeFileSync('Validation/installed-rally.json',JSON.stringify({
        ...open.receipt,loaded:report.loaded.stats,instantiated:report.instantiated.stats
    },null,2)+'\n');
    else writeFileSync('Validation/rally-motion.json',JSON.stringify(report)+'\n');
}
