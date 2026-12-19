// Recheck the focused signed 2D packs independently of the complete 94-scene
// series. Use the same source hashes, input order and frame-budget rules.
import assert from 'node:assert/strict';
import {readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,dirname,basename} from 'node:path';
import {pathToFileURL} from 'node:url';
import {editorOf} from './unity-version.mjs';
import {requireSimulation} from './simulator-receipt.mjs';
import {verifiedPhysics} from './route-evidence.mjs';

const packs=[1,2,7];
const labels=packs.map(i=>'physics-'+String(i).padStart(2,'0'));
const filename='Validation/planar-simulator.json';
const json=path=>JSON.parse(readFileSync(path,'utf8'));
const digest=path=>createHash('sha256').update(readFileSync(path)).digest('hex');

export function verifyPlanarReplays(runs=json(filename)){
    const sources=Object.fromEntries(['Editor/DynamicsBundles.cs','Interop/DynamicsTrace.js']
        .map(file=>[file,digest('Validation/'+file)]));
    assert.deepEqual(runs.map(r=>r.label),labels);
    assert.equal(new Set(runs.map(r=>r.packageSha256)).size,runs.length);
    const samples=[],groups=[];
    let steps=0;
    for(const [i,run] of runs.entries()){
        const label=labels[i];
        requireSimulation(run,label,'dev.polyspecs.dynamics'+packs[i]);
        assert.equal(run.unity,editorOf());
        assert.equal(run.warningCount,0);
        assert(run.nativeBytes>0);
        const baseline=json('Validation/simulator/'+label+'.json');
        const scenes=Object.keys(baseline.comparison.sections);
        assert.equal(scenes.length,8);
        assert.deepEqual(run.comparison.sources,sources);
        assert.deepEqual(run.checkpoints.slice(-2),baseline.checkpoints.slice(-2));
        const {native,reports,summary}=verifiedPhysics(run.comparison,scenes);
        steps+=native;
        samples.push(...Object.values(reports));
        groups.push({label,fps:summary.fps,p95:summary.frameMs.p95,steps:native});
    }
    return {groups,steps,scenes:samples.length,rate:samples.filter(r=>r.meetsRate).length,
        p95:samples.filter(r=>r.meetsP95).length,both:samples.filter(r=>r.meetsRate&&r.meetsP95).length};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    if(process.argv[2]==='--write'){
        const folder=resolve(process.argv[3]),captures=resolve(process.argv[4]);
        assert.equal(dirname(folder),resolve('.work/Unity67/Dynamics/Builds'));
        assert.equal(folder,realpathSync(folder));
        assert(/^Dynamics-[a-f0-9]{32}$/.test(basename(folder)));
        const batches=json(resolve(folder,'batches.json'));
        const runs=labels.map(label=>{
            const group=batches.find(r=>r.label===label);
            assert(group.accepted&&group.signature&&group.scenes===8);
            const test=resolve(folder,label);
            const r=json(resolve(captures,label+'.json'));
            assert.equal(r.packageSha256,digest(resolve(test,'PolySpecs.spk')));
            assert.equal(r.scriptSha256,digest(resolve(test,'Project/Assets/Bridge.js')));
            assert.equal(r.packageBytes,group.bytes);
            return r;
        });
        verifyPlanarReplays(runs);
        writeFileSync(filename,JSON.stringify(runs,null,2)+'\n');
    }
    console.log(JSON.stringify(verifyPlanarReplays()));
}
