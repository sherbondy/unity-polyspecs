import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

const evidence=componentEvidence({
    name:'Mass',id:'mass',test:'BodyProperties',checks:128,count:1664,tolerance:.00001,
    clientDir:'UnsafeLab',testsDir:'UnsafeChecks',
    assets:['Assemblies/UnsafeLab/PolySpecs.UnsafeLab.asmdef','Assemblies/UnsafeChecks/PolySpecs.UnsafeChecks.asmdef'],
    assetDirs:['UnsafeLab','UnsafeChecks'],
    validate(q,actual,proof){
        for(const values of [q,actual]){
            for(let n=0;n<8;n++){
                const sample=(k,j)=>values[(13*n+k)*16+j];
                const close=(k,j,v)=>assert(Math.abs(sample(k,j)-v)<.00001);
                close(0,0,.1);
                close(3,0,(n&6)===4 ? .1 : .5);
                close(5,0,.5);
                close(6,7,.98);
                close(7,7,.5);
                close(8,7,1);
                close(10,7,5);
                close(11,0,.14);
                close(11,15,1);
                close(12,0,.1);
                close(12,7,.5);
                close(12,15,0);
            }
        }
    }
});
export const captureMass=evidence.capture,verifyMass=evidence.verify;
