import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

const evidence=componentEvidence({
    name:'Views',id:'views',probe:'MemoryViews',label:'memoryviews',test:'ArrayMemory',checks:106,count:423,tolerance:0,
    clientDir:'UnsafeLab',testsDir:'UnsafeChecks',
    assets:['Assemblies/UnsafeLab/PolySpecs.UnsafeLab.asmdef','Assemblies/UnsafeChecks/PolySpecs.UnsafeChecks.asmdef'],
    assetDirs:['UnsafeLab','UnsafeChecks'],
    validate(q){
        for(let i=0;i<14;i++){
            assert.equal(q[i*2],102+i*8);
            assert.equal(q[i*2+1],i===3?-7.75:-3.5-i*.5);
        }
        assert.deepEqual(q.slice(108,115),[203,203,0,3,48896,209,0]);
        assert.deepEqual(q.slice(121,131),[43,0,0,0,0,0,160,191,210,4]);
        assert.deepEqual(q.slice(241,259),Array.from({length:18},(_,i)=>771+i));
        const raw=Array.from({length:64},(_,i)=>(i*7+31)&255);
        assert.deepEqual(q.slice(-128,-64),raw);
        raw.fill(49,4,16);raw.splice(8,4,97,98,99,100);
        assert.deepEqual(q.slice(-64),raw);
    }
});
export const captureViews=evidence.capture,verifyViews=evidence.verify;
