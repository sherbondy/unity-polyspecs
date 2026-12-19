import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyLetterCase} from '../tools/letter-case.mjs';
import {verifyPoseChain} from '../tools/pose-chain.mjs';

const report=key=>JSON.parse(readFileSync('Validation/simulator/'+key+'.json'));

function change(proof,index,value,keys=['simulator']){
    const copy=structuredClone(proof);
    for(const k of keys){
        const bytes=Buffer.from(copy.comparison[k],'base64');
        bytes.writeFloatLE(value,4*index);
        copy.comparison[k]=bytes.toString('base64');
    }
    return copy;
}

test('the signed TextCore replay retains all four supplementary characters and reuses the first glyph',()=>{
    const proof=report('lettercase');
    assert.match(proof.unity,/^6000\.7\./);
    assert(verifyLetterCase(proof)<=.002);
    assert.throws(()=>verifyLetterCase(change(proof,48*2+20,0x25a1,['reference','simulator'])));
    assert.throws(()=>verifyLetterCase(change(proof,48+29,900)));
});

test('the signed hierarchy replay covers all ordered axis signs including double reflections',()=>{
    const proof=report('posechain');
    assert.match(proof.unity,/^6000\.7\./);
    assert(verifyPoseChain(proof)<=1e-5);
    assert.throws(()=>verifyPoseChain(change(proof,50*108+103,16,['reference','simulator'])));
    assert.throws(()=>verifyPoseChain(change(proof,29*108+57,2)));
});
