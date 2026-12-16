import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

export const {verify:verifyOrdering,capture:captureOrdering}=componentEvidence({
    name:'Ordering',id:'ordering',test:'OrderArrays',count:417,checks:323,tolerance:0,
    validate(expected,actual,proof){
        assert(proof.methods>=25);
        let at=0;
        for(const count of [0,1,2,3,15,16,17,31,80,127]){
            const sequence=expected.slice(at,at+count);
            const keys=sequence.map(i=>(i*11+3)%8);
            assert.deepEqual(keys,[...keys].sort((a,b)=>a-b));
            assert.deepEqual([...sequence].sort((a,b)=>a-b),Array.from({length:count},(_,i)=>i));
            at+=count;
            if(count>16){
                assert.equal(keys[expected[at]],4);
                assert.equal(expected[at+1],keys.indexOf(4));
                assert.equal(expected[at+2],keys.lastIndexOf(4));
                at+=4;
            }
        }
        assert.equal(at,308);
        assert.deepEqual(expected.slice(308,321),[99,14,7,35,15,2,9,3,4,27,-5,7,-10]);
        assert.deepEqual(expected.slice(-11),[6,9,6,6,16,14,12,10,8,18,20]);
    }
});
