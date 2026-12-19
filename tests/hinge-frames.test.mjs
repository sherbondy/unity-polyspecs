import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {hasRuntimeFailure} from '../tools/preview-lines.mjs';
import {compareHingeFrames,readHingeFrames,verifyHingeFrames} from '../tools/hinge-frames.mjs';

const reference=readFileSync('Validation/hinge-frames.json');
const proof=JSON.parse(readFileSync('Validation/simulator/hingeframes.json','utf8'));
const {comparison:c}=proof;
const bytes=Buffer.from(c.samples,'base64');

test('63 rotors follow the Unity reference on all three rigs in Lens Studio',()=>{
    verifyHingeFrames(proof);
    assert.deepEqual([c.bodies,c.axes,c.poses],[63,21,882]);
    assert(c.maxPositionMm<=.1&&c.maxRotationDegrees<=.1);
    assert.throws(()=>verifyHingeFrames({...proof,comparison:{...c,poses:881}}));
    assert.throws(()=>verifyHingeFrames({...proof,unity:'6000.2.6f2'}));
});

test('hinge samples require one full ordered run and canonical offsets',()=>{
    const width=63*28,lines=['ready'];
    for(const [i,step] of c.steps.entries()){
        for(let pos=0;pos<width;pos+=384){
            const data=bytes.subarray(width*i+pos,width*i+Math.min(pos+384,width));
            lines.push('Hinge frames '+step+' '+pos+' '+data.toString('base64'));
        }
    }
    lines.push('Hinge frames | 63 bodies, 100 fixed steps PASS');
    assert.deepEqual(readHingeFrames(lines),bytes);
    for(const wrong of [lines.slice(0,-1),lines.slice(2),[...lines,lines.at(-1)],
        [lines[2],lines[1],...lines.slice(3)], [lines[1],lines[1],...lines.slice(3)],
        [lines[1].slice(0,-4),...lines.slice(2)], [lines[1]+'=',...lines.slice(2)]]){
        assert.throws(()=>readHingeFrames(wrong));
    }
    const accidental='Hinge frames 10 384 FAILAAAAAAA=';
    assert.equal(hasRuntimeFailure(accidental,'Hinge frames'),false);
    assert.equal(hasRuntimeFailure(accidental,'Pose data'),true);
    assert.equal(hasRuntimeFailure(accidental.replace('10','11'),'Hinge frames'),true);
    assert.equal(hasRuntimeFailure(accidental+'!','Hinge frames'),true);
    assert.equal(hasRuntimeFailure('Hinge frames | FAIL','Hinge frames'),true);
});

test('full pose comparison accepts both quaternion signs but rejects drift, corruption and collapsed rotations',()=>{
    const negated=Buffer.from(bytes);
    for(let at=12;at<28;at+=4)negated.writeFloatLE(-negated.readFloatLE(at),at);
    const flipped=compareHingeFrames(reference,negated);
    assert.equal(flipped.maxRotationDegrees,c.maxRotationDegrees);
    assert.notEqual(flipped.samplesSha256,c.samplesSha256);
    assert.throws(()=>compareHingeFrames(reference,bytes.subarray(1)));
    for(const bad of [NaN,Infinity,1.5]){
        const data=Buffer.from(bytes);
        data.writeFloatLE(bad,0);
        assert.throws(()=>compareHingeFrames(reference,data),/Nonfinite|Rotor differences/);
    }
    const last=Buffer.from(bytes).fill(0,bytes.length-16);
    assert.throws(()=>compareHingeFrames(reference,last),/Invalid rotor rotation/);
    last.writeFloatLE(1,last.length-12);
    assert.throws(()=>compareHingeFrames(reference,last),/Rotor differences/);
});
