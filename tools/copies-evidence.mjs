import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

export const {verify:verifyCopies,capture:captureCopies}=componentEvidence({
    name:'Copies',id:'copies',test:'HierarchyCopies',count:1220,checks:154,tolerance:.00001,
    validate(expected,actual){
        for(const a of [expected,actual]){
            // 12 sync variants followed by 4 pairs of reparent operations.
            for(let i=0;i<12;i++)assert.deepEqual(a.slice(i*24,i*24+4),[13,0,1,0]);
            assert.deepEqual(a.slice(448,452),[3.25,0,Math.fround(.9),0]);
            // Source, positions and rotations were all mutated while this
            // request was paused. Verify its data predates those writes.
            for(let i=0;i<5;i++){
                const start=452+i*24;
                assert.deepEqual(a.slice(start,start+4),[13,0,1,0]);
                assert.deepEqual(a.slice(start+14,start+17),i%2?[1,3,5]:[2,1,4]);
            }
            assert.deepEqual(a.slice(572,574),[2,28]);
            // Every other async overload observes the updated template.
            let k=574;
            for(const total of [1,1,1,1,2,2,2,2,2,2,2,2,1,2,1,2]){
                assert.equal(a[k++],total);
                for(let i=0;i<total;i++,k+=24)assert.deepEqual(a.slice(k,k+4),[75,1,0,0]);
            }
            assert.deepEqual(a.slice(k),[1,1,-1,1,1,-1]);
        }
    }
});
