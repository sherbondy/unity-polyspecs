import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

const expected=[
    3,2,4,         // explicit iterator and its nested gate
    2,1,0,92,2,1,0,// boxed iterator before and after Reset
    4,4,5,9,12,    // name, argument and running score
    90,91,3,       // parameterless factory, then three cancellations
    4,4,           // only the directly scheduled iterator completed
    3,4,3,4,2,12   // two predicate pairs, timeout callbacks and score
];
const lifeline=componentEvidence({
    name:'Lifeline',id:'lifeline',test:'IteratorContracts',count:26,checks:18,tolerance:0,localBuild:true,
    clientDir:'AddressLab',testsDir:'AddressTests',
    assets:['Runtime/PolySpecs.AddressLab.asmdef','PlayMode/PolySpecs.AddressTests.asmdef'],
    assetDirs:['AddressLab','AddressTests'],
    validate(reference,simulator,proof){
        assert.equal(proof.unity,'6000.7.1f1');
        assert.deepEqual(reference,expected);
        assert.deepEqual(simulator,expected);
    }
});
export const verifyLifeline=lifeline.verify;
export const captureLifeline=lifeline.capture;
