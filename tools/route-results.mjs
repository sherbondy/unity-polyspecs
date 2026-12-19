// Offline verification for the public manual and regression tests. Check
// the signed build receipts, source hashes and raw frame times together.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {editorOf} from './unity-version.mjs';
import {requireSimulation} from './simulator-receipt.mjs';
import {boardAction,boardIdle,boardWindows,rallyWindows,wellPass,wellWindows} from './route-intervals.mjs';
import {verifyTideBell,verifyImportedTide} from './tide-bell.mjs';
import {verifyRemapping,verifyInputValues} from './remapping.mjs';
import {verifyComposition,verifyKeyLayout} from './composition.mjs';
import {verifyBadge} from './badge.mjs';
import {surfaceResults} from './ar-placement.mjs';
import {frameSummary} from '../Playground/Packages/com.polyspecs.bridge/Tools~/frame-times.mjs';
import {verifiedRun,verifiedPhysics} from './route-evidence.mjs';

const read=file=>readFileSync(new URL('../Validation/'+file,import.meta.url));
const digest=file=>createHash('sha256').update(read(file)).digest('hex');
const json=file=>JSON.parse(read(file));
function receipt(label,app,files){
    const r=requireSimulation(json('simulator/'+label+'.json'),label,'dev.polyspecs.'+app);
    assert.equal(r.unity,editorOf());
    assert(r.nativeBytes>0);
    assert.deepEqual(r.comparison.sources,Object.fromEntries(files.map(f=>[f,digest(f)])));
    return r;
}

export function drivingResults(){
    const pair=['script','native'].map(backend=>{
        const p=receipt('rally-'+backend,'trial.rally'+backend,['Editor/RallyCadenceTrials.cs','Interop/RallyTrace.js']);
        assert.deepEqual(p.checkpoints.slice(-2),[
            'Dusk Rally ray overshoot, reverse, 3 stops, poke reset PASS','Rally timing complete PASS']);
        const c=p.comparison;
        assert.equal(c.backend,backend);
        assert.deepEqual(c.registration,{scripts:7,physics:15});
        assert(Number.isSafeInteger(c.steps[backend])&&c.steps[backend]>0);
        assert.equal(c.steps[backend==='script'?'native':'script'],0);
        const {startup,driving,overshoot,recovery,middle,finish,poke}=c.sections;
        const run=verifiedRun(c,rallyWindows);
        assert.equal(overshoot.elapsedNs+recovery.elapsedNs+middle.elapsedNs+finish.elapsedNs,driving.elapsedNs);
        assert.equal(run.elapsedNs,startup.elapsedNs+driving.elapsedNs+poke.elapsedNs);
        return p;
    });
    const [script,native]=pair;
    for(const k of ['unity','scripts','methods','objects','textures','meshCount','triangles','diagnostics'])
        assert.deepEqual(script[k],native[k]);
    for(const k of ['scriptSha256','packageSha256'])assert.notEqual(script[k],native[k]);
    assert(native.nativeBytes>script.nativeBytes);
    return pair;
}

export function wellResult(){
    const p=receipt('kit-well','consumer',['Editor/ConsumerTrials.cs','Interop/LightwellTrace.js']);
    assert.equal(p.checkpoints.at(-2),wellPass);
    assert.equal(p.checkpoints.at(-1),'Lightwell timing complete PASS');
    verifiedRun(p.comparison,wellWindows);
    return p;
}

export function boardResult(){
    const p=receipt('gem-pace','trial.init',['Editor/BuildSamples2D.cs','Interop/GemTrace.js']);
    assert.match(p.checkpoints.at(-4),boardIdle);
    assert.match(p.checkpoints.at(-3),/^Hold [1-9]\d* and refraction [1-9]\d* effect frames PASS$/);
    assert.match(p.checkpoints.at(-2),boardAction);
    assert.equal(p.checkpoints.at(-1),'Board timing complete PASS');
    const run=verifiedRun(p.comparison,boardWindows);
    const {startup,play}=p.comparison.sections;
    assert.equal(run.elapsedNs,startup.elapsedNs+play.elapsedNs);
    for(const key of ['gem-scenes','gem-swipe']){
        const r=requireSimulation(json('simulator/'+key+'.json'),key,p.packageId);
        if(key==='gem-swipe')assert.equal(r.checkpoints.filter(line=>boardIdle.test(line)).length,1);
        for(const k of ['unity','scripts','methods','objects','textures','meshCount','triangles','nativeBytes'])
            assert.equal(r[k],p[k]);
        assert.notEqual(r.packageSha256,p.packageSha256,'Keep timing separate from the uninstrumented pair');
    }
    return p;
}

export function fieldResult(){
    const p=receipt('effectorsteps','tests.effectorsteps',['Editor/EffectorTrials.cs','Interop/EffectorSteps.js']);
    assert(p.checkpoints.includes('Effector checks 10/10 PASS'));
    assert.equal(p.checkpoints.at(-1),'60 native effector steps, 840 poses PASS');
    const c=p.comparison;
    assert.deepEqual([c.nativeSteps,c.scriptSteps,c.checks,c.bodies,c.poses],[60,0,10,14,840]);
    const file='Fixtures/effectors/reference.json';
    assert.equal(c.reference,digest(file));
    assert.equal(json(file).unity,p.unity);
    const bounds={positionMm:.12,angleDegrees:.03,velocity:.0003,angularVelocity:.06,force:.01,torque:.002};
    for(const [name,max] of Object.entries(bounds)){
        const value=c.maxError[name];
        assert(Number.isFinite(value)&&value>=0&&value<max,name);
    }
    return p;
}

export function catalogResults(){
    const report=json('mechanisms.json');
    const gallery=report.simulator;
    assert.equal(report.unity,editorOf());
    assert.equal(gallery.scenes,94);
    assert.equal(gallery.frames,94*60);
    assert.equal(gallery.labels.length,12);
    let steps=0,controls=0,scenes=0;
    const sizes=[],rates={};
    const runs=gallery.labels.map((label,i)=>{
        assert.equal(label,'physics-'+String(i+1).padStart(2,'0'));
        const r=receipt(label,'dynamics'+(i+1),['Editor/DynamicsBundles.cs','Interop/DynamicsTrace.js']);
        const {comparison:c,checkpoints}=r;
        const names=Object.keys(c.sections);
        assert.equal(names.length,i===11?6:8);
        const verified=verifiedPhysics(c,names);
        const message=checkpoints.at(-2);
        const match=/^(\d+) scenes \| (\d+) frames \| (\d+) controls \| physics catalog PASS$/.exec(message);
        assert(match&&+match[1]===names.length&&+match[2]===names.length*60&&+match[3]<=names.length);
        assert.equal(checkpoints.at(-1),'Physics timing complete PASS');
        Object.assign(rates,verified.reports);
        sizes.push(r.packageBytes);
        scenes+=names.length;
        steps+=verified.native;
        controls+=+match[3];
        return r;
    });
    assert.equal(new Set(runs.map(p=>p.packageSha256)).size,12);
    assert.equal(gallery.native,steps);
    assert.equal(gallery.scenes,scenes);
    assert.equal(gallery.controls,controls);
    assert.equal(Math.min(...sizes),gallery.smallestBytes);
    assert.equal(Math.max(...sizes),gallery.largestBytes);
    assert.equal(Object.keys(rates).length,scenes);
    const all=Object.values(rates);
    const {timing}=gallery;
    assert.equal(timing.target,30);
    assert.equal(timing.meanPass,all.filter(p=>p.meetsRate).length);
    assert.equal(timing.p95Pass,all.filter(p=>p.meetsP95).length);
    assert.equal(timing.both,all.filter(p=>p.meetsRate&&p.meetsP95).length);
    // The public aggregate rounds to four places. Compute verdicts from
    // unrounded intervals so 29.9999 fps never counts as a pass.
    const rounded=JSON.parse(JSON.stringify(rates,(_,v)=>typeof v==='number'?Number(v.toFixed(4)):v));
    assert.deepEqual(rounded,timing.rates);
    return {runs,rates,steps,timing};
}

// Keep the input schedules and active windows separate. The mean and
// tail verdicts come from raw intervals, never rounded display strings.
function mean(window){
    const f=window.fps.toFixed(2);
    if(f==='30.00'&&window.fps!==30)return window.meetsRate?'just over 30':'just under 30';
    return f;
}

// The observer samples each edge at the next beforeTick. Number interval
// zero as the update completed before frame 2. Use every measured interval
// once across first course, restart and second course.
export function tableRuns(){
    const [tide,...fixtures]=[verifyTideBell(),...surfaceResults()];
    const wrap=(r,name,stage,windows={})=>{
        const c=r.comparison;
        return {name,stage,report:{...r,comparison:{...c,summary:c.full,sections:{play:c.play,...windows}}}};
    };
    const {clock,entries,replay,play}=tide.comparison;
    const section=(start,end)=>frameSummary({source:'Simulator',clock,entries},{skip:start,count:end-start});
    const afterWin=replay.wins[0]-1,second=replay.presses[4][0]-2;
    const labels=['Single placement','Multiple placements','Raycast events','Anchored placement','Anchor storage'];
    return [
        wrap(tide,'Tide Bell','Two rounds and restart',{
            first:section(play.skip,afterWin),restart:section(afterWin,second),second:section(second,entries.length)
        }),
        wrap(verifyImportedTide(),'Tide Bell from Package Manager','Two rounds and restart'),
        ...fixtures.map((r,i)=>wrap(r,labels[i],i===4?'Save, resolve and erase':'Three controlled hits'))
    ];
}

export function performanceTable(){
    const [script,native]=drivingResults();
    const runs=[
        [native,'Dusk Rally with native Box2D','driving','Drive and park'],
        [script,'Dusk Rally with script Box2D','driving','Drive and park'],
        [boardResult(),'Gem Hunter Match','play','Play the first move'],
        [wellResult(),'Lightwell','play','Play all three boards'],
        [verifyRemapping(),'Rebinding UI','play','Remap, reset and play'],
        [verifyInputValues(),'Input parameters','play','Check 70 values'],
        [verifyComposition(),'IME Input','play','Compose and commit'],
        [verifyKeyLayout(),'Keyboard layout','browse','Read 126 keys'],
        [verifyBadge(),'TMP validation','play','Validate three fields'],
        ...tableRuns().map(({report,name,stage})=>[report,name,'play',stage])
    ];
    const rows=runs.map(([r,title,part,stage])=>{
        const w=(r.comparison.sections??r.comparison)[part];
        const state=w.meetsRate&&w.meetsP95?'Both met':w.meetsRate?'Average only':w.meetsP95?'p95 only':'Neither';
        return '| ['+title+'](../Validation/simulator/'+r.label+'.json) | '+stage+' | '+mean(w)+
            ' fps | '+w.frameMs.p95.toFixed(2)+' ms | '+w.tickMs.p95.toFixed(2)+' ms | '+state+' |';
    });
    return [
        '| Recording | Interaction | Average | Frame p95 | Bridge p95 | 30 fps goals |',
        '| --- | --- | --- | --- | --- | --- |',
        ...rows
    ].join('\n');
}

export function routeNote(){
    const [script,native]=drivingResults();
    const driving=r=>r.comparison.sections.driving;
    const play=boardResult().comparison.sections.play;
    const puzzle=wellResult().comparison.sections.play;
    const harbor=verifyTideBell().comparison.play;
    const {timing,rates}=catalogResults();
    return 'In the [Simulator recordings](Performance.md#compare-simulator-runs), driving and parking in Dusk Rally averaged '+
        mean(driving(native))+' fps with native Box2D and '+mean(driving(script))+' fps with script Box2D. '+
        'Playing the first move in Gem Hunter Match averaged '+mean(play)+' fps. '+
        'Two [Tide Bell](Tabletop.md) rounds and a restart averaged '+mean(harbor)+' fps with a frame p95 of '+harbor.frameMs.p95.toFixed(2)+' ms. '+
        'All three Lightwell boards averaged '+mean(puzzle)+' fps with a frame p95 of '+puzzle.frameMs.p95.toFixed(2)+' ms. '+
        'Of '+Object.keys(rates).length+' short physics scenes, '+timing.meanPass+' averaged at least 30 fps. '+
        (timing.both===0?'None of them':timing.both+' also')+' kept at least 95% of frame intervals within 33.3 ms.';
}
