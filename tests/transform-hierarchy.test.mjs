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

test('Point and vector projection preserve operation order down a moving, nonuniform hierarchy',()=>{
    const M=polyMath(),{v,ar,add,sub,mul,div,rotate,inv}=M;
    const nodes=Array.from({length:23},(_,i)=>({
        id:i+1,parent:i,p:[Math.cos(i),Math.sin(i),i*.04],
        q:ar(M.axisAngle(i*31,v(i%3,1,-i*.08))),
        s:[i%3?-1.1:.8,.95+i/200,i%2?1:-.75]
    }));
    const S=polyScene({v:1,nodes},[]);
    function reference(n,p,inverse,vector){
        const parent=S.map[n.parent];
        if(inverse){
            if(parent)p=reference(parent,p,true,vector);
            return div(rotate(inv(n.q),vector?p:sub(p,n.p)),n.s);
        }
        p=rotate(n.q,mul(n.s,p));
        if(!vector)p=add(n.p,p);
        return parent?reference(parent,p,false,vector):p;
    }
    for(const index of [1,2,6,11,23]){
        const n=S.map[index];
        for(const inverse of [false,true])for(const vector of [false,true])
            for(const p of [Object.freeze(v(2,-3,7)),{x:-3,y:1},n.p,n.s]){
                const before={...p};
                const wanted=reference(n,p,inverse,vector);
                const projected=S.project(n,p,inverse,vector);
                assert.deepEqual(ar(projected),ar(wanted));
                assert.deepEqual({...p},before);
                assert.notEqual(projected,p);
                S.map[1].p.x+=.0625;
            }
        n.s.y=0;
    }
    S.map[1].parent=23;
    assert.throws(()=>S.project(S.map[23],v()),/depth or cycle/);
    assert.throws(()=>S.project(S.map[23],v(),true),/depth or cycle/);
});
