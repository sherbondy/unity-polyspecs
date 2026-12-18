// The four deterministic placement runs exercise unedited Unity scripts
// in small scenes. The fifth run uses native storage and tracking only.
// A returned ID and an observed tracking pose are separate outcomes.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {basename,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {requireSimulation} from './simulator-receipt.mjs';
import {editorOf} from './unity-version.mjs';
import {frameSummary,readFrameLog} from '../Playground/Packages/com.polyspecs.bridge/Tools~/frame-times.mjs';

const root=fileURLToPath(new URL('../Validation/',import.meta.url));
const read=file=>readFileSync(join(root,file));
const sha=buf=>createHash('sha256').update(buf).digest('hex');
const source=JSON.parse(read('surfaces.lock.json'));
const entries={
    single:['PlaceOnPlane'],
    multiple:['PlaceMultipleObjectsOnPlane'],
    events:['RaycastEventController','ARPlaceObject'],
    anchors:['RaycastEventController','ARPlaceAnchor'],
    cycle:['AnchorCycle']
};
export const cases=Object.keys(entries);
const runner=kind=>'Interop/'+(kind==='cycle'?'AnchorCycleTrace':'ARTableTrace')+'.js';
function sources(kind){
    const paths=['Editor/ARPlacementTrials.cs','Runtime/AnchorCycle.cs','Runtime/SurfaceReadback.cs',
        'Runtime/SurfaceMemory.cs','Runtime/SurfaceMemory.asmdef',runner(kind),'surfaces.lock.json'];
    return Object.fromEntries(paths.map(f=>[f,sha(read(f))]));
}
function setup(kind){
    assert(Object.hasOwn(entries,kind));
    return kind==='cycle'?'dev.polyspecs.validation.anchorcycle':'dev.polyspecs.test.placement';
}
function signatures(kind,scripts){
    assert(Array.isArray(scripts));
    assert(scripts.every(s=>typeof s==='string'&&/^[A-Za-z0-9_.]+$/.test(s)));
    if(kind==='cycle')return assert.deepEqual(scripts,['AnchorCycle']);
    const common=['PlaneDetectionController','DisableVerticalPlanes','AnchorAddRemoveLogger',
        'PlaneTrackingModeVisualizer','ARFeatheredPlaneMeshVisualizer'];
    const names=entries[kind].concat(common).map(t=>'XR.ARFoundation.Samples.'+t);
    names.push('XR.ARFoundation.ARPlaneMeshVisualizer');
    if(kind==='single')names.push('SurfaceReadback');
    assert.deepEqual(scripts.slice().sort(),names.sort());
}

function placement(kind,data){
    assert.equal(data.length,1);
    const [run]=data;
    const ray=kind==='events'||kind==='anchors',many=kind==='multiple'||kind==='anchors';
    assert.deepEqual(run,{kind,frame:149,intervals:148,viewer:122,checks:kind==='multiple'?628:629,readback:kind==='single'?[1,1,1,2,1,1,0]:null,measured:122,placements:run.placements,
        source:'controlled table',faults:0,finished:1});
    assert.equal(run.placements.length,3);
    for(const [i,point] of run.placements.entries()){
        assert.equal(point.length,5);
        assert(point.every(Number.isSafeInteger));
        const [frame,count,x,y,z]=point;
        assert.equal(frame,43+i*36);
        assert.equal(count,many?i+1:1);
        assert(Math.abs(y-(kind==='events'?-325:-350))<=(ray?30:3));
        const side=[0,-1,1][i];
        assert(z>=120&&z<=2530);
        if(!side)assert(Math.abs(x)<=30);
        else if(ray)assert(Math.abs(x-310*side)<=25&&Math.abs(z-1280)<=25);
        else assert(side*x>30&&Math.abs(x)<=1380);
    }
    return 'controlled placement';
}
function cycle(records){
    const x=records.at(-1);
    assert(records.length>=3&&x.finished===1&&x.stage===7);
    let prev=-1,last=null;
    for(const r of records){
        assert(Number.isSafeInteger(r.frame)&&r.frame>prev);
        prev=r.frame;
        for(const name of ['stage','created','removed','addedWait','restoredWait','deltas','batches','callbacks','enumeration','cleanup']){
            assert(Number.isSafeInteger(r[name])&&r[name]>=0);
            if(last)assert(last[name]<=r[name]);
        }
        for(const [frames,wait,state] of [['nativeFrames','addedWait','addedState'],['restoredFrames','restoredWait','restoredState']]){
            assert(Number.isSafeInteger(r[frames])&&r[frames]>=0&&r[frames]<=24&&r[frames]<=r[wait]);
            if(last){
                assert(r[frames]>=last[frames]&&r[frames]-last[frames]<=r[wait]-last[wait]);
                assert(r[wait]-last[wait]<=r.frame-last.frame);
            }
            assert([0,1,2].includes(r[state]));
            if(r[frames]===24)assert.equal(r[state],2);
        }
        assert(r.addedWait+r.restoredWait<=r.frame);
        assert(r.stage<=7&&r.created<=2&&r.removed<=r.created);
        if(r.read==='tracking')assert.equal(r.state,2);
        if(!r.nativeFrames&&!r.restoredFrames){
            assert.equal(r.largestPositionError,null);
            assert.equal(r.largestAngleError,null);
        }
        last=r;
        assert.equal(r.faults,0);
        assert([0,15].includes(r.error),'Unexpected operation failure '+r.error);
        assert(r===x||!r.error);
        assert(r===x||!r.finished);
        // Only counters, enums and maximum distances. Never save an
        // anchor identifier, absolute pose, console message or key.
        for(const [name,n] of Object.entries(r)){
            if(name==='read')assert(['tracking','pending','lost','error'].includes(n));
            else if(name==='node')assert.deepEqual(n,[true,true,true]);
            else if(name==='enums')assert.deepEqual(n,[0,1,2,3,4]);
            else if(name==='nonzero')assert.equal(typeof n,'boolean');
            else{
                assert(/^(?:frame|intervals|faults|stage|error|created|removed|addedState|restoredState|nativeFrames|restoredFrames|mode|isolated|deltas|batches|callbacks|addedWait|restoredWait|enumeration|cleanup|largestPositionError|largestAngleError|finished|state)$/.test(name));
                assert(Number.isFinite(n)||n===null);
            }
        }
    }
    assert.equal(records[0].frame,0);
    assert.equal(records[0].stage,0);
    assert.equal(x.mode,3);
    assert.equal(x.created,2);
    assert.equal(x.removed,2);
    assert.equal(x.enumeration,1);
    assert.equal(x.cleanup,1);
    assert.equal(x.isolated,1);
    assert.equal(x.deltas,3);
    assert.equal(x.batches,2);
    assert.equal(x.callbacks,1);
    for(const [wait,frames] of [[x.addedWait,x.nativeFrames],[x.restoredWait,x.restoredFrames]]){
        assert(Number.isInteger(frames)&&frames>=0&&frames<=24);
        assert(Number.isInteger(wait)&&wait>=frames&&wait<=360);
        assert(wait===360||frames===24);
    }
    if(!x.nativeFrames&&!x.restoredFrames){
        assert.equal(x.largestPositionError,null);
        assert.equal(x.largestAngleError,null);
    }else{
        assert(Number.isFinite(x.largestPositionError)&&x.largestPositionError<=.03&&x.largestPositionError>=0);
        assert(Number.isFinite(x.largestAngleError)&&x.largestAngleError<=5&&x.largestAngleError>=0);
    }
    const tracked=x.nativeFrames>=24&&x.restoredFrames>=24;
    assert.equal(x.error,tracked?0:15);
    return tracked?'same-session poses observed':'storage only, localization incomplete';
}

function checked(kind,r){
    requireSimulation(r,'surface-'+kind,setup(kind));
    assert.equal(r.unity,editorOf());
    assert(r.diagnostics.includes('PS475'));
    assert(!r.diagnostics.includes('PS476')&&!r.diagnostics.includes('PS477'));
    const c=r.comparison;
    assert.deepEqual(c.sources,sources(kind));
    assert.equal(c.revision,source.revision);
    signatures(kind,c.behaviours);
    const outcome=kind==='cycle'?cycle(c.records):placement(kind,c.records);
    assert.equal(c.outcome,outcome);
    assert.equal(c.clock,'ns');
    assert(c.entries.every(e=>e.length===2&&e.every(Number.isSafeInteger)&&e[0]>0&&e[1]>=0&&e[1]<=e[0]));
    // Preserve the entire log, including startup. After the fixed warmup
    // the first press is on frame 28. Never drop a late game frame.
    const last=c.records.at(-1);
    assert(last.frame>=120&&last.frame<=1050);
    assert.equal(last.intervals,last.frame-1,'Expected every completed interval through the end marker');
    assert.equal(c.entries.length,last.intervals,'The log must include the final, partial block');
    const run={source:'Simulator',clock:c.clock,entries:c.entries};
    assert.deepEqual(c.full,frameSummary(run));
    assert.deepEqual(c.play,frameSummary(run,{skip:24}));
    assert.equal(c.hardware,false);
    return r;
}

export function captureSurfaces(prints,proof,folder){
    const kind=proof.label.slice(8);
    assert.equal(proof.packageId,setup(kind));
    const parent=resolve(folder,'..');
    const scene=JSON.parse(readFileSync(join(parent,'scene.json')));
    assert.equal(scene.xr.trackedCamera,0);
    assert.equal(scene.camera,scene.xr.head);
    assert.notEqual(scene.xr.space,scene.xr.trackingSpace);
    assert.equal(scene.nodes.find(n=>n.id===scene.camera).parent,scene.xr.trackingSpace);
    assert.equal(scene.ar?.planes,true);assert.equal(scene.ar.anchors,true);
    if(kind==='single'){
        assert.equal(scene.ar.records,true);
        const shape=t=>scene.ar.layouts['XR.ARSubsystems.'+t][0];
        assert.deepEqual(['BoundedPlane','TrackableId','XRAnchor'].map(shape),[120,16,88]);
    }
    const behaviours=scene.nodes.flatMap(n=>(n.scripts||[]).map(s=>s.type));
    const code=readFileSync(join(folder,'Assets/Bridge.js'),'utf8');
    assert(code.includes(read(runner(kind)).toString()),'Observer and export differ');
    assert.equal(sha(code),proof.scriptSha256);
    const project=resolve(parent,'../../..');
    const assets=join(project,'Assets/AR-Checks');
    for(const name of ['AnchorCycle.cs','SurfaceReadback.cs'])assert.equal(sha(readFileSync(join(assets,name))),sha(read('Runtime/'+name)));
    for(const name of ['SurfaceMemory.cs','SurfaceMemory.asmdef'])
        assert.equal(sha(readFileSync(join(assets,'Layouts',name))),sha(read('Runtime/'+name)));
    for(const [file,digest] of Object.entries(source.files))
        assert.equal(sha(readFileSync(join(assets,'Original',basename(file)))),digest);
    const start='[PolySpecs] Surfaces report ',end='[PolySpecs] Surfaces concluded';
    assert.equal(prints.filter(s=>s.includes(end)).length,1);
    const records=prints.filter(s=>s.includes(start)).map(s=>JSON.parse(s.split(start).at(-1)));
    // Studio can leave the preview open after the observer finishes.
    // The last report flushes all intervals before the conclusion line.
    const endAt=prints.findIndex(s=>s.includes(end));
    assert(endAt>0&&prints.slice(endAt).every(s=>!s.includes(start)));
    const {clock,entries}=readFrameLog(prints.slice(0,endAt),{simulator:true});
    const run={source:'Simulator',clock,entries};
    proof.comparison={hardware:false,revision:source.revision,sources:sources(kind),behaviours,
        outcome:kind==='cycle'?cycle(records):placement(kind,records),records,clock,entries,
        full:frameSummary(run),play:frameSummary(run,{skip:24})};
    return checked(kind,proof);
}
export function surfaceResults(load=kind=>JSON.parse(read('simulator/surface-'+kind+'.json'))){
    const rows=cases.map(k=>checked(k,load(k)));
    assert.equal(new Set(rows.map(r=>r.packageSha256)).size,cases.length);
    assert.equal(new Set(rows.map(r=>r.scriptSha256)).size,cases.length);
    return rows;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    const rows=surfaceResults();
    for(const p of rows){
        const c=p.comparison;
        console.log(p.label,c.outcome,p.packageBytes,'bytes',c.play.count,'intervals',
            c.play.fps.toFixed(3),'fps',c.play.frameMs.p95.toFixed(2),'ms p95');
    }
    if(process.argv.includes('--require-poses')&&rows.at(-1).comparison.records.at(-1).error)process.exitCode=2;
    if(process.argv.includes('--require-rate')&&rows.some(p=>!p.comparison.play.meetsRate||!p.comparison.play.meetsP95))process.exitCode=2;
}
