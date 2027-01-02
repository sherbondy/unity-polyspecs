import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {previewClock,recordings} from '../docs/preview-clock.mjs';

const read=name=>JSON.parse(readFileSync('Validation/'+name+'.json','utf8'));

test('The guide keeps every frame and puts repeat runs under the actual preview limit',()=>{
    const proof=read('preview-cadence');
    const data=recordings(proof);
    const runs=Object.keys(data);
    assert.deepEqual(runs.sort(),Object.keys(proof.samples).sort());
    assert.equal(runs.length,19);
    for(const id of runs){
        const {baselineLimit,repeatLimit,microseconds}=proof.samples[id];
        const control=read('simulator/'+id);
        assert.deepEqual(data[id][baselineLimit].times,control[id]?.timing.intervals??control.comparison.microseconds);
        assert.deepEqual(data[id][repeatLimit].times,microseconds);
        for(const cap of [30,60]){
            const {times,met,fps,p95,late}=data[id][cap];
            assert.equal(times.length,microseconds.length);
            const sorted=times.slice().sort((a,b)=>a-b);
            assert.equal(p95,sorted[Math.ceil(times.length*.95)-1]/1000);
            assert.equal(fps,times.length*1e6/times.reduce((a,b)=>a+b,0));
            assert.equal(late,times.filter(v=>v>1e6/30).length);
            assert.equal(met,fps>=30&&late<=Math.floor(times.length/20));
        }
    }
    const html=previewClock(data);
    assert.equal(html.match(/<option /g).length,runs.length);
    assert(!html.includes('packageSha256')&&!html.includes('reference'));
});

test('The guide rejects a timing series attached to the wrong game',()=>{
    const proof=read('preview-cadence');
    const {station01,station09}=proof.samples;
    station01.microseconds=station09.microseconds;
    assert.throws(()=>recordings(proof));
});
