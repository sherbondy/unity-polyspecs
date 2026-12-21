import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compareCadence} from '../tools/preview-cadence.mjs';

const read=()=>JSON.parse(readFileSync('Validation/preview-cadence.json','utf8'));

test('Preview limits compare two recordings of each signed game, including slow intervals',()=>{
    const p=read(),rows=compareCadence(p);
    assert.equal(rows.length,5);
    for(const {label,baseline,repeat} of rows){
        const dt=p.samples[label].microseconds;
        assert.equal(baseline.intervals,dt.length);
        assert.equal(repeat.intervals,dt.length);
        assert.equal(repeat.fps,dt.length*1e6/dt.reduce((s,t)=>s+t,0));
        assert.equal(repeat.worst,Math.max(...dt)/1000);
        assert.equal(repeat.met,repeat.fps>=30&&repeat.p95<=1000/30);
    }
    for(const change of [
        p=>delete p.samples.tilepalette,
        p=>p.repeatLimit=30,
        p=>p.samples.patterns.packageSha256=p.samples.cascade.packageSha256,
        p=>p.samples.bricktiles.original=p.samples.digtiles.original,
        p=>p.samples.patterns.microseconds.splice(0,1),
        p=>p.samples.digtiles.microseconds.sort((a,b)=>a-b)
    ]){
        const q=read();
        change(q);
        assert.throws(()=>compareCadence(q));
    }
});
