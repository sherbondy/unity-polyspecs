import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

export const {verify:verifyGraphics,capture:captureGraphics}=componentEvidence({
    name:'Graphics',id:'graphics',label:'graphicsprofile',test:'SurfaceQueries',count:1763,checks:62,tolerance:.00001,
    validate(expected,actual,proof){
        assert(proof.methods>=14);
        assert.deepEqual(expected.slice(0,11),[4,0,0,0,4,8,0,3,1,4,11]);
        assert.deepEqual(expected.slice(1225,1233),[1,1,1,1,8,57,64,48]);
        assert.deepEqual(expected.slice(1438,1461),[41,25,2,32,2,48,94,13,0,4,4,5,2,2,150673,2,1,0,1,1,1,1,1]);
        assert.equal(expected[1676],1);
        assert.deepEqual(expected.slice(1677,1684),[256,256,1,32,0,8,94]);
        for(const i of [1700,1706,1712,1718,1724,1730]){
            assert(Math.abs(Math.hypot(...expected.slice(i+3,i+6))-1)<.000001);
            assert(expected[i+2]<-89);
        }
        assert.deepEqual([expected.at(-26),expected.at(-17),expected.at(-8)],[2,3,1]);
        // Format tables, flags, descriptor fields and the XR profile must agree exactly.
        assert.deepEqual(actual.slice(0,1700),expected.slice(0,1700));
    }
});
