import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

export const {verify:verifyTransition,capture:captureTransition}=componentEvidence({
    name:'Transition',probe:'StyleTransition',id:'transition',test:'CoverLifecycle',count:21,checks:66,assets:['Runtime/Transition.uss'],tolerance:0,
    validate(expected){
        // Five IStyle reads and four USS values followed by every run, start, cancel and end.
        assert.deepEqual(expected,[1,0,1,0,1,.5,1,1,1,1,2,4,1,2,3,1,2,4,1,2,4]);
    }
});
