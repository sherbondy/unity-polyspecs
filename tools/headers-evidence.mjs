import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

const evidence=componentEvidence({
    name:'Headers',id:'headers',test:'TransferRules',checks:78,count:309,tolerance:0,
    clientDir:'UnsafeLab',testsDir:'UnsafeChecks',
    assets:['Assemblies/UnsafeLab/PolySpecs.UnsafeLab.asmdef','Assemblies/UnsafeChecks/PolySpecs.UnsafeChecks.asmdef'],
    assetDirs:['UnsafeLab','UnsafeChecks'],
    validate(q,actual,proof){
        assert.deepEqual(q.slice(0,17),[2,2,2,2,2,3,3,3,3,3,3,3,-1,-1,0,1,32]);
        const locked=[3,3,3,3,3,2,3,3,3,3,3,3];
        assert.deepEqual(q.slice(-29),[...locked,4,107,101,101,112,...locked]);
        assert(proof.usage.entered>1&&proof.usage.reached>20);
    }
});
export const captureHeaders=evidence.capture,verifyHeaders=evidence.verify;
