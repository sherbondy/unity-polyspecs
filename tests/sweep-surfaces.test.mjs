import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifySweep} from '../tools/sweep-evidence.mjs';
import {verifySwing} from '../tools/swing-evidence.mjs';

function check(name,verify,limit,indices){
    const proof=JSON.parse(readFileSync('Validation/simulator/'+name+'.json'));
    assert(verify(proof)<=limit);
    const q=proof.comparison;
    for(const i of indices){
        const b=Buffer.from(q.simulator,'base64');
        b.writeFloatLE(b.readFloatLE(4*i)+limit*4,4*i);
        assert.throws(()=>verify({...proof,comparison:{...q,simulator:b.toString('base64')}}),name+' '+i);
    }
}
test('signed sweeps match Unity through terrain holes, both mesh signs, hulls and primitives',()=>{
    check('sweep',verifySweep,.00001,[0,1,4,7,8,9,11,12,14,191,584,1712,3266,3955,4031]);
});
test('signed character and configurable joint angular stops preserve pose and velocity',()=>{
    check('swing',verifySwing,.00002,[0,2,4,26,176,341,429,948,1506,2303]);
});
