import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyPointerOwners} from '../tools/pointer-owners.mjs';

test('five contacts preserve event order, pointer ownership and the exact callback state of Unity 6.7',()=>{
    const report=JSON.parse(readFileSync('Validation/simulator/pointerowners.json'));
    assert.match(report.unity,/^6000\.7\./);
    assert.equal(verifyPointerOwners(report),0);
    // Reject changes even if a fixture produces matching, incorrect results
    // in both environments. The last sample checks the single-trace guard.
    for(const [event,field,value,both] of [[7,2,2,true],[24,1,1,true],[25,6,1,true],[18,7,2,true],[8,16,1,true],[40,15,0,false]]){
        const altered=structuredClone(report);
        for(const key of both?['reference','simulator']:['simulator']){
            const data=Buffer.from(altered.comparison[key],'base64');
            const offset=4*(event*17+field);
            assert.notEqual(data.readFloatLE(offset),value);
            data.writeFloatLE(value,offset);
            altered.comparison[key]=data.toString('base64');
        }
        assert.throws(()=>verifyPointerOwners(altered));
    }
});
