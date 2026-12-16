import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

// Each target receives twelve casts of each kind. The Unity client
// independently checks scene, allocating and nonallocating APIs.
export const {verify:verifySweep,capture:captureSweep}=componentEvidence({
    name:'Sweep',id:'sweep',probe:'SweepGeometry',test:'SweepSurfaces',count:4032,checks:756,tolerance:.00001,
    assets:['Runtime/RaysTrial.cs'],
    validate(expected,actual,proof){
        assert(proof.nativeBytes>0);
        const hits=[11,11,11,11,11,11,11,11,11,8,9,9,11,11,11,11,11,11,10,10,10];
        for(const [group,total] of hits.entries()){
            let found=0;
            for(let i=0;i<12;i++){
                const offset=(group*12+i)*16;
                const a=expected.slice(offset,offset+16),b=actual.slice(offset,offset+16);
                assert.equal(a[0],b[0]);
                if(!a[0]){
                    assert(a.every(x=>x===0)&&b.every(x=>x===0));
                    continue;
                }
                found++;
                assert.equal(a[0],1);
                assert.deepEqual(b.slice(8,12),a.slice(8,12));
                for(const sample of [a,b]){
                    assert(sample[7]>0&&sample[7]<=10);
                    assert(Math.abs(1-Math.hypot(...sample.slice(4,7)))<.00002);
                    assert.deepEqual(sample.slice(9,12),[1,0,0]);
                    if(group>=3&&group<9)assert([0,1,2,3].includes(sample[8]));
                    else assert.equal(sample[8],-1);
                }
                for(const j of [1,4])assert(Math.hypot(...a.slice(j,j+3).map((n,k)=>n-b[k+j]))<=.00001);
            }
            assert.equal(found,total);
        }
    }
});
