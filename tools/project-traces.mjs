// Differential observation of unmodified scenes. Pose counts include every
// active object. Compare only unique paths, report omissions and mismatches,
// and never publish assets, hierarchy names, transforms or vendor source.
import assert from 'node:assert/strict';
import {requireComparison} from './simulator-receipt.mjs';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {compareSurfaces,verifySurfaces} from './surface-traces.mjs';
const directory=fileURLToPath(new URL('../Validation/simulator/',import.meta.url));
const digest=data=>createHash('sha256').update(data).digest('hex');
export function projectProbeDigest(){
    const files=['Editor/PackageProjects.cs','Packages/PlayMode/ProjectChecks.cs','Interop/ProjectTrace.js'];
    return digest(Buffer.concat(files.map(name=>readFileSync(new URL('../Validation/'+name,import.meta.url)))));
}
function unique(items){
    const byId=new Map();
    for(const {id,pose} of items){
        assert.equal(id,id>>>0);
        assert.equal(pose.length,10);
        assert(pose.every(Number.isFinite));
        byId.set(id,byId.has(id)?null:pose);
    }
    return byId;
}
export function compareWorld(reference,observed){
    const a=unique(reference),b=unique(observed);
    const rows=[];
    const samePath=[];
    for(const [id,x] of a){
        const y=b.get(id);
        if(!x||!y)continue;
        const delta=(arr,j,k)=>Math.hypot(...arr.slice(j,k).map((v,i)=>v-y[i+j]));
        const q=x.slice(3,7),r=y.slice(3,7),norm=Math.hypot(...q)*Math.hypot(...r);
        assert(norm>0,'Invalid world orientation');
        const dot=Math.abs(q.reduce((s,v,i)=>s+v*r[i],0))/norm;
        const p=delta(x,0,3),degrees=2*Math.acos(Math.min(1,dot))*180/Math.PI,scale=delta(x,7,10);
        rows.push({id,p,degrees,scale});
        samePath.push(p<=.001&&degrees<=.25&&scale<=.001);
    }
    const metric=k=>Math.max(0,...rows.map(x=>x[k]));
    return {rows,summary:{compared:rows.length,withinTolerance:samePath.filter(Boolean).length,
        unmatchedUnity:reference.length-rows.length,unmatchedLens:observed.length-rows.length,
        maxPosition:metric('p'),maxDegrees:metric('degrees'),maxScale:metric('scale')}};
}
export function captureProject(lines,proof,parent,report){
    const id=proof.label.slice(7);
    assert(/^[a-z0-9]{1,32}$/.test(id));
    const base=resolve(parent,'../PackageAudit');
    const get=ext=>readFileSync(join(base,id+'.'+ext));
    const summary=JSON.parse(get('summary')),reference=get('play'),play=JSON.parse(reference);
    assert.equal(summary.id,id);
    assert.equal(summary.source,play.source);
    assert.equal(summary.packageBytes,report.packageBytes);
    assert.equal(summary.methods,report.methods);
    assert.equal(summary.errors,0);
    assert.equal(summary.accepted,true);
    assert.equal(summary.signatureVerified,true);
    assert.equal(typeof play.geometry,'boolean');
    assert.equal(report.sha256,proof.packageSha256);
    assert.equal(play.unity,report.unity);
    assert.equal(play.frames,60);
    assert(play.rendered>=60&&Number.isFinite(play.initial)&&play.initial>=0);
    assert(Math.abs(play.seconds-1)<.001);
    const meta=lines.find(x=>x.startsWith('Project '))?.match(/^Project (\d+) active, (\d+) scripts, (\d+) renderers, (\d+) duplicate paths, (\d+) generated, ([\d.]+)s sampled$/);
    assert(meta,'Expected a complete project trace');
    const [active,scripts,renderers,duplicates,presentation,seconds]=meta.slice(1).map(Number);
    assert(active>0&&scripts>0&&Math.abs(seconds-1)<.001);
    assert.equal(play.seed,123456789);
    const timeline=[];
    let result,raw;
    for(const step of [1,15,30,45,60]){
        const sample=play.checkpoints.find(x=>x.frame===step);
        assert(sample?.poses?.length,'Missing Unity pose at frame '+step);
        const blocks=[];
        let cursor=0;
        for(const line of lines.filter(x=>x.startsWith('Pose data '+step+' '))){
            const [,offset,data]=line.match(/^Pose data \d+ (\d+) ([\w+/=]+)$/);
            assert.equal(+offset,cursor);
            const block=Buffer.from(data,'base64');
            assert.equal(block.toString('base64'),data);
            cursor+=block.length;blocks.push(block);
        }
        raw=Buffer.concat(blocks);
        assert(raw.length>0&&raw.length%44===0,'Incomplete pose sample at frame '+step);
        const poses=Array.from({length:raw.length/44},(_,i)=>({id:raw.readUInt32LE(i*44),
            pose:Array.from({length:10},(_,j)=>raw.readFloatLE(i*44+4*(j+1)))}));
        result=compareWorld(sample.poses,poses);
        const row={frame:step,sha256:digest(raw),unity:sample.poses.length,lens:poses.length,...result.summary};
        if(play.geometry)row.geometry=compareSurfaces(sample.surfaces,lines,step);
        timeline.push(row);
    }
    assert.equal(timeline.at(-1).lens,active);
    assert.equal(timeline.at(-1).unity,play.poses.length);
    proof.playback={sample:summary.scene,timeline,seed:play.seed,sourceSha256:summary.source,probeSha256:projectProbeDigest(),frames:60,
        unity:{initial:play.initial,rendered:play.rendered,active:play.poses.length,scripts:play.scripts,renderers:play.renderers,sha256:digest(reference)},
        lens:{active,scripts,renderers,duplicates,presentation,sha256:digest(raw)},...result.summary};
    // Private numeric differences for debugging. No licensed output in CI.
    writeFileSync(join(base,id+'.diff'),JSON.stringify(result.rows));
    proof.playback.geometry=play.geometry;
    proof.playback.traceSha256=traceDigest(proof);
    verifyProject(proof);
}
function traceDigest(proof){
    const {traceSha256,...playback}=proof.playback;
    return digest(JSON.stringify([proof.packageSha256,proof.scriptSha256,proof.diagnostics,playback]));
}
export function verifyProject(proof){
    const t=proof.playback;
    assert.match(proof.label,/^source-[a-z0-9]{1,32}$/);
    requireComparison(proof,proof.label,'source'+proof.label.slice(7));
    assert.equal(t.traceSha256,traceDigest(proof),'Project evidence changed');
    assert.equal(typeof t.geometry,'boolean');
    assert.equal(t.probeSha256,projectProbeDigest());
    assert.equal(t.frames,60);
    assert.equal(t.seed,123456789);
    assert.deepEqual(t.timeline.map(x=>x.frame),[1,15,30,45,60]);
    for(const row of t.timeline){
        for(const k of ['unity','lens','compared','withinTolerance','unmatchedUnity','unmatchedLens'])
            assert(Number.isSafeInteger(row[k])&&row[k]>=0);
        assert.equal(!!row.geometry,t.geometry);
        if(t.geometry)verifySurfaces(row.geometry);
        assert.equal(row.unity,row.compared+row.unmatchedUnity);
        assert.equal(row.lens,row.compared+row.unmatchedLens);
        assert.match(row.sha256,/^[a-f0-9]{64}$/);
        assert(row.compared>0&&row.withinTolerance>=0&&row.withinTolerance<=row.compared);
        for(const key of ['maxPosition','maxDegrees','maxScale'])assert(Number.isFinite(row[key])&&row[key]>=0);
        assert.equal(row.withinTolerance===row.compared,row.maxPosition<=.001&&row.maxDegrees<=.25&&row.maxScale<=.001);
    }
    for(const key of ['compared','withinTolerance','maxPosition','maxDegrees','maxScale','unmatchedUnity','unmatchedLens'])
        assert.equal(t.timeline.at(-1)[key],t[key]);
    assert.equal(t.timeline.at(-1).sha256,t.lens.sha256);
    assert(t.unity.rendered>=60&&Number.isFinite(t.unity.initial)&&t.unity.initial>=0);
    for(const k of ['presentation','duplicates','active','scripts','renderers'])assert(Number.isInteger(t.lens[k])&&t.lens[k]>=0);
    for(const hash of [proof.packageSha256,proof.scriptSha256,t.sourceSha256,t.unity.sha256,t.lens.sha256])assert.match(hash,/^[a-f0-9]{64}$/);
    assert(t.compared>0&&t.withinTolerance>=0&&t.compared>=t.withinTolerance);
    assert.equal(t.compared+t.unmatchedUnity,t.unity.active);
    assert.equal(t.compared+t.unmatchedLens,t.lens.active);
    for(const value of [t.maxPosition,t.maxDegrees,t.maxScale])assert(Number.isFinite(value)&&value>=0);
    assert(proof.checkpoints.some(line=>line.startsWith('Project '+t.lens.active+' active, '+t.lens.scripts+' scripts, '+
        t.lens.renderers+' renderers, '+t.lens.duplicates+' duplicate paths, '+t.lens.presentation+' generated, ')));
    assert(proof.checkpoints.some(line=>line.includes('ready | '+proof.objects+' objects')&&line.includes('| '+proof.methods+' methods |')));
    assert(proof.checkpoints.some(line=>line.startsWith('60 frames |')));
    return {
        transforms:t.timeline.every(x=>x.withinTolerance===x.compared&&!x.unmatchedUnity&&!x.unmatchedLens),
        geometry:t.geometry?t.timeline.some(x=>x.geometry.unity.indices>0)&&t.timeline.every(x=>verifySurfaces(x.geometry)):null
    };
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    for(const key of process.argv.slice(2)){
        assert(/^[a-z0-9]+$/.test(key));
        const item=JSON.parse(readFileSync(join(directory,'source-'+key+'.json')));
        verifyProject(item);
        const t=item.playback;
        const count=field=>t.timeline.reduce((s,x)=>s+x[field],0);
        console.log(t.sample, count('withinTolerance')+'/'+count('compared'),'matched poses,',
            count('unmatchedUnity'),'uncompared Unity objects,',item.diagnostics.length,'diagnostics');
    }
}
