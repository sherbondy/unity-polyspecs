// Compare a fixed scene catalog without shipping any of its projects.
// Build errors, unobserved frames and numeric differences are distinct.
// The public replay uses only aggregate scene data and our own client output.
import {readFileSync,existsSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {compareTrace} from './package-traces.mjs';
import {projectProbeDigest,verifyProject} from './project-traces.mjs';
import {requireComparison} from './simulator-receipt.mjs';
import {verifyAvatar} from './avatar-traces.mjs';
import {verifyMuscles} from './muscle-traces.mjs';

const base=fileURLToPath(new URL('../',import.meta.url));
const source=base+'Validation/';
const file=source+'package-survey.json',blockedFile=source+'Packages/blocked.json';
const read=f=>JSON.parse(readFileSync(f,'utf8'));
const hash=f=>createHash('sha256').update(readFileSync(f)).digest('hex');
const clientNames={async:'UniTask',timeline:'DOTween',reach:'Final IK',numbers:'Damage Numbers Pro',letter:'TextMesh Pro'};
const scenes=read(source+'Packages/scenes.json');
const serialize=data=>JSON.stringify(data,null,2)+'\n';
const receipt=label=>source+'simulator/'+label+'.json';
const sum=(items,k)=>items.reduce((s,v)=>s+v[k],0);
function percentage(rows){
    const matched=rows.filter(x=>x.matched).length;
    return {total:rows.length,matched,percent:Math.round(matched*1000/rows.length)/10};
}
function countCodes(list){
    const counts={};
    for(const code of list){
        assert.match(code,/^PS\d{3}$/);
        counts[code]=(counts[code]||0)+1;
    }
    return Object.fromEntries(Object.entries(counts).sort());
}
export function catalog(){
    const all=Object.entries(scenes).flatMap(([library,entries])=>
        Object.entries(entries).map(([id,name])=>({id,library,name})));
    assert.equal(all.length,84);
    assert.equal(new Set(all.map(x=>x.id)).size,84);
    assert.deepEqual(Object.values(scenes).map(rows=>Object.keys(rows).length),[48,5,31]);
    for(const {id,name} of all){
        assert.match(id,/^[a-z0-9]{1,32}$/);
        assert(name&&!/[\/\\\r\n]/.test(name));
    }
    return all;
}

// Explicit private-lab import. Retain only issue counts, file digests and
// version data. Never copy exception messages or proprietary asset paths.
function importBlocked(){
    const audit=base+'.work/CompatLab/Builds/PackageAudit/';
    const blocked={};
    for(const {id,name} of catalog()){
        const summary=read(audit+id+'.summary'),report=read(audit+id+'.json');
        assert.equal(summary.id,id);
        assert.equal(summary.scene,name);
        assert.equal(report.packageId,'dev.polyspecs.tests.source'+id);
        assert.match(summary.source,/^[a-f0-9]{64}$/);
        if(summary.accepted&&summary.signatureVerified){
            assert.equal(summary.errors,0);
            assert.equal(report.signatureVerified,true);
            assert.equal(report.sha256,read(receipt('source-'+id)).packageSha256);
            continue;
        }
        const errors=report.issues.filter(i=>i.severity==='error');
        assert(errors.length>0&&errors.length===summary.errors);
        assert(!summary.accepted&&!report.signatureVerified&&report.packageBytes===0);
        blocked[id]={sourceSha256:summary.source,reportSha256:hash(audit+id+'.json'),
            unity:report.unity,errors:countCodes(errors.map(i=>i.code))};
    }
    writeFileSync(blockedFile,serialize({probeSha256:projectProbeDigest(),blocked}));
}
export function sceneResult(entry,proof){
    assert.equal(proof.label,'source-'+entry.id);
    const t=proof.playback;
    assert.equal(t.sample,entry.name);
    const verdict=verifyProject(proof);
    const withMeshes=entry.library==='TextMesh Pro';
    assert.equal(t.geometry,withMeshes);
    const selects=t.timeline,paths=selects.filter(x=>x.compared!==x.withinTolerance||x.unmatchedUnity||x.unmatchedLens);
    const geometry=selects.filter(x=>x.geometry).map(x=>x.geometry);
    const positions={within:sum(selects,'withinTolerance'),compared:sum(selects,'compared'),
        unmatchedUnity:sum(selects,'unmatchedUnity'),unmatchedLens:sum(selects,'unmatchedLens'),
        driftFrames:paths.map(x=>x.frame)};
    for(const k of ['maxPosition','maxDegrees','maxScale'])positions[k]=Math.max(...selects.map(x=>x[k]));
    const meshes=withMeshes?{
        exact:sum(geometry,'exact'),compared:sum(geometry,'compared'),unity:sum(geometry.map(x=>x.unity),'meshes'),
        lens:sum(geometry.map(x=>x.lens),'meshes'),
        ...Object.fromEntries(['position','uv','color','topology'].map(k=>[k,sum(geometry.map(x=>x.matches),k)]))
    }:null;
    const frames=selects.map(row=>{
        const g=row.geometry;
        const differences=row.compared-row.withinTolerance+row.unmatchedLens+row.unmatchedUnity;
        const surfaces=g?g.unity.meshes+g.lens.meshes-g.compared-g.exact:null;
        return {frame:row.frame,differences,surfaces};
    });
    return {...entry,frames,matched:verdict.transforms&&(!withMeshes||verdict.geometry),
        motionMatched:verdict.transforms,meshesMatched:verdict.geometry,
        bytes:proof.packageBytes,methods:proof.methods,diagnostics:countCodes(proof.diagnostics),
        receiptSha256:hash(receipt(proof.label)),positions,meshes};
}

export function survey(){
    const version=read(base+'Playground/Packages/com.polyspecs.bridge/package.json').version;
    const blockList=read(blockedFile);
    assert.equal(blockList.probeSha256,projectProbeDigest());
    const blocked=new Map(Object.entries(blockList.blocked)),builds=new Set(),receipts={},versions=new Set();
    function fetch(label){
        const record=read(receipt(label));
        assert.equal(record.label,label);
        assert(!builds.has(record.packageSha256),'Reused package '+label);
        builds.add(record.packageSha256);
        versions.add(record.unity);
        receipts[label]=hash(receipt(label));
        return record;
    }
    const clients=Object.entries(clientNames).map(([id,library])=>{
        const proof=fetch('pkg-'+id),m=compareTrace(id,proof);
        assert.deepEqual(m,proof.comparison.metrics);
        const {dependencyMethods,checks,count}=proof.comparison;
        return {id,library,dependencyMethods,checks,observations:count,metrics:m,bytes:proof.packageBytes,
            diagnostics:countCodes(proof.diagnostics)};
    });
    const rows=catalog().map(entry=>{
        if(!blocked.has(entry.id))return sceneResult(entry,fetch('source-'+entry.id));
        const summary=blocked.get(entry.id);
        assert(!existsSync(receipt('source-'+entry.id)),'Conflicting scene reports '+entry.id);
        blocked.delete(entry.id);versions.add(summary.unity);
        for(const key of ['sourceSha256','reportSha256'])assert.match(summary[key],/^[a-f0-9]{64}$/);
        assert(Object.keys(summary.errors).length);
        for(const [code,count] of Object.entries(summary.errors)){
            assert.match(code,/^PS\d{3}$/);assert(Number.isSafeInteger(count)&&count>0);
        }
        return {...entry,matched:false,blocked:summary.errors};
    });
    assert.equal(blocked.size,0);
    const groups=Object.keys(scenes).map(library=>{
        const group=rows.filter(x=>x.library===library),running=group.filter(x=>!x.blocked);
        return {library,...percentage(group),ran:running.length,withinMotion:running.filter(x=>x.motionMatched).length,
            withMeshes:running.filter(x=>x.meshes).length,withinMeshes:running.filter(x=>x.meshesMatched).length};
    });
    const controls=[];
    for(const [id,marker] of [['chat','two synthetic keyboard edits, submits and refocus'],['menu','four pointer clicks, selection, caption and dismiss']]){
        const p=fetch('controls-'+id);
        requireComparison(p,'controls-'+id,'controls'+id);
        assert(p.checkpoints.some(x=>x.endsWith(marker+' PASS')));
        controls.push({id,methods:p.methods,bytes:p.packageBytes});
    }
    const rigs=['dummy','pilot','teddy'].map(rig=>{
        const a=fetch('avatar-'+rig),m=fetch('muscle-'+rig);
        verifyAvatar(a);verifyMuscles(m);
        return {rig,ik:a.avatar.stats,muscles:m.muscles.metrics};
    });
    assert.equal(versions.size,1);
    const count=rows.filter(x=>x.blocked).length;
    const totals={...percentage(rows),ran:rows.length-count,blocked:count,clients:clients.length,
        checks:sum(clients,'checks'),observations:sum(clients,'observations')};
    return {schema:1,version,unity:[...versions][0],totals,groups,clients,controls,rigs,rows,
        blockedSha256:hash(blockedFile),catalogSha256:hash(source+'Packages/scenes.json'),receipts};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    const args=process.argv.slice(2);
    assert(args.every(x=>['--write','--import-blocked'].includes(x)));
    if(args.includes('--import-blocked')){
        assert(args.includes('--write'));
        importBlocked();
    }
    const data=survey();
    if(args.includes('--write'))writeFileSync(file,serialize(data));
    else assert.deepEqual(data,read(file),'Package results changed. Check original captures before updating.');
    console.table(data.groups);
    console.log(data.totals);
}
