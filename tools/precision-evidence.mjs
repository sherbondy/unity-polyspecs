import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

export const {verify:verifyPrecision,capture:capturePrecision}=componentEvidence({
    name:'Precision',id:'precision',probe:'Interpolation',label:'interpolation',test:'FloatStorage',count:2944,checks:832,tolerance:0,
    validate(expected){
        assert.deepEqual(expected.slice(0,4),[-.545769989490509,8.150339126586914,1.199155330657959,2.2530555725097656]);
        assert.deepEqual(expected.slice(-2),[.8551464676856995,.20900681614875793]);
        for(let i=0;i<64;i++){
            const row=expected.slice(i*46,(i+1)*46);
            assert(Math.abs(Math.hypot(...row.slice(33,37))-1)<1e-6);
            assert(Math.max(...row.slice(24,33).map(Math.abs))>1);
        }
    }
});
