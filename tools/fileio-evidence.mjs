import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

const evidence=componentEvidence({
    name:'FileIO',id:'fileio',test:'GameFiles',checks:24,count:215,tolerance:0,
    clientDir:'UnsafeLab',testsDir:'UnsafeChecks',
    assets:['Assemblies/UnsafeLab/PolySpecs.UnsafeLab.asmdef','Assemblies/UnsafeChecks/PolySpecs.UnsafeChecks.asmdef'],
    assetDirs:['UnsafeLab','UnsafeChecks'],
    validate(q){
        assert.deepEqual(q.slice(0,3),[30,30,24]);
        assert.deepEqual(q.slice(27,60),q.slice(60,93));
        assert.deepEqual(q.slice(93,105),[1,3,27,0,0,3,57,125,222,46,254,255]);
        assert.deepEqual(q.slice(-5),[10,101,110,100,10]);
        assert(q.every(v=>Number.isInteger(v)&&v>=0&&v<=255));
    }
});
export const captureFileIO=evidence.capture,verifyFileIO=evidence.verify;
