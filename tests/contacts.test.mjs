import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyContacts} from '../tools/contacts-evidence.mjs';

test('signed native contact trajectories match Unity across 45 body, constraint and surface combinations',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/contacts.json'));
    assert(verifyContacts(proof)<.0005);
    // Two components within the individual limit can exceed the distance limit together.
    for(const base of [0,3]){
        const q=proof.comparison;
        const b=Buffer.from(q.reference,'base64'),delta=base?.0004:.00004;
        for(let i=base;i<base+2;i++)b.writeFloatLE(b.readFloatLE(4*i)+delta,4*i);
        const changed={...proof,comparison:{...q,simulator:b.toString('base64')}};
        assert.throws(()=>verifyContacts(changed));
    }
});
