import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyTimers} from '../tools/timers-evidence.mjs';
import {verifyPhases} from '../tools/phases-evidence.mjs';

for(const [id,verify,description] of [
    ['timers',verifyTimers,'repeat, catch-up, cancellation and invocation order'],
    ['phases',verifyPhases,'fixed, rendered and coroutine frame order']
]){
    test('signed Lens matches Unity '+description+' with the same initial clock',()=>{
        const read=()=>JSON.parse(readFileSync('Validation/simulator/'+id+'.json'));
        const proof=read(),{comparison:q}=proof;
        assert.equal(verify(proof),0);
        const changed=Buffer.from(q.simulator,'base64');
        changed.writeFloatLE(changed.readFloatLE(4)+1,4);
        q.simulator=changed.toString('base64');
        assert.throws(()=>verify(proof));
        const invalid=read();
        invalid.comparison.clock.reverse();
        invalid.comparison.clock[1]++;
        assert.throws(()=>verify(invalid));
    });
}
