import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

const evidence=componentEvidence({
    name:'Versions',id:'versions',test:'CacheVolumes',checks:64,count:88,tolerance:0,
    clientDir:'UnsafeLab',testsDir:'UnsafeChecks',
    assets:['Assemblies/UnsafeLab/PolySpecs.UnsafeLab.asmdef','Assemblies/UnsafeChecks/PolySpecs.UnsafeChecks.asmdef'],
    assetDirs:['UnsafeLab','UnsafeChecks'],
    validate(q,actual,proof){
        assert(proof.diagnostics.includes('PS355')&&proof.diagnostics.includes('PS356'));
        assert.deepEqual(q.slice(0,7),[131072,131072,131072,131072,196608,262144,524288]);
        for(let i=7;i<71;i+=8)assert.deepEqual(q.slice(i,i+8),[27,25,23,23,25,4,6,28]);
        assert.deepEqual(q.slice(71),[1,1,4321,2,0,30,5,1,30,5,2,30,5,3,1,2,2]);
    }
});
export const captureVersions=evidence.capture,verifyVersions=evidence.verify;
