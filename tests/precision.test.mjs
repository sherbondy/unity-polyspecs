import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {play} from '../tools/runtime.mjs';

test('C# single-precision loop exits agree with Unity in seven storage paths',()=>{
    const ref=JSON.parse(readFileSync(new URL('../Validation/Fixtures/precision/reference.json',import.meta.url)));
    const app=play('../Validation/Fixtures/precision');
    app.tick(2);
    const actual=app.script('PrecisionProbe');
    assert.equal(actual.flags,31);
    assert.equal(actual.flags,ref.flags);
    assert.equal(actual.steps.length,560);
    assert.equal(actual.steps[4*7],4);
    assert.deepEqual(Array.from(actual.steps),ref.steps);
    assert.deepEqual(Array.from(actual.samples),ref.samples.map(Math.fround));
    assert.deepEqual(app.logs,[]);
});
