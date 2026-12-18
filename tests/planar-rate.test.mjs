import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {summarizePlanar} from '../tools/planar-stats.mjs';
import {editorOf} from '../tools/unity-version.mjs';

const artifact=()=>JSON.parse(readFileSync('Validation/Fixtures/physics-rate.json','utf8'));
test('Paired physics probe accounts for startup, all 17 fixed steps and every timed update',()=>{
    const data=artifact(),pins=JSON.parse(readFileSync('Validation/projects.lock.json','utf8'));
    assert.equal(data.pin,pins['Unity-Technologies/PhysicsExamples2D']);
    assert.equal(data.unity,editorOf());
    assert.equal(data.scene,'Stress_SpawnPyramid');
    for(const id of [data.script,data.driver])assert.match(id,/^[a-f0-9]{64}$/);
    assert.deepEqual(summarizePlanar(data.pairs),data.summary);
    const rows=artifact().pairs;
    for(const p of rows){
        p.native.times=[100,...Array(9).fill(10)];
        p.script.times=[100,...Array(9).fill(100)];
    }
    const x=summarizePlanar(rows);
    assert.equal(x.afterFirstSpeedup,10);
    assert.equal(x.totalSpeedup,1000/190);
    assert.equal(x.native.maximumMs,100);
    assert.equal(x.native.p95AfterFirstMs,10);
});
test('Paired physics evidence rejects a skipped solve, changed state or missing slow frame',()=>{
    for(const edit of [
        p=>p.pop(),
        p=>p[0].script.times.shift(),
        p=>p[2].script.times[8]=NaN,
        p=>p[2].native.steps[1]--,
        p=>p[3].native.digest='0'.repeat(64),
        p=>p.forEach(row=>{for(const side of Object.values(row))side.steps[2]--})
    ]){
        const rows=artifact().pairs;edit(rows);
        assert.throws(()=>summarizePlanar(rows));
    }
});
