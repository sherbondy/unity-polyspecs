import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

export const {verify:verifyAffine,capture:captureAffine}=componentEvidence({
    name:'Affine',id:'affine',test:'TransformHierarchy',count:4896,checks:240,tolerance:1e-6,
    validate(reference,actual){
        for(const values of [reference,actual])for(let i=0;i<48;i++){
            const k=i*102;
            for(const offset of [0,4,8,12,16,20,24,31,35,42,67,74])
                assert(Math.abs(1-Math.hypot(...values.slice(k+offset,k+offset+4)))<.000002);
            assert.deepEqual(values.slice(k+39,k+42),values.slice(k+46,k+49));
            for(const offset of [93,96,99])
                assert(Math.abs(1-Math.hypot(...values.slice(k+offset,k+offset+3)))<.000002);
        }
    }
});
