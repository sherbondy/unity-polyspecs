import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {captureCadence,compareCadence} from '../tools/preview-cadence.mjs';

const read=()=>JSON.parse(readFileSync('Validation/preview-cadence.json','utf8'));

test('Preview limits compare two recordings of each signed game, including slow intervals',()=>{
    const p=read(),rows=compareCadence(p);
    assert.equal(rows.length,14);
    assert.deepEqual(rows.slice(-9).map(r=>r.label),[
        'station01','station02','station03','station04','station08','station09',
        'matchmoves','matchglass','matchtouch'
    ]);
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
        p=>p.samples.digtiles.microseconds.sort((a,b)=>a-b),
        p=>p.samples.station02=p.samples.station03,
        p=>p.samples.station08.microseconds.shift(),
        p=>p.samples.matchglass.microseconds.reverse(),
        p=>delete p.samples.matchtouch
    ]){
        const q=read();
        change(q);
        assert.throws(()=>compareCadence(q));
    }
});

test('The repeat rejects a change to the input record even if the outcome still passes',()=>{
    const p=read();
    for(const label of ['station01','matchmoves','cascade']){
        const original=JSON.parse(readFileSync('Validation/simulator/'+label+'.json','utf8'));
        const repeated={...original,comparison:{...original.comparison,microseconds:p.samples[label].microseconds}};
        assert.equal(repeated.comparison.microseconds.length,original.comparison.microseconds.length);
        const dir=mkdtempSync(join(tmpdir(),'polyspecs-repeat-'));
        try{
            for(const name of Object.keys(p.samples)){
                const data=JSON.parse(readFileSync('Validation/simulator/'+name+'.json','utf8'));
                data.comparison.microseconds=p.samples[name].microseconds;
                if(name===label)data.comparison.duplicateInput=true;
                writeFileSync(join(dir,name+'.json'),JSON.stringify(data));
            }
            assert.throws(()=>captureCadence(dir),new RegExp('Different gameplay or build for '+label));
        }finally{
            rmSync(dir,{recursive:true,force:true});
        }
    }
});
