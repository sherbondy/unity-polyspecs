import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

const evidence=componentEvidence({
    name:'Stepper',id:'stepper',test:'MotionTargets',checks:121,count:960,tolerance:.0001,
    clientDir:'UnsafeLab',testsDir:'UnsafeChecks',
    assets:['Assemblies/UnsafeLab/PolySpecs.UnsafeLab.asmdef','Assemblies/UnsafeChecks/PolySpecs.UnsafeChecks.asmdef'],
    assetDirs:['UnsafeLab','UnsafeChecks'],
    validate(q,actual,proof){
        for(const set of [q,actual]){
            for(const k of [0,1]){
                const step=(i,t)=>set.slice((20*k+i)*24+t*8,(20*k+i)*24+t*8+8);
                for(const i of [1,3,6,16])assert.equal(step(i,1)[1],-.25);
                for(const i of [2,3,7,10,17,18,19])assert(Math.abs(step(i,1)[2]-25)<.0001);
                for(const i of [0,1,4,8,9,11,14,16])assert(Math.abs(step(i,1)[2]-15)<.0001);
                for(const i of [8,11,12])assert.deepEqual(step(i,1).slice(5,7),[.25,.125]);
                for(const i of [9,11,13])assert.equal(step(i,1)[7],32);
                assert.equal(step(8,2)[0]-step(8,1)[0],.25/32);
                assert.equal(step(18,1)[5],.5);
                assert.equal(step(19,1)[6],-.5);
                assert.equal(step(15,1)[2],0);
                assert.equal(step(14,1)[0],step(14,0)[0]);
            }
        }
    }
});
export const captureStepper=evidence.capture,verifyStepper=evidence.verify;
