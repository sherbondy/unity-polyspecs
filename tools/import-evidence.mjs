import assert from 'node:assert/strict';
import {nativeEvidence} from './native-evidence.mjs';

const evidence=nativeEvidence({
    name:'Import',id:'imports',test:'NativeImports',count:952,checks:167,
    validate(expected){
        assert.deepEqual(expected.slice(0,11),[64143,34312,0,0,8,3928,64623,903,43513,60875,-.5625]);
        assert.deepEqual(expected.slice(366,372),[118,-9.25,60357,18,13,13]);
        assert.deepEqual(expected.slice(443,452),[-7,-5,-3,-1,1,3,5,7,803]);
        // Four UInt16 lanes for each digest word, including 64-bit outputs.
        assert(expected.slice(452).every(n=>Number.isInteger(n)&&n>=0&&n<=65535));
        assert.deepEqual(expected.slice(-8),[48052,22216,13536,59785,55652,56398,21689,21878]);
    }
},['trailmath.c','average.cpp'],39);
export const verifyImport=evidence.verify,captureImport=evidence.capture;
