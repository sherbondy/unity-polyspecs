// Compare Unity's public low-level Physics2D API in a separate macOS
// player and a signed Lens. Drawing properties come from the Editor.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {requireComparison} from './simulator-receipt.mjs';
import {readTrace} from './trace-blocks.mjs';

const files=["Runtime/CoreTrial.cs","Runtime/CoreCapture.cs","Editor/CoreExport.cs","Editor/CoreDrawing.cs","Interop/CoreTrace.js","Editor/CoreDrawingSettings.cs"];
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const sources=()=>Object.fromEntries(files.map(f=>[f,digest(readFileSync('Validation/'+f))]));
const marker='Core | 247 checks, 3485 measurements PASS';
const size=3485,hingeStart=1181,hingeSamples=18,hingeStride=11,torqueIndex=8;

export function coreReference(folder,unity){
    const data=readFileSync(join(folder,'core.values'));
    assert.equal(data.length,4+size*4);
    assert.equal(data.readInt32LE(0),247);
    for(let i=4;i<data.length;i+=4)assert(Number.isFinite(data.readFloatLE(i)));
    assert.equal(readFileSync(join(folder,'pivot.index'),'utf8').trim(),String(hingeStart));
    const drawing=JSON.parse(readFileSync(join(folder,'editor-draw.json'),'utf8'));
    assert.deepEqual(drawing,[1.5,.2,7,false]);
    return {unity,sources:sources(),player:'StandaloneOSX',checks:247,values:size,
        hingeStart,encoding:'float32le',drawing,samples:data.subarray(4).toString('base64')};
}

function unpack(value){
    const b=Buffer.from(value,'base64');
    assert.equal(b.length,size*4);
    assert.equal(b.toString('base64'),value);
    return b;
}
export function compareCore(expected,actual){
    const a=unpack(expected),b=unpack(actual);
    let exact=0,strict=0,worst=0,worstIndex=-1,torquePeak=0,torqueRelative=0;
    for(let i=0;i<size;i++){
        const x=a.readFloatLE(i*4),y=b.readFloatLE(i*4);
        assert(Number.isFinite(x)&&Number.isFinite(y),'Non-finite Core value '+i);
        const e=Math.abs(x-y),j=i-hingeStart;
        const torque=j>=0&&j<hingeSamples*hingeStride&&j%hingeStride===torqueIndex;
        if(e===0)exact++;
        if(e<=1e-5)strict++;
        if(e>worst){worst=e;worstIndex=i}
        // Motor torque is an impulse divided by the step duration.
        // Report the raw 1e-5 count and the additional relative bound.
        if(torque){
            torquePeak=Math.max(torquePeak,e);
            if(x!==0)torqueRelative=Math.max(torqueRelative,e/Math.abs(x));
        }
        assert(e<=1e-5+(torque?2e-5*Math.abs(x):0),'Core '+i+' expected '+x+' measured '+y);
    }
    return {count:size,exact,strict,worst,worstIndex,torquePeak,torqueRelative};
}

export function coreSummary(lines,script){
    function value(key){
        const matches=lines.filter(l=>l.startsWith(key));
        assert.equal(matches.length,1,'Missing or duplicate '+key);
        return JSON.parse(matches[0].slice(key.length));
    }
    assert.equal(lines.filter(l=>l===marker).length,1);
    assert(script.includes(readFileSync('Validation/Interop/CoreTrace.js','utf8').trim()));
    return {sources:sources(),hingeStart:value('Core pivots '),drawing:value('Core drawing '),
        samples:readTrace(lines,'Core',size*4).toString('base64')};
}
export function verifyCore(proof){
    requireComparison(proof,'core2d','core');
    const x=proof.comparison;
    assert(proof.nativeBytes>0&&proof.usage?.entered>0);
    assert.equal(proof.checkpoints.filter(l=>l===marker).length,1);
    const ref=JSON.parse(readFileSync('Validation/physics-core.json','utf8'));
    assert.deepEqual(x.sources,sources());
    assert.deepEqual(ref.sources,sources());
    assert.equal(ref.unity,proof.unity);
    assert.equal(ref.encoding,'float32le');
    assert.equal(ref.player,'StandaloneOSX');
    assert.equal(ref.values,size);
    assert.equal(ref.checks,247);
    assert.equal(ref.hingeStart,hingeStart);
    assert.equal(x.hingeStart,hingeStart);
    assert.deepEqual(ref.drawing,[1.5,.2,7,false]);
    assert(Array.isArray(x.drawing)&&x.drawing.length===4);
    assert.equal(typeof x.drawing[1],'number');
    assert(Math.abs(x.drawing[1]-ref.drawing[1])<=1e-6);
    assert.deepEqual(x.drawing.map((v,i)=>i===1?ref.drawing[1]:v),ref.drawing);
    return compareCore(ref.samples,x.samples);
}
