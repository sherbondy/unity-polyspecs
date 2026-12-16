import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

export const {verify:verifyMetadata,capture:captureMetadata}=componentEvidence({
    name:'Metadata',id:'metadata',test:'RuntimeMetadata',count:224,checks:49,tolerance:0,
    validate(expected,actual,proof){
        assert(proof.methods>=19);
        const text=at=>String.fromCharCode(...expected.slice(at+1,at+1+expected[at]));
        assert.deepEqual(expected.slice(26,34),[0,1,2,3,128,1,9,-4]);
        assert.equal(text(113),'Low, High');
        assert.equal(text(123),'8000000000000001');
        assert.equal(text(140),'9223372036854775809');
        assert.deepEqual(expected.slice(206,208),[39,7]);
        assert.equal(text(208),'entry');
        assert.equal(text(216),'base');
        assert.equal(expected.at(-1),20);
    }
});
