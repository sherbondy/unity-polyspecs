// A bounded, renderer-free throughput probe. Both backends run the same
// Unity export, in fresh worlds, alternating order for each paired trial.
// Include the first tick in total time and also report it separately.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {root,fromProject} from './runtime.mjs';
import {nativePlanar,driverPath} from './planar-host.mjs';
import {capture,local,json,hash,pin,project} from './mechanism-lab.mjs';
import {matchingEditor,editorOf} from './unity-version.mjs';
import {summarizePlanar} from './planar-stats.mjs';

assert(process.execArgv.includes('--jitless'),'Use node --jitless for both paths.');
const scene='Stress_SpawnPyramid',folder=local('Dynamics','behaviours');
const item=capture(folder).find(row=>row.name===scene);
assert.equal(item.status,'compiled');
assert.equal(item.missing,0);
const source=resolve(folder,scene),path=resolve(source,'Project');
const unity=matchingEditor([json(resolve(source,'report.json'))],editorOf());
const {openPlanar}=nativePlanar();
function trial(backend){
    const app=fromProject(path,backend==='native'?{openPlanar}:{});
    const s=app.state;
    assert(s.doc.world2D.nativeStep,'Re-export DynamicsTrials.cs with Accelerated physics');
    const digest=createHash('sha256');
    const times=[],steps=[];
    for(let i=0;i<10;i++){
        const t=performance.now();
        app.tick(1,1/30);
        times.push(+((performance.now()-t).toFixed(4)));
        const counters=s.physics.planar.steps;
        steps.push(counters[backend]);
        assert.equal(counters[backend==='native'?'script':'native'],0);
        const body=[];
        for(const n of s.physical){
            if(n.dead||!s.active(n)||!n.body?.d2||n.body.bodyType!==0)continue;
            const w=s.world(n),b=n.body;
            const row=[w.p.x,w.p.y,w.q.z,w.q.w,b.velocity.x,b.velocity.y,b.angular.z];
            assert(row.every(Number.isFinite));
            body.push(row);
        }
        assert.equal(body.length,820);
        digest.update(JSON.stringify(body));
    }
    assert.equal(s.exceptionCount||0,0);
    assert.deepEqual(app.logs,[]);
    return {times,steps,digest:digest.digest('hex')};
}
const pairs=[];
for(let i=0;i<5;i++){
    const pair={};
    for(const name of i%2?['native','script']:['script','native'])pair[name]=trial(name);
    pairs.push(pair);
}
const data={
    scope:'Desktop CPU only. Five fresh pairs of 10 updates at 1/30 s with 820 dynamic bodies. Timed from entry through return of tick, including spawn on the first tick. Excludes load, validation, rendering, Simulator and device.',
    project,pin,scene,unity,node:process.version,platform:process.platform,arch:process.arch,
    script:hash(resolve(path,'Assets/Bridge.js')),driver:hash(driverPath),
    pairs,summary:summarizePlanar(pairs)
};
if(process.argv.includes('--write'))writeFileSync(resolve(root,'Validation/Fixtures/physics-rate.json'),JSON.stringify(data,null,2)+'\n');
console.log(JSON.stringify(data.summary,null,2));
