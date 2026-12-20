// Signed Simulator replays share only the workload and input clock with
// the macOS player. Reconstruct the comparison from both saved traces.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join,resolve,basename} from 'node:path';
import {createHash} from 'node:crypto';
import {requireComparison} from './simulator-receipt.mjs';
import {readTrace} from './trace-blocks.mjs';
import {sources as verifyUpstream} from './jobs-sources.mjs';

const base='Validation';
const frames=180,seekers=20,targets=36;
const samples=new Set([1,2,3,30,60,90,120,150,180]);
const steps=[
    ['Parallel',235,736],['Fragments',79,289],['Owners',20,22],
    ['Queues',39,159],['Lists',10,149],['Rings',180,273],
    ['Bytes',20,86],['Unsigned',302,478],['SignedAndDelta',130,393],
    ['TextPackets',35,256],['Buckets',183,184],['Nearest',97,353],
    ['SharedLists',10,24],['Sorting',0,50],['Deferred',5,166],
    ['Flags',251,253],['Counters',4,6],['GridKeys',78,34],
    ['RawMaps',58,23],['SetMath',13,84],['Queries',101,29],
    ['Layouts',116,316],['Fields',65,320],['Scalars',33,152],
    ['InlineViews',5,15],['Formatting',3,72],['GrowingText',13,77],
    ['TextBytes',7,28],['ByteOrder',8,43],['Appended',85,101]
];
const checks=steps.reduce((n,p)=>n+p[1],0),values=steps.reduce((n,p)=>n+p[2],0);
const hash=f=>createHash('sha256').update(readFileSync(f)).digest('hex');
const title=k=>k?'Seek '+k+' | 180 updates, 56 actors captured':'Stream | '+checks+' checks, '+values+' measurements PASS';
function assets(stage){
    const key=stage?'Seek':'Stream';
    const files=['jobs101.json','Editor/'+key+'Export.cs','Runtime/'+key+'Capture.cs','Interop/'+key+'Trace.js'];
    if(!stage)files.push('Runtime/StreamTrial.cs');
    return Object.fromEntries(files.map(x=>[x,hash(join(base,x))]));
}
function stageOf(label){
    assert.match(label,/^(?:seek[1-4]|stream)$/);
    return label==='stream'?0:Number(label.slice(-1));
}
function length(stage){
    return 4*(stage?frames*(3+(stage>1?3*seekers:0))+samples.size*3*(seekers+targets)*(stage>1?2:1):values);
}
function decode(encoded,size){
    assert.equal(typeof encoded,'string');
    assert.equal(encoded.length,Math.ceil(size/3)*4);
    const data=Buffer.from(encoded,'base64');
    assert.equal(data.toString('base64'),encoded);
    assert.equal(data.length,size);
    for(let i=0;i<size;i+=4)assert(Number.isFinite(data.readFloatLE(i)),'Non-finite sample at byte '+i);
    return data;
}
function clockCheck(n){assert.equal(n,Math.fround(1/30),'Unexpected simulated time step')}
function extractPlayer(stage,input){
    const moving=3*(seekers+targets),extra=stage>1?moving+3*seekers:0;
    assert.equal(input.length,16+4*frames*(2+moving+extra));
    assert.deepEqual(Array.from({length:4},(_,i)=>input.readInt32LE(i*4)),[stage,seekers,targets,frames]);
    const output=Buffer.alloc(length(stage));
    let at=16,w=0;
    for(let frame=1;frame<=frames;frame++){
        assert.equal(input.readInt32LE(at),frame);
        const dt=input.readFloatLE(at+4);
        clockCheck(dt);
        output.writeFloatLE(frame,w);
        // Reserve the elapsed-time slot. Unity sets the logical clock only.
        output.writeFloatLE(dt,w+8);
        at+=8;w+=12;
        const size=moving*(stage>1?2:1)*4;
        if(samples.has(frame))w+=input.copy(output,w,at,at+size);
        at+=size;
        if(stage>1){
            w+=input.copy(output,w,at,at+12*seekers);
            at+=12*seekers;
        }
    }
    assert.equal(at,input.length);
    assert.equal(w,output.length);
    return output;
}
function take(data){
    let at=0;
    const number=()=>{const x=data.readFloatLE(at);at+=4;return x};
    const array=n=>Array.from({length:n},()=>[number(),number(),number()]);
    return {number,array,finish(){assert.equal(at,data.length)}};
}
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
function nearest(search,points,chosen){
    for(let j=0;j<search.length;j++){
        const nearest=Math.min(...points.map(p=>distance(search[j],p)));
        assert(points.some(t=>distance(t,chosen[j])<=.0001),'Query chose a point outside the target array');
        assert(Math.abs(distance(search[j],chosen[j])-nearest)<=.0001,'Query did not select a nearest target');
    }
}
function compareFrames(stage,ref,observed,visit){
    const a=take(ref),b=take(observed),intervals=[];
    let peak=0,choices=0,exact=0,points=0,first,changed=0;
    for(let frame=1;frame<=frames;frame++){
        assert.equal(a.number(),frame);assert.equal(b.number(),frame);
        assert.equal(a.number(),0);
        const micros=b.number();
        assert(Number.isSafeInteger(micros)&&micros>0&&micros<10_000_000);
        intervals.push(micros);
        clockCheck(a.number());clockCheck(b.number());
        function checkGroup(n,label){
            const x=a.array(n),y=b.array(n);
            for(let i=0;i<n;i++){
                const delta=distance(x[i],y[i]);
                assert(delta<=.001,label+' at frame '+frame+', index '+i+' diverged by '+delta+' m');
                if(label==='Nearest'){choices++;if(delta===0)exact++}
                points++;peak=Math.max(peak,delta);
            }
            return [x,y];
        }
        const snapshot=samples.has(frame);
        let actors,inputs,output;
        if(snapshot){
            actors=checkGroup(seekers+targets,'Actor');
            if(!first)first=actors[0];
            if(frame===frames)changed=actors[0].filter((p,i)=>distance(p,first[i])>.001).length;
            if(stage>1)inputs=checkGroup(seekers+targets,'Query input');
        }
        if(stage>1)output=checkGroup(seekers,'Nearest');
        if(snapshot){
            if(stage>1)for(const i of [0,1])
                nearest(inputs[i].slice(0,seekers),inputs[i].slice(seekers),output[i]);
            if(visit)visit({frame,actors,inputs,output});
        }
    }
    a.finish();b.finish();
    assert.equal(changed,56,'Every actor must move');
    assert.equal(choices,stage>1?seekers*frames:0);
    const sorted=[...intervals].sort((x,y)=>x-y);
    return {frames,seekers,targets,changed,points,choices,exact,peak,
        fps:Number((frames*1e6/intervals.reduce((a,b)=>a+b,0)).toFixed(6)),
        p95Microseconds:sorted[Math.ceil(.95*frames)-1],peakMicroseconds:sorted.at(-1),
        late:intervals.filter(v=>v>1e6/30).length};
}
function comparePhases(q,a,b){
    assert.deepEqual(q.phases,steps);
    let cursor=0;
    for(const [name,,count] of steps){
        for(let i=0;i<count;i++,cursor+=4)
            assert.equal(b.readFloatLE(cursor),a.readFloatLE(cursor),name+' difference at '+i);
    }
    assert.equal(cursor,a.length);
    assert(a.some(x=>x!==0));
    return {phases:steps.length,checks,values};
}
export function verifyJobs(proof,visit){
    const stage=stageOf(proof.label);
    requireComparison(proof,proof.label,proof.label);
    assert.equal(proof.unity,'6000.7.1f1');
    assert.equal(proof.checkpoints.filter(x=>x===title(stage)).length,1);
    assert.equal(proof.methods,proof.usage.emittedMethods);
    assert(proof.usage.entered>0&&proof.usage.entered<=proof.methods);
    assert(proof.usage.reached>0&&proof.usage.reached<=proof.usage.slots);
    const q=proof.comparison;
    assert.equal(q.player,'StandaloneOSX');
    assert.deepEqual(q.sources,assets(stage));
    const a=decode(q.reference,length(stage)),b=decode(q.simulator,length(stage));
    return stage?compareFrames(stage,a,b,visit):comparePhases(q,a,b);
}
function phaseTable(lines,raw){
    const rows=lines.filter(l=>l.startsWith('Stream phase '));
    assert.equal(raw.length,steps.length*8);
    assert.equal(rows.length,steps.length);
    return steps.map(([name],i)=>{
        const a=raw.readInt32LE(i*8),b=raw.readInt32LE(i*8+4);
        assert.equal(rows[i],'Stream phase '+i+' '+a+' '+b);
        return [name,a-(i?raw.readInt32LE(i*8-8):0),b-(i?raw.readInt32LE(i*8-4):0)];
    });
}
export function captureJobs(lines,proof,folder){
    const stage=stageOf(proof.label),key=stage?'Seek':'Stream';
    const dir=resolve(folder,stage?'../..':'..'),lab=resolve(dir,'../..');
    assert.match(basename(dir),new RegExp('^'+key+'Case-[a-f0-9]{32}$'));
    if(stage)assert.equal(basename(resolve(folder,'..')),'Step'+stage);
    verifyUpstream(join(lab,'Assets/JobsSource'),true);
    const sources=assets(stage);
    for(const [name,id] of Object.entries(sources)){
        if(name.startsWith('Runtime/'))assert.equal(hash(join(lab,'Assets/StreamCases',basename(name))),id);
        if(name.startsWith('Editor/'))assert.equal(hash(join(lab,'AgentScripts',basename(name))),id);
    }
    const code=readFileSync(join(folder,'Assets/Bridge.js'),'utf8');
    const trace=readFileSync(join(base,'Interop',key+'Trace.js'),'utf8').trim();
    assert(code.includes(trace),'The captured probe differs from the checked-in driver');
    const log=readFileSync(join(dir,'capture.log'),'utf8').split(/\r?\n/);
    const out={player:'StandaloneOSX',sources};
    const raw=readFileSync(join(dir,proof.label+'.values'));
    if(stage){
        assert(log.includes('Recorded Jobs101 Step '+stage+' over '+frames+' updates'));
        const dt=Math.fround(1/30);
        const header='const polySeek='+JSON.stringify({stage,first:dt,delta:dt})+';';
        assert(code.includes(header+'\n'+trace),'Unexpected frame clock or extra input');
        out.reference=extractPlayer(stage,raw).toString('base64');
    }else{
        assert(log.some(x=>x.trim()==='Stream measurements '+checks+' '+values+' True'));
        assert.equal(raw.length,4*values+4);
        assert.equal(raw.readInt32LE(0),checks);
        out.reference=raw.subarray(4).toString('base64');
        out.phases=phaseTable(lines,readFileSync(join(dir,'stream.phases')));
    }
    out.simulator=readTrace(lines,key,length(stage)).toString('base64');
    proof.comparison=out;
    verifyJobs(proof);
}
