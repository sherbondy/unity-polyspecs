import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

// Fixed 7 x 36 authored rays, one mask per shape. All misses are part
// of the comparison. A hit carries 23 more floats, including both UV sets
// before and after editing the barycentric coordinates.
export const {verify:verifyRays,capture:captureRays}=componentEvidence({
    name:'Rays',id:'rays',label:'raysurfaces',test:'CastSurfaces',count:4852,checks:1415,tolerance:.00002,
    validate(reference,actual,proof){
        assert(proof.nativeBytes>0);
        let index=0;
        for(const [group,expected] of [31,32,32,15,36,35,19].entries()){
            let hits=0;
            for(let i=0;i<36;i++){
                assert(reference[index]===0||reference[index]===1);
                assert.equal(reference[index],actual[index]);
                if(!reference[index++])continue;
                hits++;
                for(const values of [reference,actual]){
                    const sample=values.slice(index,index+23);
                    assert(sample[6]>0&&sample[6]<=20);
                    assert(Math.abs(1-Math.hypot(...sample.slice(3,6)))<.000025);
                    assert.equal(sample[7],reference[index+7]);
                    if(group===1||group===2)assert([0,1,2,3].includes(sample[7]));
                    else assert.equal(sample[7],-1);
                    assert(Math.abs(1-sample[8]-sample[9]-sample[10])<1e-6);
                    assert(Math.abs(sample[15]-.59)<1e-6);
                    assert(Math.abs(sample[16]-.16)<1e-6);
                    assert(Math.abs(sample[17]-.25)<1e-6);
                    if(group===0)assert.deepEqual(sample.slice(11,15),sample.slice(18,22));
                    if(group===1||group===2)assert.notDeepEqual(sample.slice(11,15),sample.slice(18,22));
                }
                index+=23;
            }
            assert.equal(hits,expected);
        }
        assert.equal(index,reference.length);
    }
});
