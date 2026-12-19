// A native HingeJoint can constrain the right axis with the wrong pair
// of tangents. Compare full poses after short impulses and a long swing.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {requireComparison} from './simulator-receipt.mjs';

const count=63,stride=7*4,width=count*stride,chunk=384;
const steps=[1,2,3,4,10,20,30,40,50,60,70,80,90,100];
const marker='Hinge frames | 63 bodies, 100 fixed steps PASS';
const files=['Runtime/HingeFramesTrial.cs','Editor/HingeFrames.cs','Interop/HingeFramesTrace.js'];
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const load=p=>readFileSync(join('Validation',p));
const sources=()=>Object.fromEntries(files.map(p=>[p,hash(load(p))]));

export function readHingeFrames(lines){
    const rows=lines.filter(x=>x.startsWith('Hinge frames'));
    assert.equal(rows.length,steps.length*Math.ceil(width/chunk)+1,'Expected every rotor chunk and one final marker');
    assert.equal(rows.pop(),marker);
    const out=[];
    let index=0;
    for(const step of steps){
        for(let i=0;i<width;i+=chunk){
            const line=rows[index++];
            const prefix='Hinge frames '+step+' '+i+' ';
            assert(line.startsWith(prefix),'Unexpected chunk at '+step+' / '+i);
            const encoded=line.slice(prefix.length);
            const data=Buffer.from(encoded,'base64');
            assert.equal(data.length,Math.min(chunk,width-i),'Truncated rotor chunk');
            assert.equal(data.toString('base64'),encoded,'Noncanonical rotor chunk');
            out.push(data);
        }
    }
    return Buffer.concat(out);
}

function rotation(p){
    const q=p.slice(3,7);
    const length=Math.hypot(...q);
    assert(Math.abs(length-1)<.0001,'Invalid rotor rotation');
    return q.map(x=>x/length);
}
export function compareHingeFrames(reference,data){
    const ref=JSON.parse(reference);
    assert(Math.abs(ref.dt-.02)<1e-7);
    assert.equal(ref.axes.length,21);
    assert.equal(new Set(ref.axes.map(x=>JSON.stringify(x))).size,21);
    for(const axis of ref.axes)assert(axis.length===3&&axis.every(Number.isFinite)&&Math.hypot(...axis)>.99);
    assert.deepEqual(ref.rows.map(r=>r.step),[0,...steps]);
    assert.equal(data.length,width*steps.length);
    let maxPositionMm=0,maxRotationDegrees=0,offset=0;
    for(const row of ref.rows){
        assert.equal(row.poses.length,count);
        for(const pose of row.poses){
            assert(pose.length===13&&pose.every(Number.isFinite));
            const target=pose.map(Math.fround);
            const q=rotation(target);
            if(!row.step)continue;
            const actual=Array.from({length:7},(_,i)=>data.readFloatLE(offset+4*i));
            offset+=stride;
            assert(actual.every(Number.isFinite),'Nonfinite rotor sample');
            const r=rotation(actual);
            const mm=1000*Math.hypot(...actual.slice(0,3).map((x,i)=>x-target[i]));
            // q and -q describe the same pose. Chord length stays accurate
            // even when a small angle would round the dot product to one.
            const chord=Math.min(...[-1,1].map(sign=>Math.hypot(...r.map((v,i)=>v+sign*q[i]))));
            const degrees=4*Math.asin(chord/2)*180/Math.PI;
            maxPositionMm=Math.max(maxPositionMm,mm);
            maxRotationDegrees=Math.max(maxRotationDegrees,degrees);
        }
    }
    assert(maxPositionMm<=.1&&maxRotationDegrees<=.1,'Rotor differences '+maxPositionMm+' mm, '+maxRotationDegrees+' degrees');
    return {unity:ref.unity,axes:ref.axes.length,bodies:count,steps,poses:offset/stride,
        maxPositionMm:+maxPositionMm.toFixed(6),maxRotationDegrees:+maxRotationDegrees.toFixed(6),
        referenceSha256:hash(reference),format:'Float32LE xyz xyzw, then next body, then next step',
        samplesSha256:hash(data),samples:data.toString('base64'),sources:sources()};
}

export function verifyHingeFrames(proof,reference=load('hinge-frames.json')){
    requireComparison(proof,'hingeframes','hingeframes');
    assert(proof.nativeBytes>0&&proof.checkpoints.some(l=>l.includes('NDK | PhysX')));
    assert.equal(proof.checkpoints.filter(x=>x===marker).length,1);
    const out=compareHingeFrames(reference,Buffer.from(proof.comparison.samples,'base64'));
    assert.equal(out.unity,proof.unity);
    assert.deepEqual(proof.comparison,out);
}

export function captureHingeFrames(lines,proof,parent,report){
    assert(report.physX);
    const runner=readFileSync(join(parent,'Project/Assets/Bridge.js'),'utf8');
    assert(runner.includes(load(files[2]).toString().trim()),'Unexpected rotor trace');
    const ref=readFileSync(join(parent,'reference.json'));
    proof.comparison=compareHingeFrames(ref,readHingeFrames(lines));
    verifyHingeFrames(proof,ref);
}
