import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyMath} from '../tools/runtime.mjs';
import {verifyAffine} from '../tools/affine-evidence.mjs';

test('signed Lens preserves float stores in composed transforms, rotations, projections and orthonormal bases',()=>{
    const receipt=JSON.parse(readFileSync('Validation/simulator/affine.json'));
    assert(verifyAffine(receipt)<=1e-6);
    assert(receipt.nativeBytes>0);
    const q=receipt.comparison;
    for(const i of [0,12,39,61,77,78,81,84,87,90,93,96,99,4895]){
        const samples=Buffer.from(q.simulator,'base64');
        samples.writeFloatLE(samples.readFloatLE(4*i)+.0001,4*i);
        assert.throws(()=>verifyAffine({...receipt,comparison:{...q,simulator:samples.toString('base64')}}));
    }
});

test('OrthoNormalize handles zero-length, parallel and near-degenerate bases without mutating inputs',()=>{
    const m=polyMath(),{v}=m;
    for(const a of [v(),v(0,0,1),v(1),v(.25,.25,-.25)]){
        const basis=[a,v(0,1e-6,0),a];
        const original=structuredClone(basis);
        const xyz=m.orthoNormalize(...basis);
        assert.deepEqual(structuredClone(basis),original);
        assert.deepEqual(xyz.slice(0,2),m.orthoNormalize(a,basis[1]));
        for(const b of xyz)assert(Math.abs(m.len(b)-1)<.000001);
        assert(Math.abs(m.dot(xyz[0],xyz[1]))<1e-6);
        assert(Math.abs(m.dot(xyz[0],xyz[2]))<1e-6);
        assert(Math.abs(m.dot(xyz[1],xyz[2]))<1e-6);
    }
});
