import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

export const {verify:verifyFramework,capture:captureFramework}=componentEvidence({
    name:'Framework',id:'framework',test:'FrameworkMethods',count:1571,checks:272,tolerance:0,
    validate(expected,actual,proof){
        assert(proof.methods>=20);
        // Low and high words are separate values. Each must be exact.
        assert(expected.every(v=>Number.isInteger(v)&&v>=0&&v<=65535));
        assert.deepEqual(expected.slice(0,10),[23797,35354,38753,57842,4,23971,13,25700,18313,35189]);
        assert.deepEqual(expected.slice(1290,1308),[137,103,16,254,222,188,171,72,159,33,18,52,86,120,154,188,15923,33438]);
        const decode=i=>expected[i]<<16|expected[i+1];
        assert.deepEqual(Array.from({length:23},(_,i)=>decode(1525+2*i)),
            [0,0,6,7,8,-42,0,4,5,6,20,21,22,66,60,77,71,88,82,-462,-417,165,154]);
    }
});
