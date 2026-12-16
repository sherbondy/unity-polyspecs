import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';
import {collectLibraries,verifyLibraries} from './library-evidence.mjs';

const images={
    'System.IO.Hashing':{
        version:'9.0.0.0',sha256:'ac7ac3e83805b0b621c48b90543dc733c9a89106835278618357d6187e3da74e',
        compiled:135,entered:133,invocations:59681
    },
    'System.Runtime.CompilerServices.Unsafe':{
        version:'6.0.0.0',sha256:'01748200f2400c742aa689f1f5101bd6298efdfd92c00c18f4fa473847235ba9',
        compiled:24,entered:24,invocations:15692
    }
};
const evidence=componentEvidence({
    name:'Digest',id:'digest',test:'ManagedHashing',checks:1269,count:2170,tolerance:0,
    clientDir:'UnsafeLab',testsDir:'UnsafeChecks',
    assets:['Assemblies/UnsafeLab/PolySpecs.UnsafeLab.asmdef','Assemblies/UnsafeChecks/PolySpecs.UnsafeChecks.asmdef'],
    assetDirs:['UnsafeLab','UnsafeChecks'],
    validate(q,values,proof){
        verifyLibraries(proof,images);
        for(let i=1;i<=11;i++)assert.deepEqual(q.slice(2*i-2,2*i),[4*i,774+3*i]);
        for(let i=0;i<37;i++){
            const n=i*569+71;
            assert.deepEqual(q.slice(54+2*i,56+2*i),[n^(i+1),n]);
        }
        assert.equal(q[128],766);
        assert.equal(String.fromCharCode(...q.slice(129,154)),'Destination is too short.');
        let cursor=154;
        for(let i=0;i<28;i++)for(const n of [2,4,2,4,4,8]){
            const single=q.slice(cursor,cursor+n),afterReset=q.slice(cursor+2*n,cursor+3*n);
            assert.deepEqual(single,afterReset);
            cursor+=3*n;
        }
        assert.equal(cursor,q.length);
        assert(q.every(x=>Number.isInteger(x)&&x>=0&&x<=65535));
    }
});
export function captureDigest(lines,proof,folder){
    collectLibraries(lines,proof,folder);
    evidence.capture(lines,proof,folder);
}
export const verifyDigest=evidence.verify;
