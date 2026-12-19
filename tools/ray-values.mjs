import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

// Compare both constructor overloads, serialized fields and the independently
// mutated array elements. Include the complete UTF-16 output, with fixed
// width padding so a shorter label can never hide a missing character.
export const {verify:verifyRayValues,capture:captureRayValues}=componentEvidence({
    name:'RayValues',id:'rayvalues',test:'SampleRays',count:2391,checks:201,tolerance:2e-6,
    localBuild:true,clientDir:'BridgeChecks/Runtime',testsDir:'BridgeChecks/PlayMode',
    validate(reference,actual){
        for(const row of [reference,actual]){
            assert.deepEqual(row.slice(0,3),[1.125,-3.5,6]);
            assert.deepEqual(row.slice(6,8),[.125,-1.25]);
            let p=10;
            const labels=[];
            for(let i=0;i<8;i++){
                const n=row[p++];
                assert(Number.isInteger(n)&&n>0&&n<=96);
                const value=row.slice(p,p+n);
                assert(value.every(c=>Number.isInteger(c)&&c>0&&c<65536));
                labels.push(String.fromCharCode(...value));
                assert(row.slice(p+n,p+96).every(c=>c===0));
                p+=96;
            }
            assert.equal(labels[0],labels[6]);
            assert.equal(labels[1],labels[7]);
            assert.match(labels[4],/1,125/);
            assert.match(labels[5],/0,125/);
            assert(row.slice(p,p+5).every(n=>n===0));
            p+=5;
            for(let i=0;i<64;i++,p+=25){
                assert.deepEqual(row.slice(p,p+3),row.slice(0,3));
                assert.deepEqual(row.slice(p+3,p+5),row.slice(6,8));
                const n=Math.hypot(...row.slice(p+10,p+13));
                const m=Math.hypot(...row.slice(p+13,p+15));
                if(i<3)assert(n===0&&m===0);
                if(i===3)assert(n===1&&m===1);
                for(const length of [n,m])assert(length===0||Math.abs(length-1)<2e-6);
            }
            assert.equal(p,row.length);
        }
    }
});
