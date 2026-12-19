import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

// Each record contains seven inventory actions, their counters and
// settings, then six tool actions and the count of each listener.
export const {verify:verifyShortcut,capture:captureShortcut}=componentEvidence({
    name:'Shortcut',id:'shortcut',test:'ExerciseSharedBindings',count:5440,checks:13,tolerance:2e-6,
    localBuild:true,clientDir:'BridgeChecks/Runtime',testsDir:'BridgeChecks/PlayMode',
    validate(reference,actual){
        for(const data of [reference,actual]){
            const row=i=>data.slice(i*136,(i+1)*136);
            const offsets=[0,9,18,27,36,45,54,76,85,94,103,112,121];
            for(let i=0;i<40;i++){
                const r=row(i);
                assert.deepEqual(r.slice(72,76),[i<14?1:13,i<10?2:12,Number(i<20),Number(i<30)]);
                for(const at of offsets){
                    assert([0,1,2,3].includes(r[at]));
                    for(let n=3;n<=8;n++)assert([0,1].includes(r[at+n]));
                }
                for(const at of [63,64,65,66,67,68,69,130,131,132,133,134,135]){
                    assert(Number.isSafeInteger(r[at])&&r[at]>=(i?data[(i-1)*136+at]:0));
                }
            }
            // The independent clone sees the same input. In the
            // original map only the highest priority listener gets it.
            assert.deepEqual(row(3).slice(63,68),[0,1,0,0,1]);
            assert.equal(row(11)[9+4],1);
            assert.equal(row(11)[18+4],1);
            assert.deepEqual([4,13,22,31].map(n=>row(23)[n]),[0,0,0,1]);
            assert.deepEqual([4,13,22,31].map(n=>row(32)[n]),[1,1,1,1]);
            assert.deepEqual([80,89,98,107].map(n=>row(6)[n]),[1,0,1,0]);
            for(let i=3;i<=9;i++)assert.equal(row(i)[85],1);
            assert.equal(row(10)[89],1);
            assert.deepEqual([112,116,125].map(n=>row(4)[n]),[0,1,0]);
            assert.equal(row(8)[125],1);
            assert(offsets.every(at=>row(36)[at]===0));
            assert(row(39).slice(130,136).every(n=>n>0));
        }
    }
});
