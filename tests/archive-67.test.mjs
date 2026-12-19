import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {depot,gantry,pulley,crane,transit,yard} from '../tools/archive-evidence.mjs';
import {verifyArchives} from '../tools/asset-unity67.mjs';
import {mergeSchemas,encodeSchemas} from '../tools/asset-schemas.mjs';

const read=name=>JSON.parse(readFileSync('Validation/'+name+'.json'));
test('Unity 6.7 reads six repacks and the signed Lens matches 589 standalone values',()=>{
    const record=read('asset-unity67'),proof=read('simulator/bundle67');
    assert.deepEqual(verifyArchives(record,proof),{objects:100,unityLoads:6});
    const altered=structuredClone(record);
    altered.readback[0].hash='0'.repeat(64);
    assert.throws(()=>verifyArchives(altered,proof));
    const wrong=structuredClone(record);
    wrong.packs[0].serialized=22;
    assert.throws(()=>verifyArchives(wrong,proof));
});
for(const [id,scenario,validator] of [
    ['depot','transitive bundle dependencies, cyclic asset references and clone lifetimes',depot],
    ['transit','managed graphs, curves, gradients and virtual dispatch on cloned data',transit],
    ['gantry','component identity, lifecycle callbacks and message targets on prefabs',gantry],
    ['pulley','2D and 3D collider shapes, shared materials and independent movement',pulley],
    ['crane','persistent UnityEvent targets, arguments, overloads and per-clone listener state',crane],
    ['yard','manifest retention and message delivery with no client reference to the behaviour',yard]
]){
    test('Play Mode, Metal and the signed Lens agree on '+scenario,()=>{
        const proof=read('simulator/'+id);
        assert.equal(validator.verify(proof),0);
        const wrong=structuredClone(proof);
        const data=Buffer.from(proof.comparison.simulator,'base64');
        data.writeFloatLE(data.readFloatLE(0)+1,0);
        wrong.comparison.simulator=data.toString('base64');
        assert.throws(()=>validator.verify(wrong));
        const other=structuredClone(proof);
        other.player.sha256='f'.repeat(64);
        assert.throws(()=>validator.verify(other));
    });
}
test('the manifest client uses only Unity objects and loads the same bundles as typed code',()=>{
    const client=readFileSync('Validation/Runtime/YardTrial.cs','utf8');
    assert(!/GantryRelay|GantryHub/.test(client));
    assert(client.includes('SendMessage'));
    assert.deepEqual(read('simulator/yard').player.assets,read('simulator/gantry').player.assets);
});
test('schema extension rejects conflicting layouts and never embeds user script layouts',()=>{
    const id='43-'+'b'.repeat(32),shape=[[0,'Mesh','Base',12,true,0]];
    const values=mergeSchemas(new Map(),[[id,shape]]);
    const first=encodeSchemas(values);
    assert.equal(encodeSchemas(mergeSchemas(values,[[id,[[0,'Mesh','Base',12,1,0]]]])),first);
    assert.throws(()=>mergeSchemas(values,[[id,[[0,'Mesh','Base',10,true,0]]]]),/Inconsistent/);
    for(const k of [114,115])assert.throws(()=>mergeSchemas(values,[[k+'-'+id.slice(3),shape]]),/built-in/);
});
