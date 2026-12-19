import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

// Six conditions and 108 observations per signed scale pair. Every
// three-bit mask and its parent are covered, including two reflections.
export const {verify:verifyPoseChain,capture:capturePoseChain}=componentEvidence({
    name:'PoseChain',id:'posechain',test:'MirroredHierarchies',count:6912,checks:384,tolerance:1e-5,
    localBuild:true,clientDir:'BridgeChecks/Runtime',testsDir:'BridgeChecks/PlayMode',
    validate(reference,actual){
        for(const values of [reference,actual]){
            let split=0;
            const unique=new Set();
            for(let i=0;i<64;i++){
                const a=values.slice(108*i,108*(i+1));
                const mag=(at,width)=>Math.hypot(...a.slice(at,at+width));
                for(const at of [0,4,55,62,69,76,89])assert(Math.abs(mag(at,4)-1)<2e-6);
                for(const at of [8,11,14,17,20,80,83,86,93])assert(Math.abs(mag(at,3)-1)<2e-6);
                assert(Math.abs(a[32]-1)<2e-6);
                assert(Math.abs(a[33]-Math.hypot(.3,-.25,.5))<2e-6);
                for(const at of [46,49,59,73])
                    assert(Math.hypot(a[at]-.3,a[at+1]+.25,a[at+2]-.5)<1e-5);
                assert(Math.abs(a[96])<1e-5);
                assert(Math.abs(a[97]-Math.SQRT2)<1e-5);
                unique.add(a.slice(29,32).map(x=>x.toFixed(5)).join(','));
                // The Z sign on the parent determines whether TransformDirection
                // and world forward coincide or point in opposite directions.
                const sign=(i&4)?-1:1;
                assert(Math.hypot(a[8]-sign*a[11],a[9]-sign*a[12],a[10]-sign*a[13])<2e-6);
                if(sign===-1)split++;
                for(const n of a.slice(98))assert(Number.isInteger(n)&&n>=0&&n<=7);
                assert.equal(a[98],0);
                assert.equal(a[107],4);
            }
            assert.equal(unique.size,64);
            assert.equal(split,32);
        }
    }
});
