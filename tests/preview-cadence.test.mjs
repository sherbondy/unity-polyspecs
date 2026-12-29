import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {captureCadence,compareCadence,repeatSample,repeatTarget,verifyRepeatLimit,withRepeatClock} from '../tools/preview-cadence.mjs';
import {pace} from '../tools/paired-values.mjs';

const read=()=>JSON.parse(readFileSync('Validation/preview-cadence.json','utf8'));

test('Preview limits compare two recordings of each signed game, including slow intervals',()=>{
    const p=read(),rows=compareCadence(p);
    assert.equal(rows.length,19);
    assert.deepEqual(rows.slice(5,7).map(r=>r.label),['warriors','carousel']);
    assert.deepEqual(rows.slice(-12).map(r=>r.label),[
        'station01','station02','station03','station04','station08','station09',
        'matchmoves','matchglass','matchtouch','tandem','touchpad','turnstile'
    ]);
    for(const {label,baseline,repeat} of rows){
        const dt=p.samples[label].microseconds;
        const expected=label.startsWith('match')?[60,30]:[30,60];
        assert.deepEqual([baseline.limit,repeat.limit],expected);
        assert.deepEqual([p.samples[label].baselineLimit,p.samples[label].repeatLimit],expected);
        assert.equal(baseline.intervals,dt.length);
        assert.equal(repeat.intervals,dt.length);
        assert.equal(repeat.fps,dt.length*1e6/dt.reduce((s,t)=>s+t,0));
        assert.equal(repeat.worst,Math.max(...dt)/1000);
        assert.equal(repeat.met,repeat.fps>=30&&repeat.p95<=1000/30);
    }
    for(const change of [
        p=>delete p.samples.tilepalette,
        p=>p.repeatLimit=30,
        p=>p.samples.matchglass.repeatLimit=60,
        p=>p.samples.matchmoves.baselineLimit=30,
        p=>p.samples.warriors.repeatLimit=30,
        p=>p.samples.patterns.packageSha256=p.samples.cascade.packageSha256,
        p=>p.samples.bricktiles.original=p.samples.digtiles.original,
        p=>p.samples.patterns.microseconds.splice(0,1),
        p=>p.samples.digtiles.microseconds.sort((a,b)=>a-b),
        p=>p.samples.warriors.simulator=p.samples.warriors.original,
        p=>p.samples.warriors.microseconds.reverse(),
        p=>p.samples.carousel.microseconds.shift(),
        p=>p.samples.station02=p.samples.station03,
        p=>p.samples.station08.microseconds.shift(),
        p=>p.samples.matchglass.microseconds.reverse(),
        p=>delete p.samples.matchtouch,
        p=>p.samples.touchpad.microseconds.shift(),
        p=>p.samples.tandem.repeated=p.samples.turnstile.repeated
    ]){
        const q=read();
        change(q);
        assert.throws(()=>compareCadence(q));
    }
});

test('The repeat rejects a change to the input record even if the outcome still passes',()=>{
    const p=read();
    for(const label of ['warriors','carousel','station01','matchmoves','cascade','touchpad']){
        const original=JSON.parse(readFileSync('Validation/simulator/'+label+'.json','utf8'));
        assert.equal(p.samples[label].microseconds.length,
            (original[label]?.timing.intervals??original.comparison.microseconds).length);
        const dir=mkdtempSync(join(tmpdir(),'polyspecs-repeat-'));
        try{
            for(const name of Object.keys(p.samples)){
                const base=JSON.parse(readFileSync('Validation/simulator/'+name+'.json','utf8'));
                const data=withRepeatClock(base,p.samples[name]);
                if(name===label)data.duplicateInput=true;
                writeFileSync(join(dir,name+'.json'),JSON.stringify(data));
            }
            assert.throws(()=>captureCadence(dir),new RegExp('Different gameplay or build for '+label));
        }finally{
            rmSync(dir,{recursive:true,force:true});
        }
    }
});

test('The repeat checks both preview settings against the opposite capture limit',()=>{
    const root=mkdtempSync(join(tmpdir(),'polyspecs-limits-'));
    const panel='Snap_Plugin_Gui_PreviewPanel_Preview_1.data.yaml';
    const write=(dir,rate)=>{
        const path=join(root,dir,'Preview');
        mkdirSync(path,{recursive:true});
        writeFileSync(join(path,panel),'  targetFrameRate: '+rate+'\r\n');
    };
    try{
        const a='Workspaces',b='PluginsUserPreferences/PreviewSimulator';
        write(a,30);write(b,30);
        assert.equal(verifyRepeatLimit(root,'matchmoves'),30);
        assert.throws(()=>verifyRepeatLimit(root,'station02'),/60 fps/);
        write(a,60);
        assert.throws(()=>verifyRepeatLimit(root,'matchglass'),/30 fps/);
        assert.throws(()=>verifyRepeatLimit(root,'touchpad'),/60 fps/);
        write(b,60);
        assert.equal(verifyRepeatLimit(root,'touchpad'),60);
        assert.throws(()=>verifyRepeatLimit(root,'missing'),/timed comparison/);
    }finally{
        rmSync(root,{recursive:true,force:true});
    }
});

test('A paired input repeat can change the wall clock only',()=>{
    const label='touchpad';
    const baseline=JSON.parse(readFileSync('Validation/simulator/touchpad.json','utf8'));
    assert.throws(()=>repeatSample(label,baseline),/No new timing window/);
    assert.throws(()=>repeatTarget('../touchpad'),/timed comparison/);
    const again=structuredClone(baseline),run=again[label];
    const intervals=run.timing.intervals.map(value=>value+1);
    const n=intervals.length;
    run.timing={intervals,summary:pace(intervals,[n,n])};
    assert.deepEqual(repeatSample(label,again).microseconds,intervals);
    run.timing.summary.fps++;
    assert.throws(()=>repeatSample(label,again));
    run.timing.summary.fps--;
    run.lensSha256='0'.repeat(64);
    assert.throws(()=>repeatSample(label,again));
});
