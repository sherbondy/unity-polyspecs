import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

export const {verify:verifyMask,capture:captureMask}=componentEvidence({
    name:'Mask',id:'masks',test:'ClippingAndEvents',count:217,checks:70,
    validate(expected,actual,proof){
        assert(proof.meshCount>0&&proof.methods>10);
        // The 16 viewport positions include both crossing directions and
        // a mesh kept by the renderer after it leaves the clip again.
        assert.deepEqual(expected.slice(12,18),[1,5,7,1,1,0]);
        assert(new Set(expected.slice(15,98)).has(4));
        assert.deepEqual(expected.slice(120,126),[5,7,5,7,6,2]);
        assert(new Set(expected.slice(124,208)).size>=18);
        assert.deepEqual(expected.slice(-2),[5,7]);
    }
});
