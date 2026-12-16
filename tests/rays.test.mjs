import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene,polyMath} from '../tools/runtime.mjs';
import {verifyRays} from '../tools/rays-evidence.mjs';

test('signed PhysX raycasts preserve Unity hit decisions, face order, normals and both UV channels',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/raysurfaces.json'));
    assert(verifyRays(proof)<=.00002);
    const q=proof.comparison;
    for(const i of [0,1,7,8,9,12,16,19,22,23,4851]){
        const b=Buffer.from(q.simulator,'base64');
        b.writeFloatLE(b.readFloatLE(4*i)+.0001,4*i);
        assert.throws(()=>verifyRays({...proof,comparison:{...q,simulator:b.toString('base64')}}));
    }
});

test('invalid rays are rejected before shape queries and long, non-unit directions retain world distances',()=>{
    const {v}=polyMath();
    const s=polyScene({v:1,nodes:[{id:1,name:'Block',p:[0,0,2],shapes:[{enabled:true,size:[2,2,2]}]}]},[]);
    const ray=(direction,distance=Infinity,origin=v())=>s.physics.raycast({direction,origin},distance);
    for(const k of [NaN,Infinity,-Infinity]){
        assert.equal(ray(v(k,0,1)),null);
        assert.equal(ray(v(0,0,1),Infinity,v(k,0,0)),null);
    }
    assert.equal(ray(v(0,0,1),NaN),null);
    assert.equal(ray(v(0,0,1),-.01),null);
    assert.equal(ray(v()),null);
    assert.equal(ray(v(0,0,1),Infinity,v(0,0,2)),null);
    assert.equal(ray(v(0,0,1e4),.99),null);
    for(const k of [1e-9,.5,1,1e4]){
        const hit=ray(v(0,0,k),1);
        assert.equal(hit.distance,1);
        assert.equal(hit.normal.z,-1);
        assert.equal(hit.point.z,1);
    }
});
