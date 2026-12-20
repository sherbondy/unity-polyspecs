import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyAccessor} from '../tools/accessor-measures.mjs';

const receipt=()=>JSON.parse(readFileSync('Validation/simulator/accessor.json'));

test('Control, asset, managed-code and rendering phases match the Unity player',()=>{
    assert.deepEqual(verifyAccessor(receipt()),{phases:79,checks:1245,values:4188});
});
test('A different measurement, omitted phase, renamed control or altered source invalidates the comparison',()=>{
    for(const f of [
        q=>{const bytes=Buffer.from(q.simulator,'base64');bytes.writeFloatLE(11341,447*4);q.simulator=bytes.toString('base64')},
        q=>{q.phases.pop()},
        q=>{q.phases[0][0]='Replacement'},
        q=>{delete q.sources['Panels/Dial.cs']},
        q=>{q.reference=q.reference.slice(0,-4)},
        q=>{q.player='Editor'}
    ]){
        const x=receipt();
        f(x.comparison);
        assert.throws(()=>verifyAccessor(x));
    }
});
