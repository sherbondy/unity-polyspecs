import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

export const {verify:verifyScale,capture:captureScale}=componentEvidence({
    name:'Scale',id:'scale',test:'HierarchyTransforms',count:3156,checks:384,tolerance:.00001,
    validate(expected,actual){
        let reflected=0,sheared=0;
        for(let i=0;i<48;i++){
            const k=i*59;
            // Transform position, rotation and signed scale, forward and
            // inverse matrices and Matrix4x4.lossyScale are binary32 data.
            assert.deepEqual(actual.slice(k,k+37),expected.slice(k,k+37));
            if(expected[k+34]<0)reflected++;
            if(Math.abs(Math.abs(expected[k])-Math.abs(expected[k+34]))>.001)sheared++;
            for(const a of [expected,actual]){
                assert(Math.abs(Math.hypot(...a.slice(k+37,k+41))-1)<1e-5);
                for(const j of [41,47,53]){
                    for(let m=0;m<3;m++)assert(Math.abs(a[k+j+m]-a[k+41+m])<1e-5);
                    assert(a.slice(k+j+3,k+j+6).every(x=>x>0));
                }
            }
        }
        assert.equal(reflected,24);
        assert(sheared>30);
        // Three samples at each possible depth of a singular scale.
        assert.deepEqual(actual.slice(48*59),expected.slice(48*59));
    }
});
