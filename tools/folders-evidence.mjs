import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

const evidence=componentEvidence({
    name:'Folders',id:'folders',test:'FileTree',checks:32,count:653,tolerance:0,
    clientDir:'UnsafeLab',testsDir:'UnsafeChecks',
    assets:['Assemblies/UnsafeLab/PolySpecs.UnsafeLab.asmdef','Assemblies/UnsafeChecks/PolySpecs.UnsafeChecks.asmdef'],
    assetDirs:['UnsafeLab','UnsafeChecks'],
    validate(q,actual,proof){
        assert(proof.diagnostics.includes('PS356'));
        assert.deepEqual(q.slice(0,8),[47,47,47,58,0,47,0,0]);
        assert.deepEqual(q.slice(-17),[10,114,101,97,100,109,101,46,116,120,116,4,46,116,120,116,1]);
    }
});
export const captureFolders=evidence.capture,verifyFolders=evidence.verify;
