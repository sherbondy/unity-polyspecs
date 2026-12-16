import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

const evidence=componentEvidence({
    name:'Hashing',id:'hashing',test:'SpookyHash',checks:177,count:3264,tolerance:0,
    clientDir:'UnsafeLab',testsDir:'UnsafeChecks',
    assets:['Assemblies/UnsafeLab/PolySpecs.UnsafeLab.asmdef','Assemblies/UnsafeChecks/PolySpecs.UnsafeChecks.asmdef'],
    assetDirs:['UnsafeLab','UnsafeChecks'],
    validate(q,actual,proof){
        assert(proof.nativeBytes>=64000);
        const hex=i=>String.fromCharCode(...q.slice(34*i,34*i+32));
        assert.equal(hex(0),'04030201443322118877665598badcfe');
        assert.equal(hex(1),'08070605040302018877665544332211');
        assert.equal(hex(21),'2d6e582c3fcfb4b8f3c16650a75dc37b');
        for(let i=0;i<96;i++)assert.match(hex(i),/^[0-9a-f]{32}$/);
    }
});
export const captureHashing=evidence.capture,verifyHashing=evidence.verify;
