// Validate the rendering environment of scenes that require a separate Unity project.
// Only the test harness chooses an import. The SDK always uses the active pipeline.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {editorOf,matchingPipeline} from './unity-version.mjs';
import {verifyProject} from './project-traces.mjs';

const base=fileURLToPath(new URL('../',import.meta.url));
const read=f=>JSON.parse(readFileSync(base+f,'utf8'));
const sha=f=>createHash('sha256').update(readFileSync(base+f)).digest('hex');
const file='Validation/Packages/environments.json';
const lab='.work/HighDefinition/.work/CompatLab/';
const main='.work/CompatLab/';
const definitions={
    tmp28:'TextMesh Pro/Examples & Extras/Scenes/28 - HDRP Shader Example.unity',
    dnphdrp:'DamageNumbersPro/Demo/DNP_3D_HDRP.unity'
};
export const extraProjects=[{id:'dnphdrp',library:'Damage Numbers Pro',name:'DNP_3D_HDRP'}];
export function projectLab(id){
    return base+(Object.hasOwn(definitions,id)?lab:main);
}
export function verifyEnvironment(data,load=read){
    assert.deepEqual(Object.keys(data).sort(),['asset','package','probeSha256','scenes','unity','version']);
    assert.equal(data.probeSha256,sha('Validation/Editor/ProjectEnvironment.cs'));
    assert.equal(data.package,'com.unity.render-pipelines.high-definition');
    assert.equal(data.asset,'UnityEngine.Rendering.HighDefinition.HDRenderPipelineAsset');
    matchingPipeline(data.unity,[data.version]);
    assert.deepEqual(data.scenes.map(row=>row.id),Object.keys(definitions));
    const rows=new Map();
    for(const row of data.scenes){
        assert.deepEqual(Object.keys(row).sort(),['components','id','missing','pipelineComponents','source']);
        assert.equal(row.missing,0);
        assert.match(row.source,/^[0-9a-f]{64}$/);
        assert(Number.isSafeInteger(row.components)&&Number.isSafeInteger(row.pipelineComponents)&&
            row.components>=row.pipelineComponents&&row.pipelineComponents>0);
        const packages=new Set();
        for(const mode of ['source','render']){
            const label=mode+'-'+row.id,p=load('Validation/simulator/'+label+'.json');
            assert.equal(p.label,label);
            assert.equal(p.unity,data.unity);
            assert.equal(p.playback.sourceSha256,row.source);
            assert.equal(p.playback.unity.runner,mode==='source'?'Play Mode':'Player');
            verifyProject(p);
            packages.add(p.packageSha256);
        }
        assert.equal(packages.size,2);
        rows.set(row.id,{pipeline:'HDRP',pipelineVersion:data.version,pipelineComponents:row.pipelineComponents});
    }
    return rows;
}
export function environments(){
    return verifyEnvironment(read(file));
}
function record(){
    const data=read(lab+'Builds/project-environment.json');
    data.probeSha256=sha('Validation/Editor/ProjectEnvironment.cs');
    assert.equal(data.unity,editorOf(lab));
    assert.equal(data.unity,editorOf(main));
    verifyEnvironment(data);
    const packages=read(lab+'Packages/manifest.json').dependencies;
    assert.equal(packages[data.package],data.version);
    for(const {id,source} of data.scenes){
        const path='Assets/'+definitions[id];
        assert.equal(sha(main+path),source,'Scene differs from the primary import');
        assert.equal(sha(lab+path),source,'Scene changed after profiling');
        for(const [mode,dir] of [['source','PackageAudit'],['render','PlayerAudit']]){
            const prefix=lab+'Builds/'+dir+'/'+id;
            const summary=read(prefix+'.summary'),report=read(prefix+'.json');
            assert.equal(summary.source,source);
            assert.equal(summary.id,id);
            assert(summary.accepted&&summary.signatureVerified&&report.accepted&&report.signatureVerified);
            assert.equal(summary.errors,0);
            assert.equal(report.sha256,read('Validation/simulator/'+mode+'-'+id+'.json').packageSha256);
        }
    }
    writeFileSync(base+file,JSON.stringify(data,null,2)+'\n');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    const args=process.argv.slice(2);
    if(args.length){assert.deepEqual(args,['--record']);record();}
    console.log(environments().size,'HDRP projects with both Unity references');
}
