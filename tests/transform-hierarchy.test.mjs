import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyMath,polyScene} from '../tools/runtime.mjs';
import {verifyScale} from '../tools/scale-evidence.mjs';

test('signed hierarchy includes shear, reflections, singular axes and offset colliders',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/scale.json'));
    assert(verifyScale(proof)<=1e-5);
    const q=proof.comparison;
    for(const i of [0,9,10,25,33,34,37,42,46,48,58,825,3155]){
        const b=Buffer.from(q.simulator,'base64');
        b.writeFloatLE(b.readFloatLE(i*4)+.001,i*4);
        assert.throws(()=>verifyScale({...proof,comparison:{...q,simulator:b.toString('base64')}}));
    }
});

test('signed scale comes from the rotational frame, matrix scale from the basis lengths',()=>{
    const M=polyMath(),{ar,v,q}=M;
    const s=polyScene({v:1,nodes:[{id:1,s:[-2,1,3]},
        {id:2,parent:1,q:ar(M.axisAngle(45,v(0,0,1)))}]},[]);
    const w=s.unityWorld(s.map[2]);
    const u=M.matrixScale(...s.unityMatrix(s.map[2]));
    assert(Math.abs(w.s.x+1.5)<1e-6&&Math.abs(w.s.y-1.5)<1e-6);
    assert(Math.abs(u.x+Math.sqrt(2.5))<1e-6&&Math.abs(u.y-Math.sqrt(2.5))<1e-6);
    assert.deepEqual(ar(M.matrixRotation(v(-1),v(0,-1),v(0,0,-1))),ar(q(0,0,1,0)));
    for(const r of [q(),M.euler(v(22,10,36)),M.euler(v(-41,131,270))]){
        const columns=M.transformBasis(r,v(-.5,2,1.8));
        const recovered=M.matrixRotation(...columns);
        assert(Math.abs(ar(recovered).reduce((n,t,i)=>n+t*ar(r)[i],0))>.999999);
        for(const i of [0,1,2]){
            const m=[v(),v(),v()];
            m[i]=columns[i];
            const at=M.transformBasis(M.matrixRotation(...m))[i];
            assert(M.dot(at,M.unit(columns[i]))>.999999);
        }
    }
});

test('a retained scale stays pinned across unsynchronized edits of a sheared parent',()=>{
    const M=polyMath();
    const s=polyScene({v:1,nodes:[{id:1,s:[1,2,3]},{id:2,parent:1,q:M.ar(M.euler(M.v(20,45,80)))}]},[]);
    const first=s.physicsWorld(s.map[2]);
    const scale=M.copy(first.s);
    s.map[1].s.y=5;
    const next=s.physicsWorld(s.map[2]);
    assert.deepEqual(first.s,scale);
    assert.notDeepEqual(next.s,first.s);
    assert.notDeepEqual(next.shear.m,first.shear.m);
});
