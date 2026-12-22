// Compare a complete Workshop session with the Unity 6.7 player. Body
// identities use PhysicsWorld.GetBodies order throughout, including spawns.
// There is no nearest-pose matching or retiming.
import {checkFrame} from './game-frame.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {requireComparison} from './simulator-receipt.mjs';
import {readTrace} from './trace-blocks.mjs';

const commit='d6fec18b943393031e54c0473e4fcfcb1d66373a';
const files=["Runtime/WorkshopCapture.cs","Editor/WorkshopPlayer.cs","Editor/WorkshopExport.cs","Interop/ArcTrace.js","Interop/GameFrame.js"];
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const sources=()=>Object.fromEntries(files.map(f=>[f,digest(readFileSync('Validation/'+f))]));
const marker='Arc | 320 frames sampled PASS';
const count=320,poses=2699,length=(count+poses)*4;
const held=i=>[[20,36],[83,94],[151,169],[196,205],[238,251],[284,298]].some(([a,b])=>i>=a&&i<b);

function unpack(samples){
    const b=Buffer.from(samples,'base64');
    assert.equal(b.length,length*4);
    assert.equal(b.toString('base64'),samples);
    const frames=[];
    let offset=0;
    function value(){
        const n=b.readFloatLE(offset);offset+=4;
        assert(Number.isFinite(n));
        return n;
    }
    for(let i=1;i<=count;i++){
        assert.equal(value(),i);
        assert.equal(value(),+held(i),'Flipper input '+i);
        const contacts=value(),n=value();
        assert(Number.isInteger(contacts)&&contacts>=0&&contacts<=128);
        assert.equal(n,i<182?8:9,'Body count at '+i);
        const bodies=[];
        for(let j=0;j<n;j++){
            const p=[value(),value(),value(),value()];
            assert(Math.abs(Math.hypot(p[2],p[3])-1)<1e-4);
            bodies.push(p);
        }
        frames.push({contacts,bodies});
    }
    assert.equal(b.length,offset);
    return frames;
}

export function workReference(log,unity,inputs){
    const lines=log.split(/\r?\n/);
    assert(!lines.some(l=>/Exception:|Error:|Workshop-timeout/.test(l)));
    assert.equal(lines.filter(l=>/^Workshop-visit 0\|Pinball\|\d+\|9\|18\|4\|1\|8\|2\|0\|6$/.test(l)).length,1);
    const values=[];
    for(const l of lines.filter(l=>l.startsWith('Workshop-ball '))){
        const [i,pressed,contacts,...rest]=l.split(' ').slice(1).map(Number);
        values.push(i,pressed,contacts,rest.length/4,...rest);
    }
    const bytes=Buffer.alloc(length*4);
    assert.equal(values.length,length);
    values.forEach((v,i)=>bytes.writeFloatLE(v,4*i));
    const samples=bytes.toString('base64');
    unpack(samples);
    return {unity,sources:sources(),project:'Unity-Technologies/PhysicsExamples2D',path:'Workshop',
        commit,inputs,platform:'StandaloneOSX',entry:'Pinball',clock:60,frames:count,encoding:'float32le',samples};
}

export function compareArc(player,lens){
    const first=unpack(player),second=unpack(lens);
    let peakMM=0,peakDegrees=0,exact=0,observed=0;
    first.forEach(({bodies,contacts},i)=>{
        const frame=second[i];
        assert.equal(frame.contacts,contacts,'Contacts at '+(i+1));
        bodies.forEach((p,j)=>{
            const q=frame.bodies[j];
            const d=Math.hypot(p[0]-q[0],p[1]-q[1])*1000;
            const a=Math.abs(Math.atan2(p[2]*q[3]-p[3]*q[2],p[2]*q[2]+p[3]*q[3]))*180/Math.PI;
            peakMM=Math.max(peakMM,d);
            peakDegrees=Math.max(peakDegrees,a);
            if(p.every((v,k)=>v===q[k]))exact++;
            observed++;
            assert(d<=1&&a<=.1,'Pinball frame '+(i+1)+', body '+j+', '+d+' mm and '+a+' degrees');
        });
    });
    assert.equal(observed,poses);
    return {frames:count,poses:observed,exact,peakMM,peakDegrees};
}

export function arcSummary(lines,script){
    assert.equal(lines.filter(l=>l===marker).length,1);
    assert.equal(lines.filter(l=>l.startsWith('Arc size ')).length,1);
    assert(lines.includes('Arc size '+length));
    assert(script.includes(readFileSync('Validation/Interop/ArcTrace.js','utf8').trim()));
    const microseconds=[];
    for(const line of lines.filter(l=>l.startsWith('Arc intervals '))){
        const [,offset,block]=/^Arc intervals (\d+) (\[.*\])$/.exec(line)||[];
        assert.equal(offset,String(microseconds.length));
        const data=JSON.parse(block);
        assert(Array.isArray(data)&&data.length===Math.min(70,count-1-microseconds.length)&&data.length>0);
        microseconds.push(...data);
    }
    assert.equal(microseconds.length,count-1);
    return {sources:sources(),microseconds,samples:readTrace(lines,'Arc',length*4).toString('base64')};
}

export function verifyArc(proof){
    requireComparison(proof,'pinball','cutouts');
    checkFrame(proof.comparison.image,72);
    assert(proof.nativeBytes>0&&proof.usage?.entered>0);
    const x=proof.comparison;
    assert.equal(proof.checkpoints.filter(l=>l===marker).length,1);
    const r=JSON.parse(readFileSync('Validation/workshop.json','utf8'));
    assert.deepEqual(x.sources,sources());
    assert.deepEqual(r.sources,sources());
    assert.equal(r.unity,proof.unity);
    assert.equal(r.commit,commit);
    assert.equal(r.entry,'Pinball');
    assert.equal(r.clock,60);
    assert.equal(r.frames,count);
    assert.equal(r.encoding,'float32le');
    assert.equal(r.platform,'StandaloneOSX');
    assert.deepEqual(r.inputs.counts,{cs:146,unity:66,prefab:101,uxml:4,uss:1});
    assert.match(r.inputs.digest,/^[a-f0-9]{64}$/);
    const t=x.microseconds;
    assert(Array.isArray(t)&&t.length===count-1&&t.every(v=>Number.isSafeInteger(v)&&v>0));
    return {...compareArc(r.samples,x.samples),fps:t.length*1e6/t.reduce((s,v)=>s+v,0),
        p95:t.slice().sort((a,b)=>a-b)[Math.ceil(t.length*.95)-1]/1000,late:t.filter(v=>30*v>1e6).length};
}
