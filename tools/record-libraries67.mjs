// Explicit import from private projects ONLY. Run after library-imports.py.
// Validate all comparisons before replacing any tracked recording.
import {readFileSync,writeFileSync,mkdirSync,existsSync,readdirSync,mkdtempSync,rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {resolve,join} from 'node:path';
import {catalog} from './package-survey.mjs';
import {clientCatalog} from './package-traces.mjs';
import {extraProjects} from './project-environments.mjs';
import {projectProbeDigest} from './project-traces.mjs';
import {librarySurvey,verifyInputs} from './packages-67.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=root+'Validation/unity67-library/';
const read=file=>JSON.parse(readFileSync(file));
const sha=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const save=(path,item)=>writeFileSync(path,JSON.stringify(item,null,2)+'\n');
const probe=name=>sha(root+'Validation/Editor/'+name+'.cs');
const labels=clientCatalog().map(test=>'pkg-'+test.id);

function record(privateRoot,temp){
    const inputs=read(output+'imports.json'),{unity,sources}=verifyInputs(inputs);
    save(temp+'imports.json',inputs);
    const lab=join(privateRoot,'.work/CompatLab/'),hdrp=join(privateRoot,'HighDefinition/.work/CompatLab/');
    const receipt=name=>join(privateRoot,'Validation/simulator/'+name+'.json');
    const environment=read(hdrp+'Builds/project-environment.json');
    environment.probeSha256=probe('ProjectEnvironment');
    const blocked={},unavailable={};
    for(const {id,name} of [...catalog(),...extraProjects]){
        const project=(id==='dnphdrp'||id==='tmp28')?hdrp:lab;
        for(const [mode,audit] of [['source','PackageAudit'],['render','PlayerAudit']]){
            const label=mode+'-'+id;
            const file=project+'Builds/'+audit+'/'+id;
            const source=sources.get(id);
            if(mode==='render'&&existsSync(file+'.unavailable')){
                assert(!existsSync(receipt(label))&&!existsSync(file+'.summary'));
                unavailable[id]=read(file+'.unavailable');
                continue;
            }
            const reference=read(file+'.play');
            assert.equal(reference.unity,unity);
            assert.equal(reference.source,source);
            const summary=read(file+'.summary'),report=read(file+'.json');
            assert.equal(summary.id,id);
            assert.equal(summary.scene,name);
            assert.equal(summary.source,source);
            assert.equal(report.unity,unity);
            assert.equal(report.packageId,'dev.polyspecs.tests.'+mode+id);
            const issues=report.issues.filter(x=>x.severity==='error');
            assert.equal(summary.errors,issues.length);
            if(issues.length){
                assert.equal(mode,'source');
                assert(!existsSync(receipt(label))&&!existsSync(receipt('render-'+id)));
                assert(!report.accepted&&!report.signatureVerified&&report.packageBytes===0);
                const errors={};
                for(const item of issues){
                    assert.match(item.code,/^PS\d{3}$/);
                    errors[item.code]=(errors[item.code]??0)+1;
                }
                blocked[id]={unity,sourceSha256:source,reportSha256:sha(file+'.json'),errors};
                break;
            }
            assert(summary.accepted&&summary.signatureVerified&&report.signatureVerified&&report.accepted);
            const proof=read(receipt(label));
            assert.equal(proof.packageSha256,report.sha256);
            assert.equal(proof.packageBytes,report.packageBytes);
            assert.equal(proof.playback.unity.sha256,sha(file+'.play'));
            if(mode==='render'){
                assert.equal(proof.playback.preparedSceneCount,report.preparedSceneCount);
                assert.equal(proof.playback.preparedSha256,summary.preparedSha256);
            }
            labels.push(label);
        }
    }
    save(temp+'references.json',{editorProbe:projectProbeDigest(),playerProbe:projectProbeDigest(true),
        buildProbe:probe('ReferenceIssue'),environment,blocked,unavailable});
    mkdirSync(temp+'simulator');
    for(const label of labels){
        const proof=read(receipt(label));
        assert.equal(proof.label,label);
        if(label.startsWith('pkg-')){
            const id=label.slice(4),trial=read(lab+'Builds/reference-'+id+'.json');
            const report=read(lab+'Builds/review-'+id+'.json');
            assert.equal(report.sha256,proof.packageSha256);
            assert(report.accepted&&report.signatureVerified);
            assert.equal(trial.unity,unity);
            const data=Buffer.from(proof.comparison.playMode,'base64');
            assert.equal(data.length,trial.observations.length*4);
            trial.observations.forEach((x,i)=>assert.equal(data.readFloatLE(i*4),Math.fround(x)));
        }
        const allowed=['label','runner','unity','mode','packageId','packageSha256','scriptSha256','packageBytes',
            'signatureVerified','meshCount','triangles','textures','nativeBytes','objects','scripts','methods',
            'diagnostics','warningCount','errors','checkpoints','usage',label.startsWith('pkg-')?'comparison':'playback'];
        if(label==='pkg-letter')allowed.push('ink');
        assert.deepEqual(Object.keys(proof).sort(),allowed.sort());
        assert(!/\/Users\/|\/home\/|Assets\/|\.work\/|Bearer |[a-zA-Z]:\\\\/.test(JSON.stringify(proof)));
        save(temp+'simulator/'+label+'.json',proof);
    }
    librarySurvey(temp);
    mkdirSync(output+'simulator',{recursive:true});
    assert(readdirSync(output+'simulator').every(name=>labels.some(label=>name===label+'.json')),
        'Remove stale evidence after review.');
    for(const name of ['references',...labels.map(label=>'simulator/'+label)]){
        writeFileSync(output+name+'.json',readFileSync(temp+name+'.json'));
    }
    console.log(labels.length,'validated recordings. Run node tools/packages-67.mjs --write to refresh the summary.');
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    assert.equal(process.argv.length,3,'Pass the parent folder of the two private projects and their Validation directory');
    const temp=mkdtempSync(join(tmpdir(),'polyspecs-library-'));
    try{record(resolve(process.argv[2]),temp+'/');}finally{rmSync(temp,{recursive:true,force:true});}
}
