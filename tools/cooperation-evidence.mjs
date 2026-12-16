import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

const evidence=componentEvidence({
    name:'Cooperation',id:'cooperation',test:'QueuesAndSignals',checks:82,count:82,tolerance:0,
    clientDir:'UnsafeLab',testsDir:'UnsafeChecks',
    assets:['Assemblies/UnsafeLab/PolySpecs.UnsafeLab.asmdef','Assemblies/UnsafeChecks/PolySpecs.UnsafeChecks.asmdef'],
    assetDirs:['UnsafeLab','UnsafeChecks'],
    validate(q,actual,proof){
        assert(proof.diagnostics.includes('PS338'));
        assert.deepEqual(q.slice(0,12),[258,1,1,0,0,2,1,1,1,1,1,1]);
        assert.deepEqual(q.slice(37,57),[1,16,1,6,1,18,1,1,0,0,14,15,34,15,0,1,22,9,7,65]);
        assert.deepEqual(q.slice(70),[39,18,1,1,0,1,27,1,1,1,0,65]);
    }
});
export const captureCooperation=evidence.capture,verifyCooperation=evidence.verify;
