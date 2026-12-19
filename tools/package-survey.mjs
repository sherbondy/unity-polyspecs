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
import {environments,extraProjects,projectLab} from './project-environments.mjs';

const base=fileURLToPath(new URL('../',import.meta.url));
const source=base+'Validation/';
const file=source+'package-survey.json',blockedFile=source+'Packages/blocked.json';
const read=f=>JSON.parse(readFileSync(f,'utf8'));
const hash=f=>createHash('sha256').update(readFileSync(f)).digest('hex');
const clientNames={catalog:'UniTask',channels:'UniTask',detail:'Final IK',focus:'TextMesh Pro',widgets:'UniTask',panels:'TextMesh Pro',dispatch:'UniTask',pipeline:'UniTask',gait:'Final IK',ticker:'DOTween',signals:'UniTask',prism:'DOTween',hops:'DOTween',badges:'Damage Numbers Pro',async:'UniTask',asyncflow:'UniTask',batch:'UniTask',buffers:'UniTask',streams:'UniTask',timeline:'DOTween',curves:'DOTween',ribbons:'DOTween',reach:'Final IK',numbers:'Damage Numbers Pro',letter:'TextMesh Pro'};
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

const failureReasons=new Map([
    ['RemovedGUILayer','Unity cannot build the scene with its removed GUI Layer component.'],
    ['RemovedComponent','Unity cannot build the scene with a removed component.'],
    ['BuildFailure','A strict Unity build of the original scene failed.']
]);
export function referenceFailure(report,id,source,unity){
    assert.deepEqual(Object.keys(report).sort(),['diagnostics','errors','id','reason','result','source','target','unity']);
    assert.equal(report.id,id);assert.equal(report.source,source);assert.equal(report.unity,unity);
    assert.match(source,/^[a-f0-9]{64}$/);
    assert.match(report.diagnostics,/^[a-f0-9]{64}$/);
    assert.equal(report.target,'StandaloneOSX');assert.equal(report.result,'Failed');
    assert(Number.isSafeInteger(report.errors)&&report.errors>0);
    assert(failureReasons.has(report.reason));
    return failureReasons.get(report.reason);
}

// Explicit private-lab import. Retain only issue counts, file digests and
// version data. Never copy exception messages or proprietary asset paths.
function importBlocked(){
    const blocked={},unavailable={};
    for(const {id,name} of catalog()){
        const audit=projectLab(id)+'Builds/PackageAudit/';
        const summary=read(audit+id+'.summary'),report=read(audit+id+'.json');
        assert.equal(summary.id,id);
        assert.equal(summary.scene,name);
        assert.equal(report.packageId,'dev.polyspecs.tests.source'+id);
        assert.match(summary.source,/^[a-f0-9]{64}$/);
        if(summary.accepted&&summary.signatureVerified){
            assert.equal(summary.errors,0);
            assert.equal(report.signatureVerified,true);
            assert.equal(report.sha256,read(receipt('source-'+id)).packageSha256);
            const path=projectLab(id)+'Builds/PlayerAudit/'+id+'.unavailable';
            if(existsSync(path)){
                assert(!existsSync(receipt('render-'+id)),'Conflicting Unity reference '+id);
                const record=read(path);
                referenceFailure(record,id,summary.source,report.unity);
                unavailable[id]=record;
            }
            continue;
        }
        const errors=report.issues.filter(i=>i.severity==='error');
        assert(errors.length>0&&errors.length===summary.errors);
        assert(!summary.accepted&&!report.signatureVerified&&report.packageBytes===0);
        blocked[id]={sourceSha256:summary.source,reportSha256:hash(audit+id+'.json'),
            unity:report.unity,errors:countCodes(errors.map(i=>i.code))};
    }
    writeFileSync(blockedFile,serialize({probeSha256:projectProbeDigest(),verifierSha256:hash(source+'Editor/ReferenceIssue.cs'),blocked,unavailable}));
}
export function sceneResult(entry,proof,runner='source',proofFile=receipt(proof.label)){
    assert(['source','render'].includes(runner));
    assert.equal(proof.label,runner+'-'+entry.id);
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
    return {...entry,frames,reference:t.unity.runner,sourceSha256:t.sourceSha256,
        matched:verdict.transforms&&(!withMeshes||verdict.geometry),
        motionMatched:verdict.transforms,meshesMatched:verdict.geometry,
        bytes:proof.packageBytes,methods:proof.methods,diagnostics:countCodes(proof.diagnostics),
        executed:{entered:proof.usage.entered,sites:proof.usage.slots,reached:proof.usage.reached},
        receiptSha256:hash(proofFile),positions,meshes};
}

// Both runners retain the original catalog. A failed Unity build counts
// as an unmeasured scene even if its Editor reference is available.
function groupResults(rows){
    return Object.keys(scenes).map(library=>{
        const group=rows.filter(x=>x.library===library),running=group.filter(x=>x.frames);
        return {library,...percentage(group),ran:running.length,withinMotion:running.filter(x=>x.motionMatched).length,
            withMeshes:running.filter(x=>x.meshes).length,withinMeshes:running.filter(x=>x.meshesMatched).length};
    });
}

export function survey(){
    // Archive of the 6000.2 recordings. New releases use packages-67.mjs.
    const version='0.48.0';
    const blockList=read(blockedFile);
    assert.equal(blockList.probeSha256,projectProbeDigest());
    assert.equal(blockList.verifierSha256,hash(source+'Editor/ReferenceIssue.cs'));
    const unavailable=new Map(Object.entries(blockList.unavailable));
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
    const profiles=environments();
    const entries=catalog().map(row=>({...row,...profiles.get(row.id)}));
    const rows=entries.map(entry=>{
        if(!blocked.has(entry.id))return sceneResult(entry,fetch('source-'+entry.id));
        const summary=blocked.get(entry.id);
        assert(!existsSync(receipt('source-'+entry.id)),'Conflicting scene reports '+entry.id);
        blocked.delete(entry.id);versions.add(summary.unity);
        for(const key of ['sourceSha256','reportSha256'])assert.match(summary[key],/^[a-f0-9]{64}$/);
        assert(Object.keys(summary.errors).length);
        for(const [code,count] of Object.entries(summary.errors)){
            assert.match(code,/^PS\d{3}$/);assert(Number.isSafeInteger(count)&&count>0);
        }
        return {...entry,matched:false,sourceSha256:summary.sourceSha256,blocked:summary.errors};
    });
    assert.equal(blocked.size,0);
    const groups=groupResults(rows);
    const playerRows=entries.map((entry,i)=>{
        const editor=rows[i];
        assert.match(editor.sourceSha256,/^[a-f0-9]{64}$/);
        const label='render-'+entry.id;
        if(editor.blocked){
            assert(!existsSync(receipt(label)),'Conflicting blocked player result '+label);
            return {...entry,matched:false,sourceSha256:editor.sourceSha256,blocked:editor.blocked};
        }
        if(unavailable.has(entry.id)){
            assert(!existsSync(receipt(label)),'Conflicting Unity reference '+label);
            const record=unavailable.get(entry.id);
            unavailable.delete(entry.id);
            return {...entry,matched:false,sourceSha256:editor.sourceSha256,
                unavailable:referenceFailure(record,entry.id,editor.sourceSha256,read(receipt('source-'+entry.id)).unity)};
        }
        const result=sceneResult(entry,fetch(label),'render');
        assert.equal(result.sourceSha256,editor.sourceSha256,'Scene differs between Unity references');
        return result;
    });
    assert.equal(unavailable.size,0);
    const player={totals:{...percentage(playerRows),ran:playerRows.filter(row=>row.frames).length,
        blocked:playerRows.filter(row=>row.blocked).length,unavailable:playerRows.filter(row=>row.unavailable).length},
        groups:groupResults(playerRows),rows:playerRows};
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
    // Additional pairs have the same verification gates as a catalog entry.
    // Keep their results separate so the fixed denominator stays comparable.
    const supplemental=extraProjects.map(original=>{
        const entry={...original,...profiles.get(original.id)};
        assert(!entries.some(e=>e.id===entry.id));
        const editor=sceneResult(entry,fetch('source-'+entry.id));
        const player=sceneResult(entry,fetch('render-'+entry.id),'render');
        assert.equal(editor.sourceSha256,player.sourceSha256);
        return {editor,player};
    });
    assert.equal(versions.size,1);
    const count=rows.filter(x=>x.blocked).length;
    const totals={...percentage(rows),ran:rows.length-count,blocked:count,clients:clients.length,
        checks:sum(clients,'checks'),observations:sum(clients,'observations')};
    return {schema:2,version,unity:[...versions][0],totals,groups,clients,controls,rigs,rows,player,supplemental,
        environmentsSha256:hash(source+'Packages/environments.json'),blockedSha256:hash(blockedFile),catalogSha256:hash(source+'Packages/scenes.json'),receipts};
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
    console.log('Unity Play Mode',data.totals);
    console.table(data.player.groups);
    console.log('Unity Metal Player',data.player.totals);
}
