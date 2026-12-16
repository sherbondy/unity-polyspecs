import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

const evidence=componentEvidence({
    name:'Readback',id:'readback',test:'ReadbackOverloads',checks:742,count:556,tolerance:0,
    clientDir:'UnsafeLab',testsDir:'UnsafeChecks',
    assets:['Assemblies/UnsafeLab/PolySpecs.UnsafeLab.asmdef','Assemblies/UnsafeChecks/PolySpecs.UnsafeChecks.asmdef'],
    assetDirs:['UnsafeLab','UnsafeChecks'],
    validate(q,actual,proof){
        for(const data of [q,actual]){
            const sources=[708,3108,1334032,84548,68,678];
            const owners=[0,0,0];
            for(let i=0;i<89;i++){
                const [kind,owner,width,height,size,sum]=data.slice(i*6,i*6+6);
                assert.equal(size,width*height*([2,3].includes(kind)?4:1));
                assert.equal(sum,sources[kind]);
                owners[owner]++;
            }
            assert.deepEqual(owners,[31,29,29]);
            assert.deepEqual(data.slice(-22),[89,61,1,255,17,255,33,255,1,255,17,255,33,255,
                22,23,26,27,38,39,42,43]);
        }
    }
});
export const captureReadback=evidence.capture,verifyReadback=evidence.verify;
