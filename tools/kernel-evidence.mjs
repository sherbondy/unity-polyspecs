import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

export const {verify:verifyKernel,capture:captureKernel}=componentEvidence({
    name:'Kernel',id:'kernel',test:'KernelDispatch',count:542,checks:138,tolerance:.00001,
    assets:['Runtime/Signals.compute'],
    validate(expected,actual,proof){
        assert(proof.methods>=12);
        assert.deepEqual(expected.slice(0,22),[1,1,1,1,8,1,1,1,1,8,1,1,1,1,4,4,1,1,1,4,1,1]);
        assert.deepEqual(expected.slice(31,35),[1.625,-15.0625,1.5,3]);
        assert.deepEqual(expected.slice(213,222),[8,5,10,1,4,7,10,13,3]);
        assert.deepEqual(expected.slice(222,240),[0,10,20,30,40,50,60,70,30,11,12,60,40,50,60,70,0,1]);
        for(let y=0;y<8;y++)for(let x=0;x<8;x++){
            const p=240+4*(8*y+x);
            assert.deepEqual(expected.slice(p,p+4),[1-y%2,+(x<y),x%2,1]);
        }
        assert.deepEqual(expected.slice(496,510),[2,2,3,.125,-2,1,7,.125,2,1,1,1,1,1]);
        assert.deepEqual(expected.slice(530),[7,.125,2,3,8,2.125,3,3,7,.125,2,3]);
    }
});
