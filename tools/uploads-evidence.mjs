import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

const evidence=componentEvidence({
    name:'Uploads',id:'uploads',test:'UploadedMips',checks:362,count:1241,tolerance:0,
    clientDir:'UnsafeLab',testsDir:'UnsafeChecks',
    assets:['Assemblies/UnsafeLab/PolySpecs.UnsafeLab.asmdef','Assemblies/UnsafeChecks/PolySpecs.UnsafeChecks.asmdef'],
    assetDirs:['UnsafeLab','UnsafeChecks'],
    validate(q,actual,proof){
        for(const values of [q,actual]){
            let offset=0;
            for(let m=0;m<4;m++){
                const n=(8>>m)**2;
                for(let i=0;i<n;i++,offset+=4)
                    assert.deepEqual(values.slice(offset,offset+4),[1+i+32*m,202-i,47,255]);
            }
            assert.equal(offset,340);
            assert.deepEqual(values.slice(340,404),values.slice(256,320));
            assert.deepEqual(values.slice(404,408),[0,255,0,255]);
            assert.deepEqual(values.slice(468,724),values.slice(0,256));
            assert.deepEqual(values.slice(724,728),[255,0,0,255]);
            assert.deepEqual(values.slice(980,1236),values.slice(0,256));
            assert.deepEqual(values.slice(-5),[100,-101,-4000,202,999]);
        }
    }
});
export const captureUploads=evidence.capture,verifyUploads=evidence.verify;
