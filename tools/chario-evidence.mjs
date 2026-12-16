import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

const evidence=componentEvidence({
    name:'CharIO',id:'chario',test:'CodeUnits',checks:246,count:722,tolerance:0,
    clientDir:'UnsafeLab',testsDir:'UnsafeChecks',
    assets:['Assemblies/UnsafeLab/PolySpecs.UnsafeLab.asmdef','Assemblies/UnsafeChecks/PolySpecs.UnsafeChecks.asmdef'],
    assetDirs:['UnsafeLab','UnsafeChecks'],
    validate(q){
        assert.deepEqual(q.slice(0,13),[65001,1200,0,1,1,1,1,1,0,3,239,187,191]);
        assert.deepEqual(q.slice(-108,-101),[6,97,33,33,33,33,98]);
        assert.deepEqual(q.slice(-8),[1,204,2,114,194,1,1,147]);
        assert.equal(q.at(-90),48);
        assert.equal(q.at(-41),32);
        const end=Buffer.from(q.slice(-89,-41).concat(q.slice(-40,-8)));
        assert.equal(end.readBigInt64LE(0),-(1n<<63n)+157n);
        assert.equal(end.readBigUInt64LE(48),(1n<<64n)-1n);
    }
});
export const captureCharIO=evidence.capture,verifyCharIO=evidence.verify;
