// Compare the wall time of standalone scene runs without replay clocks or
// pose transfer. Preserve every interval, including the first 60 and stalls.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {verifyProject} from './project-traces.mjs';
import {requireComparison} from './simulator-receipt.mjs';
import {readFrameLog,frameSummary} from '../Playground/Packages/com.polyspecs.bridge/Tools~/frame-times.mjs';

const root=fileURLToPath(new URL('../Validation/',import.meta.url));
const sources=()=>Object.fromEntries(['Editor/LibraryPace.cs','Interop/LibraryPace.js'].map(
    path=>[path,createHash('sha256').update(readFileSync(join(root,path))).digest('hex')]));
const read=file=>JSON.parse(readFileSync(file));
const prefix='Library timing ';
const window={skip:60,count:240,target:30};

export function verifyPace(proof,id,reference){
    assert.match(id,/^[a-z0-9]+$/);
    requireComparison(proof,'pace-'+id,'pace'+id);
    const p=proof.comparison;
    assert.match(proof.unity,/^6000\.7\.\d+f\d+$/);
    assert.deepEqual(p.sources,sources());
    assert.equal(p.faults,0);
    assert.equal(proof.usage,undefined,'The timing run must omit call-site tracking');
    assert.match(p.sceneSha256,/^[a-f0-9]{64}$/);
    assert.match(p.preparedSha256,/^[a-f0-9]{64}$/);
    assert(Number.isSafeInteger(p.preparedSceneCount)&&p.preparedSceneCount>0);
    if(reference){
        assert.equal(reference.unity,proof.unity);
        assert.equal(reference.label,'render-'+id);
        verifyProject(reference);
        for(const field of ['objects','methods','scripts','meshCount','triangles','textures'])
            assert.equal(reference[field],proof[field],id+' changed '+field);
        assert.equal(reference.playback.sourceSha256,p.sceneSha256);
        assert.equal(reference.playback.preparedSceneCount,p.preparedSceneCount);
        assert.equal(reference.playback.preparedSha256,p.preparedSha256);
        assert.notEqual(reference.packageSha256,proof.packageSha256,'Unexpected replay clock');
    }
    assert.deepEqual(p.sampled.map(x=>x.frame),[60,180,301]);
    for(const {active,running} of p.sampled){
        assert(Number.isSafeInteger(active)&&active>0);
        assert(Number.isSafeInteger(running)&&running>0);
    }
    assert(['ms','ns'].includes(p.clock));
    assert.equal(p.entries.length,300);
    for(const row of p.entries)assert(Array.isArray(row)&&row.length===2&&row.every(Number.isSafeInteger)&&row[0]>=row[1]&&row[1]>=0);
    const run={source:proof.runner,clock:p.clock,entries:p.entries};
    assert.deepEqual(p.all,frameSummary(run));
    assert.deepEqual(p.summary,frameSummary(run,window));
    return p.summary;
}

export const paceScenes=['ccd','fab','leg','vrcontrol','spider','dnpui'];

export function libraryPacing(){
    const catalog=read(join(root,'Packages/scenes.json'));
    const names=Object.assign({},...Object.values(catalog));
    const seen=new Set();
    return paceScenes.map(id=>{
        const proof=read(join(root,'simulator/pace-'+id+'.json'));
        const reference=read(join(root,'unity67-library/simulator/render-'+id+'.json'));
        const summary=verifyPace(proof,id,reference);
        assert(!seen.has(proof.packageSha256)&&names[id]);
        seen.add(proof.packageSha256);
        return {id,proof,name:names[id],summary};
    });
}

export function capturePace(lines,prints,proof,folder,report){
    const id=proof.label.slice(5);
    const info=read(join(folder,'timing.json'));
    assert.equal(info.id,id);
    assert.equal(info.trace,sources()['Interop/LibraryPace.js']);
    assert.equal(info.sha256,proof.packageSha256);
    assert.equal(info.packageBytes,proof.packageBytes);
    assert.equal(report.playerPrepared,true);
    assert.equal(report.preparedSceneCount,info.preparedSceneCount);
    const scene=read(join(folder,'scene.json'));
    assert.equal(scene.host.intervals,true);
    assert(!scene.apiUsage);
    const end=lines.indexOf(prefix+'complete');
    assert(end>0&&end===lines.lastIndexOf(prefix+'complete'));
    const details=lines.filter(x=>x.startsWith(prefix+'{'));
    assert.equal(details.length,1);
    const {faults,intervals,sampled}=JSON.parse(details[0].slice(prefix.length));
    assert.equal(intervals,300);
    assert(!report.apiUsageId);
    assert(!lines.some(x=>x.startsWith('Pose data ')||x.startsWith('Package data ')||
        x.startsWith('Project ')||x.startsWith('Frame intervals | clock fault')));
    const start=prints.findIndex(x=>x.includes('[PolySpecs] '+prefix+'{'));
    assert(start>0);
    const run=readFrameLog(prints.slice(0,start).filter(x=>x.includes('[PolySpecs] Frame intervals | ')),{simulator:true});
    run.source=proof.runner;
    assert.equal(run.entries.length,intervals);
    proof.comparison={sources:sources(),sceneSha256:info.source,preparedSha256:info.preparedSha256,preparedSceneCount:info.preparedSceneCount,
        sampled,faults,clock:run.clock,entries:run.entries,all:frameSummary(run),summary:frameSummary(run,window)};
    verifyPace(proof,id);
}
