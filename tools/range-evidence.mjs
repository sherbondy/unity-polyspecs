import assert from 'node:assert/strict';
import {nativeEvidence} from './native-evidence.mjs';

const evidence=nativeEvidence({
    name:'Range',id:'ranges',test:'InteriorPointers',count:422,checks:163,
    clientDir:'UnsafeLab',testsDir:'UnsafeChecks',
    assets:['Assemblies/UnsafeLab/PolySpecs.UnsafeLab.asmdef','Assemblies/UnsafeChecks/PolySpecs.UnsafeChecks.asmdef',
        'Runtime/AddressTrial.cs','Runtime/AddressCrate.cs','Runtime/AddressLookup.cs'],
    assetDirs:['UnsafeLab','UnsafeChecks', 'AddressLab','AddressLab','AddressLab'],
    validate(values,observed,proof){
        assert(proof.checkpoints.includes('Addressables | 32 checks alongside pointer storage PASS'));
        assert.deepEqual(values.slice(0,7),[33,16,17,85,42,43,90]);
        for(let i=0;i<240;i+=16){
            // Identical bytes accessed through fixed and GCHandle.
            assert.deepEqual(values.slice(i+7,i+11),values.slice(i+11,i+15));
            assert.equal(values[i+1]*2+1,values[i]);
            assert.equal(values[i+4]*2+1,values[i+3]);
        }
        assert.deepEqual(values.slice(240,245),[12,64647,13515,413,7]);
        assert.deepEqual(values.slice(-8),[-49,.625,207,815,16768,52958,52138,64188]);
    }
},['ranges.c'],13);
export const verifyRange=evidence.verify,captureRange=evidence.capture;
