// Compare the first five frames at 6 Hz with Unity's Animator.Update run.
// Keep the four values for each actor so mismatches remain inspectable.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const signature=bytes=>createHash('sha256').update(bytes).digest('hex');
export function loopReadings(source){
    const frames=JSON.parse(source).filter(f=>Math.abs(f.dt-1/6)<1e-7);
    assert.equal(frames.length,30);
    const results=[];
    for(let i=0;i<5;i++)for(let j=0;j<6;j++){
        const matches=frames.filter(f=>f.i===i&&f.actor==='Actor '+j);
        assert.equal(matches.length,1);
        const {begins,ends,busy,idle}=matches[0];
        assert(Number.isInteger(begins)&&Number.isInteger(ends)&&typeof busy==='boolean'&&typeof idle==='boolean');
        results.push(begins,ends,+busy,+idle);
    }
    return results;
}
export function compareLoop(proof,readings){
    const read=file=>readFileSync(new URL('../Validation/'+file,import.meta.url));
    const reference=read('Fixtures/loop/reference.json');
    const observer=read('Interop/LoopTrace.js');
    assert.equal(proof.label,'loop');
    assert.equal(proof.packageId,'dev.polyspecs.tests.loop');
    assert(proof.signatureVerified&&proof.errors===0&&proof.nativeBytes>0);
    assert.deepEqual(readings,loopReadings(reference));
    return {hz:6,actors:6,frames:5,readings,referenceSha256:signature(reference),observerSha256:signature(observer)};
}
export function captureLoop(proof,lines,parent){
    const matches=lines.filter(line=>line.startsWith('Loop |'));
    assert.equal(matches.length,1);
    const match=/^Loop \| (\d{120}) sampled$/.exec(matches[0]);
    assert(match,'Incomplete animation event readback');
    const sample=compareLoop(proof,[...match[1]].map(Number));
    const read=file=>readFileSync(parent+'/'+file);
    assert.equal(signature(read('reference.json')),sample.referenceSha256);
    const observer=readFileSync(new URL('../Validation/Interop/LoopTrace.js',import.meta.url),'utf8');
    const source=read('Project/Assets/Bridge.js').toString();
    assert(source.includes(observer)&&source.indexOf(observer)===source.lastIndexOf(observer));
    proof.comparison=sample;
    proof.checkpoints.push('Loop | 6 actors, 120 values compared with Unity PASS');
}
