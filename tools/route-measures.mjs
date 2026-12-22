// Count live simulation objects and ownership in a running Unity Workshop.
// A switch must land on the selected example and leave the persistent hub clean.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {requireComparison} from './simulator-receipt.mjs';

const commit='d6fec18b943393031e54c0473e4fcfcb1d66373a';
const files=["Runtime/WorkshopCapture.cs","Editor/WorkshopPlayer.cs","Editor/RouteExport.cs","Interop/WorkshopTrace.js"];
const sources=()=>Object.fromEntries(files.map(f=>[f,createHash('sha256').update(readFileSync('Validation/'+f)).digest('hex')]));
const order=[
    "Arch",
    "Bounce House",
    "Bounciness",
    "Chain Shape",
    "Conveyor Belt",
    "Custom Filter",
    "Double Domino",
    "Friction",
    "Modify Geometry",
    "Rolling Resistance",
    "Shape Distance",
    "Shape Stack",
    "Stuck Inside",
    "Ball And Chain",
    "Distance Joint",
    "Doohickey",
    "Driving",
    "Ignore Joint",
    "Many Prismatics",
    "Pinball",
    "Scale Ragdoll",
    "Scissor Lift",
    "Slider Joint",
    "Soft Body",
    "Strandbeest",
    "Top Down Friction",
    "User Joint",
    "Wheel Joint",
    "Fragmenting",
    "Geometry Islands",
    "Slicing",
    "Sprite Destruction",
    "Empty",
    "Mesh Deformation"
];
const marker='Workshop | '+order.length+' selections sampled PASS';
const scenes=order.map(x=>x.replaceAll(' ',''));

function validate(rows){
    assert.equal(rows.length,order.length);
    rows.forEach(([index,name,...counts],i)=>{
        assert.equal(index,i);
        assert.equal(name,scenes[i]);
        assert.equal(counts.length,8);
        assert(counts.every(x=>Number.isSafeInteger(x)&&x>=0&&x<32768));
        assert.equal(counts[6],0,'A clone was left in the hub at '+name);
        assert.equal(counts[7],6,'Hub root count at '+name);
    });
    for(let i=0;i<6;i++)assert(rows.some(row=>row[i+2]>0));
}
export function routeReference(log,unity,inputs){
    const lines=log.split(/\r?\n/);
    assert(!lines.some(l=>/Exception:|Error:|Workshop-timeout/.test(l)));
    assert.equal(lines.filter(l=>l.startsWith('Initialize engine version: '+unity+' ')).length,1);
    const activation=lines.filter(l=>/^Workshop-active \d+ (?!Workshop$)/.test(l));
    const visits=lines.filter(l=>l.startsWith('Workshop-visit '));
    assert.equal(activation.length,order.length);
    const frames=[];
    const rows=visits.map((l,i)=>{
        const [at,name,frame,...values]=l.slice('Workshop-visit '.length).split('|');
        assert.equal(at,String(i));
        assert.equal(name,order[i]);
        assert([frame,...values].every(v=>/^\d+$/.test(v)));
        assert.equal(activation[i],'Workshop-active '+(Number(frame)-9)+' '+scenes[i]);
        assert(Number(frame)>(frames.at(-1)||0)+9);
        frames.push(Number(frame));
        return [i,scenes[i],...values.map(Number)];
    });
    validate(rows);
    return {unity,sources:sources(),project:'Unity-Technologies/PhysicsExamples2D',path:'Workshop',
        commit,inputs,platform:'StandaloneOSX',clock:60,activeFrames:10,order,frames,rows};
}

export function routeSummary(lines,script){
    assert.equal(lines.filter(l=>l===marker).length,1);
    assert(script.includes(readFileSync('Validation/Interop/WorkshopTrace.js','utf8').trim()));
    const rows=lines.filter(l=>l.startsWith('Workshop visit ')).map(l=>JSON.parse(l.slice(15)));
    validate(rows);
    const microseconds=[];
    for(const line of lines.filter(l=>l.startsWith('Workshop intervals '))){
        const [,offset,block]=/^Workshop intervals (\d+) (\[.*\])$/.exec(line)||[];
        assert.equal(offset,String(microseconds.length));
        const v=JSON.parse(block);
        assert(Array.isArray(v)&&v.length>0&&v.length<=64&&microseconds.length%64===0);
        microseconds.push(...v);
    }
    const marks=lines.filter(l=>l.startsWith('Workshop arrivals '));
    assert.equal(marks.length,1);
    const arrivals=JSON.parse(marks[0].slice('Workshop arrivals '.length));
    return {sources:sources(),rows,microseconds,arrivals};
}
export function compareRoute(player,lens){
    validate(player);validate(lens);
    assert.deepEqual(player,lens);
    return {scenes:order.length,transitions:order.length-1,count:order.length*8};
}
export function verifyRoute(proof){
    requireComparison(proof,'workshop2d','workshop2d');
    assert(proof.nativeBytes>0&&proof.usage?.entered>0);
    const x=proof.comparison;
    assert.equal(proof.checkpoints.filter(l=>l===marker).length,1);
    const r=JSON.parse(readFileSync('Validation/workshop-route.json','utf8'));
    assert.deepEqual(x.sources,sources());
    assert.deepEqual(r.sources,sources());
    assert.equal(r.unity,proof.unity);
    assert.equal(r.commit,commit);
    assert.equal(r.clock,60);
    assert.equal(r.activeFrames,10);
    assert.deepEqual(r.order,order);
    assert.equal(r.frames.length,order.length);
    assert(r.frames.every((n,i,a)=>Number.isSafeInteger(n)&&n>(a[i-1]||0)+9));
    assert.equal(r.platform,'StandaloneOSX');
    assert.deepEqual(r.inputs.counts,{cs:146,unity:66,prefab:101,uxml:4,uss:1});
    assert.match(r.inputs.digest,/^[a-f0-9]{64}$/);
    const t=x.microseconds;
    // A dropdown can take a variable number of ticks to load its scene.
    // Keep the cumulative reading at each measured visit, including the
    // end, so missing or extra timing blocks fail even on a slow machine.
    assert(Array.isArray(x.arrivals)&&x.arrivals.length===x.rows.length);
    assert(x.arrivals.every((n,i,a)=>Number.isSafeInteger(n)&&n>=(i?a[i-1]+10:9)));
    assert.equal(x.arrivals.at(-1),t.length);
    assert(Array.isArray(t)&&t.length>=10*order.length+5*(order.length-1)&&t.length<150*order.length);
    assert(t.every(v=>Number.isSafeInteger(v)&&v>0));
    return {...compareRoute(r.rows,x.rows),intervals:t.length,fps:t.length*1e6/t.reduce((s,v)=>s+v,0),
        p95:t.slice().sort((a,b)=>a-b)[Math.ceil(t.length*.95)-1]/1000,late:t.filter(v=>30*v>1e6).length};
}
