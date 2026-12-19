import test from 'node:test';
import assert from 'node:assert/strict';
import {play,polyScene} from '../tools/runtime.mjs';

function split(){
    const {doc}=play('../Validation/Fixtures/highlights');
    const model=doc.nodes.find(n=>n.name==='Hand mask');
    model.parts=model.parts.flatMap((p,slot)=>[0,1].map(()=>({...p,slot})));
    model.materialCount=2;
    const s=polyScene(doc,[]),n=s.find('Hand mask');
    const run=(name,...args)=>s.call('Renderer',name,s.component(n,'Renderer'),args);
    return {run,s,n};
}

test('Renderer material lists overwrite the caller buffer and preserve shared and local identity',()=>{
    const {n,run}=split();
    assert.equal(run('get_isPartOfStaticBatch'),0);
    const [a,b]=run('get_sharedMaterials');
    const output=[0,0,0,0,0];
    assert.equal(run('GetSharedMaterials',output),undefined);
    assert.equal(output.length,2);
    assert.equal(output[0],a);
    assert.equal(output[1],b);
    run('GetMaterials',output);
    const [first,second]=output;
    assert.notEqual(first,a);
    assert.notEqual(second,b);
    assert.equal(run('get_material'),first);
    run('GetSharedMaterials',output);
    assert.equal(output[1],second);
    assert.equal(n.parts[1].material,first);
    assert.equal(n.parts[3].material,second);
    for(const name of ['GetMaterials','GetSharedMaterials','SetMaterials','SetSharedMaterials'])
        assert.throws(()=>run(name,null));
});

test('Renderer resizes trailing passes over a split mesh without changing the geometry',()=>{
    const {n,run}=split();
    const [a,b]=run('get_sharedMaterials');
    const list=[b,a,b,a];
    run('SetSharedMaterials',list);
    list.length=0;
    assert.equal(n.parts.length,8);
    const slots=run('get_sharedMaterials');
    assert.equal(slots.length,4);
    for(let i=0;i<8;i++){
        assert.equal(n.parts[i].mesh,n.parts[i%2].mesh);
        assert.equal(n.parts[i].material,i%4<2?b:a);
    }
    const instances=run('get_materials');
    assert.equal(instances.length,4);
    assert.notEqual(instances[0],instances[2]);
    for(let i=0;i<8;i++)assert.equal(n.parts[i].material,instances[i>>1]);
    run('SetMaterials',[a]);
    assert.equal(n.parts.length,2);
    assert.equal(run('get_sharedMaterial'),a);
    assert.equal(run('get_sharedMaterials').length,1);
    for(const m of instances)assert.equal(m.users.size,0);
    run('set_sharedMaterials',[b,null]);
    assert.equal(run('get_sharedMaterials')[1],null);
    run('get_materials');
    assert.equal(run('get_sharedMaterials')[1],null);
    run('SetSharedMaterials',[]);
    assert.equal(run('get_sharedMaterial'),null);
    assert.equal(run('get_materials').length,0);
    run('set_sharedMaterial',a);
    assert.equal(run('get_sharedMaterial'),a);
    assert(n.parts.every(p=>!p.materialMissing));
});

test('Comparison of vector inputs uses all components and ties preserve the earlier binding',()=>{
    const s=polyScene({v:1,input:[],inputComposites:true,inputProcessors:true,bindingDetails:true,
        valueContracts:true,nodes:[],types:{$composites:{}}},[]);
    const compare=(dim,a,b)=>s.actions.call('InputSystem.Utilities.Vector'+dim+'MagnitudeComparer','Compare',{},[a,b]);
    const a={x:-4,y:3,z:1},b={x:3,y:-4,z:2},c={x:6,y:0,z:0};
    assert.equal(compare(2,a,b),0);
    assert.equal(compare(3,a,b),-1);
    assert.equal(compare(3,c,a),1);
    assert.equal(compare(2,c,a),1);
    assert.equal(compare(2,{x:NaN,y:0},c),0);
});
