import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

const evidence=componentEvidence({
    name:'Tuples',id:'tuples',test:'NestedTuples',checks:37,count:434,tolerance:0,
    clientDir:'UnsafeLab',testsDir:'UnsafeChecks',
    assets:['Assemblies/UnsafeLab/PolySpecs.UnsafeLab.asmdef','Assemblies/UnsafeChecks/PolySpecs.UnsafeChecks.asmdef'],
    assetDirs:['UnsafeLab','UnsafeChecks'],
    validate(q,actual,proof){
        assert.equal(q[0],15);
        assert.equal(String.fromCharCode(...q.slice(115,134)),'(sky, (3, 5), True)');
        assert.equal(q[114],19);
    }
});
export const captureTuples=evidence.capture,verifyTuples=evidence.verify;
