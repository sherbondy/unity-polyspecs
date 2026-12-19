// Current installed-library comparisons. Keep the 84-scene catalog fixed.
// Both lanes contain the full denominator, including missing references.
// HDRP damage numbers and scripted clients are additional tests.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {catalog,referenceFailure,sceneResult} from './package-survey.mjs';
import {extraProjects,verifyEnvironment} from './project-environments.mjs';
import {clientCatalog,compareTrace} from './package-traces.mjs';
import {projectProbeDigest} from './project-traces.mjs';
import {matchingEditor,matchingPipeline} from './unity-version.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const directory=root+'Validation/unity67-library/';
const read=file=>JSON.parse(readFileSync(file));
const digest=data=>createHash('sha256').update(data).digest('hex');
const hash=file=>digest(readFileSync(file));
const sha=/^[a-f0-9]{64}$/;
const labs=['primary','hdrp'];
const pipeline=id=>id==='dnphdrp'||id==='tmp28'?'hdrp':'primary';
const entries=[...catalog(),...extraProjects];
const sorted=x=>Object.keys(x).sort();

export function verifyInputs(inputs){
    const files=['tools/library-imports.py','tools/verify-sample-import.py'];
    assert.equal(inputs.verifier,digest(Buffer.concat(files.map(f=>readFileSync(root+f)))));
    const unity=matchingEditor(labs.map(id=>inputs[id]));
    assert.match(unity,/^6000\.7\.\d+f\d+$/);
    matchingPipeline(unity,labs.map(id=>inputs[id].version));
    const primary=inputs.primary.packages;
    assert.deepEqual(sorted(primary),['DOTween','Damage Numbers Pro','Final IK','TextMesh Pro','UniTask'].sort());
    assert.deepEqual(sorted(inputs.hdrp.packages),['Damage Numbers Pro','TextMesh Pro']);
    const tasks=primary.UniTask;
    assert.equal(tasks.commit,'2e993ff18f28c931602a07292df0b0804eebef99');
    assert.match(tasks.treeSha256,sha);
    assert.equal(tasks.files,357);
    assert.equal(tasks.version,'2.5.11');
    assert(tasks.scripts>0);
    const sources=new Map();
    for(const lab of labs){
        const prefix='com.unity.render-pipelines.';
        assert.equal(inputs[lab].pipeline,prefix+(lab==='primary'?'universal':'high-definition'));
        const items=inputs[lab].packages;
        const text=items['TextMesh Pro'].package;
        assert.deepEqual(text,primary['TextMesh Pro'].package);
        assert.equal(text.version,'2.7.0');
        assert.match(text.treeSha256,sha);
        assert(text.scripts>0&&text.files>=text.scripts);
        for(const [name,result] of Object.entries(items)){
            if(name==='UniTask')continue;
            assert.equal(result.archives.length,name==='TextMesh Pro'?2:1);
            assert.deepEqual(result.archives,primary[name].archives);
            result.archives.forEach(h=>assert.match(h,sha));
            assert.match(result.installedSha256,sha);
            assert(result.retiredEditorFiles===0||name==='DOTween'&&result.retiredEditorFiles===3);
            let changed=0;
            for(const [suffix,count] of Object.entries(result.changed)){
                assert(suffix==='.mat'||name==='TextMesh Pro'&&suffix==='.asset');
                assert(Number.isInteger(count)&&count>0);
                changed+=count;
            }
            assert.equal(result.files,result.exact+changed+result.retiredEditorFiles);
            const counts=result.matched;
            assert(counts['.cs']>0&&result.exact>=Object.values(counts).reduce((a,b)=>a+b,0));
            assert.deepEqual(counts,primary[name].matched);
            const expected=entries.filter(t=>t.library===name&&(lab==='primary'||pipeline(t.id)===lab));
            assert.deepEqual(sorted(result.scenes),expected.map(e=>e.id).sort());
            for(const {id} of expected){
                const source=result.scenes[id];
                assert.match(source,sha);
                if(lab==='primary')sources.set(id,source);
                else assert.equal(sources.get(id),source,'HDRP scene changed '+id);
            }
        }
    }
    assert.equal(sources.size,85);
    return {unity,sources};
}

export function gameScenes(lab,sources,unavailable){
    assert(labs.includes(lab));
    const game=entries.filter(e=>pipeline(e.id)===lab&&!Object.hasOwn(unavailable,e.id));
    const rows=game.map(e=>e.id+'|'+sources.get(e.id));
    return {preparedSceneCount:rows.length,preparedSha256:digest(rows.join('\n'))};
}

export function results(rows){
    const matched=rows.filter(e=>e.matched).length;
    const ran=rows.filter(e=>e.frames).length,blocked=rows.filter(e=>e.blocked).length;
    const unavailable=rows.filter(e=>e.unavailable).length;
    assert.equal(ran+blocked+unavailable,rows.length);
    assert(rows.length>0&&matched<=ran);
    return {matched,total:rows.length,percent:Math.round(matched*1000/rows.length)/10,ran,blocked,unavailable,
        motion:rows.filter(e=>e.motionMatched).length,geometry:rows.filter(e=>e.meshesMatched).length,
        different:rows.filter(e=>e.frames&&!e.matched).map(e=>e.id)};
}

export function librarySurvey(base=directory){
    const raw=base+'simulator/',file=label=>raw+label+'.json';
    const inputs=read(base+'imports.json'),{unity,sources}=verifyInputs(inputs);
    const manifest=read(base+'references.json');
    const {blocked,unavailable,environment}=manifest;
    assert.equal(manifest.editorProbe,projectProbeDigest());
    assert.equal(manifest.playerProbe,projectProbeDigest(true));
    assert.equal(manifest.buildProbe,hash(root+'Validation/Editor/ReferenceIssue.cs'));
    assert.equal(environment.unity,unity);
    assert.equal(environment.version,inputs.hdrp.version);
    const hdr=verifyEnvironment(environment,name=>read(base+name.slice('Validation/'.length)));
    const games=Object.fromEntries(labs.map(lab=>[lab,gameScenes(lab,sources,unavailable)]));
    const labels=[],packages=new Set();
    const load=label=>{
        const record=read(file(label));
        assert.equal(record.label,label);
        assert.equal(record.unity,unity);
        assert(!packages.has(record.packageSha256),'Duplicate Lens package '+label);
        packages.add(record.packageSha256);
        labels.push(label+'.json');
        return record;
    };
    for(const [id,x] of Object.entries(blocked)){
        assert.equal(x.unity,unity);
        assert.equal(x.sourceSha256,sources.get(id));
        assert.match(x.reportSha256,sha);
        assert(Object.keys(x.errors).length>0);
        for(const [code,count] of Object.entries(x.errors)){
            assert.match(code,/^PS\d{3}$/);assert(Number.isSafeInteger(count)&&count>0);
        }
        assert(!Object.hasOwn(unavailable,id));
    }
    for(const [id,x] of Object.entries(unavailable))referenceFailure(x,id,sources.get(id),unity);
    const version=read(root+'Playground/Packages/com.polyspecs.bridge/package.json').version;
    const result={schema:3,version,unity,inputs:hash(base+'imports.json'),references:hash(base+'references.json'),games};
    for(const [lane,prefix] of [['editor','source'],['player','render']]){
        const rows=entries.map(row=>{
            const {id}=row,sourceSha256=sources.get(id);
            const entry={...row,...hdr.get(id)};
            if(Object.hasOwn(blocked,id))return {...entry,matched:false,sourceSha256,blocked:blocked[id].errors};
            if(lane==='player'&&Object.hasOwn(unavailable,id))
                return {...entry,matched:false,sourceSha256,unavailable:referenceFailure(unavailable[id],id,sourceSha256,unity)};
            const proof=load(prefix+'-'+id),t=proof.playback;
            assert.equal(t.sourceSha256,sourceSha256,'Source changed in '+proof.label);
            if(lane==='player'){
                const expected=games[pipeline(id)];
                assert.equal(t.preparedSceneCount,expected.preparedSceneCount);
                assert.equal(t.preparedSha256,expected.preparedSha256,'Player scene order or sources differ');
            }
            return sceneResult(entry,proof,prefix,file(proof.label));
        });
        const fixed=rows.slice(0,catalog().length);
        const groups=Array.from(new Set(fixed.map(e=>e.library)),library=>
            ({library,...results(fixed.filter(e=>e.library===library))}));
        result[lane]={totals:results(fixed),groups,rows:fixed,supplement:rows.slice(fixed.length)};
    }
    result.clients=clientCatalog().map(test=>{
        const trial=load('pkg-'+test.id),metrics=compareTrace(test.id,trial);
        assert.deepEqual(metrics,trial.comparison.metrics);
        const {dependencyMethods}=trial.comparison;
        return {...test,dependencyMethods,metrics,bytes:trial.packageBytes,receipt:hash(file(trial.label))};
    });
    result.focused={clients:result.clients.length,checks:result.clients.reduce((a,r)=>a+r.checks,0),
        observations:result.clients.reduce((a,r)=>a+r.count,0)};
    assert.deepEqual(readdirSync(raw).sort(),labels.sort(),'Unexpected or missing evidence');
    return result;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    const args=process.argv.slice(2);
    const report=librarySurvey(),filename=directory+'results.json';
    if(args.length){
        assert.deepEqual(args,['--write']);
        writeFileSync(filename,JSON.stringify(report,null,2)+'\n');
    }else assert.deepEqual(read(filename),report,'Review the changed library captures');
    for(const lane of ['editor','player']){
        const {matched,total,percent}=report[lane].totals;
        console.log(report.unity,lane,matched+'/'+total,percent+'%');
        console.table(report[lane].groups);
    }
}
