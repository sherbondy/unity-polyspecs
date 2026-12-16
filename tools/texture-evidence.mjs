import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

export const {verify:verifyTexture,capture:captureTexture}=componentEvidence({
    name:'Texture',id:'texels',test:'CpuTextures',count:649,checks:41,
    validate(expected,actual,proof,count){
        assert(proof.meshCount>0&&proof.methods>=8);
        // Every tested layout contributes raw bytes, two floating samples
        // and a bulk Color32 result. Verify structure before numeric equality.
        assert.deepEqual(expected.slice(0,3),[2732,683,512]);
        const formats=[1,2,3,4,5,7,9,13,14,15,16,17,18,19,20,22,62,63,72,73,74];
        let offset=144;
        for(const id of formats){
            assert.equal(expected[offset],id);
            const n=expected[offset+2];
            assert(n>=2&&n<=32&&Number.isInteger(n));
            const first=offset+3;
            for(const sample of [expected,actual]){
                const values=sample.slice(first,first+n);
                assert(values.every(x=>Number.isInteger(x)&&x>=0&&x<=255)&&new Set(values).size>1);
            }
            offset+=n+15;
        }
        assert.equal(offset,count-8);
    }
});
