import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

export const {verify:verifyVolume,capture:captureVolume}=componentEvidence({
    name:'Volume',id:'volume',probe:'TexelVolumes',label:'texelvolumes',test:'VolumeTransfer',count:333,checks:93,tolerance:0,
    assets:['Runtime/Signals.compute'],
    validate(expected,actual,proof){
        assert(proof.diagnostics.includes('PS347'));
        assert.deepEqual(expected.slice(0,12),[4,3,3,3,1,2,0,1,3,5,52,52]);
        // Same shader sampling a GPU-only volume, a readable volume, and
        // a CPU change that has not been applied.
        for(const base of [140,172])assert.deepEqual(expected.slice(108,140),expected.slice(base,base+32));
        assert.deepEqual(expected.slice(204,208),[-2,4.5,6,3]);
        assert.deepEqual(expected.slice(236,248),[63,126,29.5,1,5.25,10,.5,1,4,0,22,1]);
        assert.deepEqual(expected.slice(-21),[8,1,2,1,8,1,5,1,8,1,8,1,8,1,11,1,5,4,3,2,4]);
    }
});
