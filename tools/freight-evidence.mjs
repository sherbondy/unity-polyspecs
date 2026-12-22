import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

const evidence=componentEvidence({
    name:'Freight',id:'freight',label:'replay-freight',application:'freight',test:'HttpBundles',checks:82,count:110,tolerance:0,
    clientDir:'UnsafeLab',testsDir:'UnsafeChecks',localBuild:true,
    assets:['Assemblies/UnsafeLab/PolySpecs.UnsafeLab.asmdef','Assemblies/UnsafeChecks/PolySpecs.UnsafeChecks.asmdef'],
    assetDirs:['UnsafeLab','UnsafeChecks'],
    validate(q,actual,proof){
        assert.deepEqual(proof.transport,transport());
        assert(proof.nativeBytes>=64000);
        assert.deepEqual(q.slice(0,55),q.slice(55));
        for(let i=0;i<5;i++)assert.deepEqual(q.slice(i*11,i*11+11),[i,1,16,8,71,184,213,255,262273,128,139]);
    }
});
export const verifyFreight=evidence.verify;
function transport(){
    const sources=['tools/bundle-server.mjs','tools/http-lab.mjs',
        'Playground/Packages/com.polyspecs.bridge/Tools~/http-adapter.mjs','Validation/simulator/bundle.json'];
    return Object.fromEntries(sources.map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')]));
}
export function captureFreight(lines,proof,folder){
    const doc=JSON.parse(readFileSync(join(folder,'../scene.json')));
    assert.equal(doc.webOrigins.length,2);
    for(const origin of doc.webOrigins)assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
    assert.equal(new Set(doc.webOrigins).size,2);
    assert.deepEqual(doc.webAdapterOrigins,[doc.webOrigins[1]]);
    assert(!doc.streamFiles?.some(([name])=>name.startsWith('ArchiveCheck/')));
    proof.transport=transport();
    evidence.capture(lines,proof,folder);
}
