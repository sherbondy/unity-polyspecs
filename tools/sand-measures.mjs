// Unity's Sandbox creates MonoBehaviours by assembly-qualified string.
// Exercise category changes, object replacement and the same ten steps of
// simulation at 60 Hz. Keep the full CPU comparison separate from the Lens.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {requireComparison} from './simulator-receipt.mjs';

const commit='d6fec18b943393031e54c0473e4fcfcb1d66373a';
const files=["Runtime/SandboxCapture.cs","Editor/SandboxPlayer.cs","Editor/SandboxExport.cs","Interop/SandboxTrace.js"];
const sources=()=>Object.fromEntries(files.map(f=>[f,createHash('sha256').update(readFileSync('Validation/'+f)).digest('hex')]));

const order=[
    ["Arch","Shapes","Arch"],
    ["Bounce House","Shapes","BounceHouse"],
    ["Bounciness","Shapes","Bounciness"],
    ["Buoyancy","Shapes","Buoyancy"],
    ["Card House","Shapes","CardHouse"],
    ["Chain Shape","Shapes","ChainShape"],
    ["Chain Shape Deform","Shapes","ChainShapeDeform"],
    ["Character Mover","Shapes","CharacterMover"],
    ["Confined","Shapes","Confined"],
    ["Contact Manifold","Shapes","ContactManifold"],
    ["Conveyor Belt","Shapes","ConveyorBelt"],
    ["Custom Filter","Shapes","CustomFilter"],
    ["Double Domino","Shapes","DoubleDomino"],
    ["Ellipse Polygons","Shapes","EllipsePolygons"],
    ["Explode","Shapes","Explode"],
    ["Friction","Shapes","Friction"],
    ["Modify Geometry","Shapes","ModifyGeometry"],
    ["Rolling Resistance","Shapes","RollingResistance"],
    ["Rounded Polygons","Shapes","RoundedPolygons"],
    ["Shape Distance","Shapes","ShapeDistance"],
    ["Shape Stack","Shapes","ShapeStack"],
    ["Stuck Inside","Shapes","StuckInside"],
    ["Triggers","Shapes","Triggers"],
    ["Wind","Shapes","Wind"],
    ["Ball And Chain","Joints","BallAndChain"],
    ["Cloth","Joints","JointCloth"],
    ["Desk Lamp","Joints","DeskLamp"],
    ["Distance Joint","Joints","DistanceJoint"],
    ["Doohickey","Joints","Doohickey"],
    ["Driving","Joints","Driving"],
    ["Gear Lift","Joints","GearLift"],
    ["Ignore Joint","Joints","IgnoreJoint"],
    ["Many Prismatics","Joints","ManyPrismatics"],
    ["Pinball","Joints","Pinball"],
    ["Scale Ragdoll","Joints","ScaleRagdoll"],
    ["Scissor Lift","Joints","ScissorLift"],
    ["Slider Joint","Joints","SliderJoint"],
    ["Soft Body","Joints","SoftBody"],
    ["Strandbeest","Joints","Strandbeest"],
    ["Top Down Friction","Joints","TopDownFriction"],
    ["User Joint","Joints","UserJoint"],
    ["Wheel Joint","Joints","WheelJoint"],
    ["Fragmenting","Advanced","Fragmenting"],
    ["Geometry Islands","Advanced","GeometryIslands"],
    ["Slicing","Advanced","Slicing"],
    ["Sprite Destruction","Advanced","SpriteDestruction"],
    ["Empty","Custom","EmptyExample"],
    ["Mesh Deformation","Experiments","MeshDeformation"]
];
const limit=150;
const marker='Sandbox | 36 selections sampled PASS';
function validate(rows,route){
    assert.equal(rows.length,route.length);
    for(let i=0;i<route.length;i++){
        const [at,type,bodies,shapes,joints,contacts,active,stale,...values]=rows[i];
        assert.equal(at,i);
        assert.equal(type,route[i][2]);
        assert([bodies,shapes,joints,contacts].every(x=>Number.isSafeInteger(x)&&x>=0&&x<=32768));
        assert.equal(active,1,type+' active components');
        assert.equal(stale,0,type+' previous components');
        assert.equal(values.length,Math.min(8,bodies)*4);
        assert(values.every(Number.isFinite));
        for(let j=0;j<values.length;j+=4)
            assert(Math.abs(Math.hypot(values[j+2],values[j+3])-1)<.0001,type+' orientation');
    }
}
function readPlayer(log,unity,route){
    const lines=log.split(/\r?\n/);
    assert(!lines.some(l=>/Exception:|Error:|Sandbox-timeout/.test(l)));
    assert.equal(lines.filter(l=>l.startsWith('Initialize engine version: '+unity+' ')).length,1);
    const rows=lines.filter(l=>l.startsWith('Sandbox-visit ')).map((line,i)=>{
        const [at,name,frame,type,...values]=line.slice('Sandbox-visit '.length).split('|');
        assert.equal(at,String(i));
        assert.equal(name,route[i][0]);
        assert.equal(frame,String((i+1)*10));
        assert(values.every(x=>/^-?\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?$/.test(x)));
        const [b,s,j,c,...poses]=values.map(Number);
        return [i,type,b,s,j,c,1,0,...poses.map(Math.fround)];
    });
    validate(rows,route);
    return rows;
}
function lightRoute(rows){
    validate(rows,order);
    const light=order.filter((_,i)=>rows[i][2]+rows[i][3]+rows[i][4]<=limit);
    assert.equal(light.length,36);
    return light;
}
export function compareSand(player,lens,route){
    validate(player,route);validate(lens,route);
    let values=0,exact=0,error=0;
    for(let i=0;i<player.length;i++){
        const a=player[i],b=lens[i];
        assert.deepEqual(b.slice(0,8),a.slice(0,8));
        for(let j=8;j<a.length;j++){
            const delta=Math.abs(a[j]-b[j]);
            assert(delta<=1e-4,a[1]+' body '+Math.floor((j-8)/4)+' component '+(j%4)+' differs by '+delta);
            if(delta===0)exact++;
            values++;error=Math.max(error,delta);
        }
    }
    return {selections:route.length,transitions:route.length-1,counts:route.length*4,poses:values/4,values,exact,error};
}
export function sandReference(complete,selected,host,unity,inputs){
    const rows=readPlayer(complete,unity,order),route=lightRoute(rows);
    const player=readPlayer(selected,unity,route);
    const observed=visits(host,order);
    return {unity,sources:sources(),project:'Unity-Technologies/PhysicsExamples2D',path:'Sandbox',
        commit,inputs,platform:'StandaloneOSX',clock:60,steps:10,limit,route,player,
        local:{order,rows,observed,result:compareSand(rows,observed,order)}};
}
function visits(lines,route){
    const rows=lines.filter(l=>l.startsWith('Sandbox visit ')).map(l=>JSON.parse(l.slice(14)));
    validate(rows,route);
    return rows;
}
export function sandSummary(lines,script){
    assert.equal(lines.filter(l=>l===marker).length,1);
    assert(script.includes(readFileSync('Validation/Interop/SandboxTrace.js','utf8').trim()));
    const rows=visits(lines,reference().route);
    const microseconds=[];
    for(const line of lines.filter(l=>l.startsWith('Sandbox intervals '))){
        const [,offset,block]=/^Sandbox intervals (\d+) (\[.*\])$/.exec(line)||[];
        assert.equal(offset,String(microseconds.length));
        const v=JSON.parse(block);
        assert(Array.isArray(v)&&v.length>0&&v.length<=64&&microseconds.length%64===0);
        microseconds.push(...v);
    }
    const marks=lines.filter(l=>l.startsWith('Sandbox arrivals '));
    assert.equal(marks.length,1);
    const arrivals=JSON.parse(marks[0].slice('Sandbox arrivals '.length));
    return {sources:sources(),rows,microseconds,arrivals};
}
function reference(){
    const r=JSON.parse(readFileSync('Validation/sandbox-route.json','utf8'));
    assert.deepEqual(r.sources,sources());
    assert.equal(r.project,'Unity-Technologies/PhysicsExamples2D');
    assert.equal(r.path,'Sandbox');
    assert.equal(r.commit,commit);
    assert.equal(r.clock,60);assert.equal(r.steps,10);assert.equal(r.limit,limit);
    assert.equal(r.platform,'StandaloneOSX');
    assert.deepEqual(r.inputs.counts,{cs:91,unity:1,prefab:0,uxml:5,uss:1});
    assert.match(r.inputs.digest,/^[a-f0-9]{64}$/);
    assert.deepEqual(r.local.order,order);
    assert.deepEqual(r.route,lightRoute(r.local.rows));
    assert.deepEqual(r.local.result,compareSand(r.local.rows,r.local.observed,order));
    validate(r.player,r.route);
    return r;
}
export function verifySand(proof){
    requireComparison(proof,'sandbox2d','sandbox2d');
    assert(proof.nativeBytes>0&&proof.usage?.entered>0);
    const r=reference(),x=proof.comparison;
    assert.equal(proof.checkpoints.filter(l=>l===marker).length,1);
    assert.deepEqual(x.sources,sources());
    assert.equal(r.unity,proof.unity);
    const t=x.microseconds;
    // A dropdown can take a variable number of ticks to load its scene.
    // Keep the cumulative reading at each measured visit, including the
    // end, so missing or extra timing blocks fail even on a slow machine.
    assert(Array.isArray(x.arrivals)&&x.arrivals.length===x.rows.length);
    assert(x.arrivals.every((n,i,a)=>Number.isSafeInteger(n)&&n>=(i?a[i-1]+10:9)));
    assert.equal(x.arrivals.at(-1),t.length);
    assert(Array.isArray(t)&&t.length>=10*r.route.length+5*(r.route.length-1)&&t.length<150*r.route.length);
    assert(t.every(v=>Number.isSafeInteger(v)&&v>0));
    return {...compareSand(r.player,x.rows,r.route),intervals:t.length,fps:t.length*1e6/t.reduce((s,v)=>s+v,0),
        p95:t.slice().sort((a,b)=>a-b)[Math.ceil(t.length*.95)-1]/1000,late:t.filter(v=>30*v>1e6).length};
}
