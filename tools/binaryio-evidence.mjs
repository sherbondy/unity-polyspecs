import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

const evidence=componentEvidence({
    name:'BinaryIO',id:'binaryio',test:'PortableData',checks:28,count:424,tolerance:0,
    clientDir:'UnsafeLab',testsDir:'UnsafeChecks',
    assets:['Assemblies/UnsafeLab/PolySpecs.UnsafeLab.asmdef','Assemblies/UnsafeChecks/PolySpecs.UnsafeChecks.asmdef'],
    assetDirs:['UnsafeLab','UnsafeChecks'],
    validate(q){
        assert.deepEqual(q.slice(0,10),[512,371,1,191,235,186,253,176,175,255]);
        assert.deepEqual(q.slice(371,375),[5,6,371,70]);
        assert.deepEqual(q.slice(375,392),[0,191,76,186,253,176,175,255,0,0,191,17,66,13,176,175,255]);
        assert.deepEqual(q.slice(392,408),q.slice(408));
    }
});
export const captureBinaryIO=evidence.capture,verifyBinaryIO=evidence.verify;
