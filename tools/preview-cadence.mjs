// A second run of the SAME signed Lens. Only its wall clock intervals
// may differ. Keep one copy of the gameplay transcript in the release.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {timing,verifyExample} from './example-measures.mjs';
import {verifyMatch} from './match-measures.mjs';
import {verifyStation} from './station-measures.mjs';
import {comparisons} from './probe-comparisons.mjs';
import {pace} from './paired-values.mjs';
import {verifyWarriors,warriorSummary} from './warrior-measures.mjs';
import {verifyCarousel,carouselSummary} from './carousel-measures.mjs';

const boards=['bricktiles','tilepalette','digtiles','cascade','patterns'];
const stations=['station01','station02','station03','station04','station08','station09'];
const matches=['matchmoves','matchglass','matchtouch'];
const paired=new Map(comparisons.timed.map(([id,,check])=>[id,check]));
const names=[...boards,'warriors','carousel',...stations,...matches,...paired.keys()];
assert.equal(names.length,new Set(names).size);
function verify(label,proof){
    assert.equal(proof.label,label);
    if(paired.has(label)){
        paired.get(label)(proof);
        const {intervals}=proof[label].timing;
        return timing(intervals,intervals.length);
    }
    if(label==='warriors'||label==='carousel'){
        if(label==='warriors')verifyWarriors(proof);
        else verifyCarousel(proof);
        return timing(proof.comparison.microseconds,label==='warriors'?144:192);
    }
    if(stations.includes(label)){
        const {frames}=verifyStation(proof);
        return timing(proof.comparison.microseconds,frames);
    }
    if(matches.includes(label))return verifyMatch(proof).timing;
    assert(boards.includes(label));
    return verifyExample(proof).timing;
}
const read=file=>JSON.parse(readFileSync(file,'utf8'));
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const base=label=>read('Validation/simulator/'+label+'.json');
// Recompute every derived measurement. The Warriors raw trace includes
// timestamps, so its digest changes. At capture, compareWarriors also
// verifies the complete byte stream with the original clock restored.
export function withRepeatClock(proof,{microseconds,simulator}){
    const key=proof.label;
    if(key==='warriors'||key==='carousel'){
        const comparison={...proof.comparison,microseconds};
        if(key==='warriors'){
            assert.match(simulator,/^[a-f0-9]{64}$/);
            assert.notEqual(simulator,comparison.simulator);
            comparison.simulator=simulator;
            comparison.result=warriorSummary(comparison.rows,microseconds);
        }else comparison.result=carouselSummary(comparison);
        return {...proof,comparison};
    }
    if(!paired.has(key))return {...proof,comparison:{...proof.comparison,microseconds}};
    const n=proof[key].timing.intervals.length;
    const timing={intervals:microseconds,summary:pace(microseconds,[n,n])};
    return {...proof,[key]:{...proof[key],timing}};
}
const summary=m=>({...m,met:m.fps>=30&&m.late*20<=m.intervals});


// The three Gem Hunter gameplay recordings are taken at 60 fps. All
// other primary recordings use 30. A repeat always uses the other limit.
function limits(label){
    assert(names.includes(label),'Select a timed comparison');
    return matches.includes(label)?[60,30]:[30,60];
}

export function verifyRepeatLimit(folder,label){
    const [,expected]=limits(label);
    const root=realpathSync(folder);
    for(const dir of ['Workspaces','PluginsUserPreferences/PreviewSimulator']){
        const base=join(root,dir);
        assert.equal(realpathSync(base),base);
        const files=readdirSync(base,{recursive:true,withFileTypes:true}).filter(f=>
            f.isFile()&&/^Snap_Plugin_Gui_PreviewPanel_.*\.data\.yaml$/.test(f.name));
        assert.equal(files.length,1,'Expected one preview in '+dir);
        const file=join(files[0].parentPath,files[0].name);
        assert.equal(realpathSync(file),file);
        const settings=[...readFileSync(file,'utf8').matchAll(/^  targetFrameRate: (\d+)\r?$/gm)];
        assert.deepEqual(settings.map(m=>Number(m[1])),[expected],
            'Set the preview limit to '+expected+' fps for the '+label+' repeat in '+dir);
    }
    return expected;
}

export function repeatSample(label,again){
    assert(names.includes(label),'Select a timed comparison');
    const original=base(label);
    verify(label,original);
    verify(label,again);
    const microseconds=paired.has(label)?again[label].timing.intervals:again.comparison.microseconds;
    const sample={microseconds};
    if(label==='warriors')sample.simulator=again.comparison.simulator;
    assert.notDeepEqual(microseconds,paired.has(label)?original[label].timing.intervals:original.comparison.microseconds,
        'No new timing window for '+label);
    const expected=withRepeatClock(original,sample);
    assert.deepEqual(again,expected,'Different gameplay or build for '+label);
    assert.notEqual(hash(original),hash(expected),'No new timing window for '+label);
    const [baselineLimit,repeatLimit]=limits(label);
    return {baselineLimit,repeatLimit,packageSha256:original.packageSha256,original:hash(original),repeated:hash(expected),...sample};
}

// Keep a repeat outside Validation until every scene has passed the same
// checks. Never replace the baseline or silently reuse a previous repeat.
export function repeatTarget(label){
    assert(names.includes(label),'Select a timed comparison');
    const dir=resolve('.work','cadence');
    for(const folder of [resolve('.work'),dir]){
        if(!existsSync(folder))mkdirSync(folder);
        assert.equal(realpathSync(folder),folder);
    }
    const file=join(dir,label+'.json');
    assert(!existsSync(file),'Move the previous repeat before capturing '+label);
    return file;
}

export function saveRepeat(label,again){
    repeatSample(label,again);
    const file=repeatTarget(label);
    writeFileSync(file,JSON.stringify(again,null,2)+'\n',{flag:'wx'});
}

export function captureCadence(directory){
    const samples={};
    for(const label of names){
        samples[label]=repeatSample(label,read(join(directory,label+'.json')));
    }
    const proof={samples};
    compareCadence(proof);
    return proof;
}

export function compareCadence(proof){
    assert.deepEqual(Object.keys(proof),['samples']);
    assert.deepEqual(Object.keys(proof.samples).sort(),[...names].sort());
    return names.map(label=>{
        const original=base(label),row=proof.samples[label];
        assert.deepEqual([row.baselineLimit,row.repeatLimit],limits(label));
        assert.equal(row.packageSha256,original.packageSha256);
        assert.equal(row.original,hash(original));
        const again=withRepeatClock(original,row);
        assert.notDeepEqual(row.microseconds,paired.has(label)?original[label].timing.intervals:original.comparison.microseconds,
            'No new timing window for '+label);
        assert.equal(row.repeated,hash(again));
        assert.notEqual(row.repeated,row.original);
        const baseline=verify(label,original),repeat=verify(label,again);
        assert.equal(repeat.intervals,baseline.intervals);
        return {label,baseline:{limit:row.baselineLimit,...summary(baseline)},repeat:{limit:row.repeatLimit,...summary(repeat)}};
    });
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const directory=process.argv[2];
    if(directory)console.log(JSON.stringify(captureCadence(directory)));
    else console.log(JSON.stringify(compareCadence(read('Validation/preview-cadence.json')),null,2));
}
