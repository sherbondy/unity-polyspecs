import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

export const {verify:verifyLayout,capture:captureLayout}=componentEvidence({
    name:'Layout',id:'layouts',probe:'LayoutGroups',label:'layoutgroups',test:'MeasureAndArrange',count:466,checks:45,
    validate(expected,actual,proof){
        assert(proof.methods>=20);
        // Straddle the 65,535 array literal boundary. Check sibling order,
        // self controllers before groups, the reverse sibling pass and the
        // positions of both children after the last queued update.
        assert.deepEqual(expected.slice(0,9),[69,76,83,90,97,21,28,35,42]);
        assert.deepEqual(expected.slice(9,17),[101,102,200,201,301,302,400,401]);
        assert.deepEqual(expected.slice(58,66),[102,101,200,201,302,301,400,401]);
        assert.deepEqual(expected.slice(-20,-16),[43,-21.5,86,43]);
        assert.deepEqual(expected.slice(-10,-6),[45,-69.5,90,45]);
    }
});
