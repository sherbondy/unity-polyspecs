import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {verifyHoist} from '../tools/hoist-measures.mjs';

const read=()=>JSON.parse(readFileSync('Validation/simulator/hoist.json','utf8'));
const sha=data=>createHash('sha256').update(data).digest('hex');

test('Hoist compares the complete fixed and floating rigs, including every joint list and Jacobian',()=>{
    const stages=verifyHoist(read());
    assert.equal(stages.length,37);
    assert.equal(stages.reduce((n,t)=>n+t.count,0),3108);
    assert(stages.every(t=>t.missed===0&&Number.isFinite(t.peak)));
});

test('An altered load, truncated force vector or moved phase boundary invalidates the comparison',()=>{
    for(const transform of [
        data=>{data.writeFloatLE(12.375,data.length-4);return data},
        data=>data.subarray(0,-4),
        data=>{data.writeUInt32LE(data.readUInt32LE(8)-1,8);return data},
        data=>{data.writeFloatLE(NaN,data.length-4);return data}
    ]){
        const proof=read(),row=proof.hoist;
        const changed=transform(Buffer.from(row.lens,'base64'));
        row.lens=changed.toString('base64');
        row.lensSha256=sha(changed);
        assert.throws(()=>verifyHoist(proof));
    }
});
