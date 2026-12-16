import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';
import {verifyCopies} from '../tools/copies-evidence.mjs';

function start(){
    const s=polyScene({v:1,spawn:true,scenes:[{index:0,name:'Active'}],
        nodes:[{id:1,name:'Template',p:[1,2,3]},{id:2,name:'Nested',parent:1,p:[0,1,0]}]},[]);
    const src=s.map[1].components.GameObject;
    const create=(count=2)=>s.call('Object','InstantiateAsync',null,[src,count],'GameObject','GameObject','Int32');
    const flush=()=>s.tick(.02);
    const operation=(x,key,...args)=>s.call('AsyncInstantiateOperation',key,x,args);
    return {s,create,flush,operation};
}

test('Unity clone and async integration receipts cover the hierarchy, lifecycle, completion and cancellation',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/copies.json'));
    assert(verifyCopies(proof)<=1e-5);
    const q=proof.comparison;
    for(const i of [0,1,62,183,287,445,451,511,613,817,1214,1219]){
        const b=Buffer.from(q.simulator,'base64');
        b.writeFloatLE(b.readFloatLE(i*4)+.001,i*4);
        assert.throws(()=>verifyCopies({...proof,comparison:{...q,simulator:b.toString('base64')}}));
    }
});

test('queued snapshots survive destruction, stay invisible until integration and never share child state',()=>{
    const {s,create,flush,operation}=start();
    const op=create();op.allowSceneActivation=0;
    s.map[1].name='Edited';s.map[2].p.y=44;
    assert.equal(s.nodes.length,2);
    s.call('Object','DestroyImmediate',null,[s.map[1].components.GameObject]);
    flush();
    assert.equal(operation(op,'IsWaitingForSceneActivation'),1);
    assert(!s.nodes.some(n=>!n.dead));
    assert.equal(op.result,null);
    op.allowSceneActivation=1;
    for(let k=0;k<5&&!op.isDone;k++)flush();
    assert.equal(op.result.length,2);
    assert(!op.packet&&!op.pending&&!op.source);
    for(const result of op.result){
        const root=result.$node;
        assert.equal(root.name,'Template (Clone)');
        assert.equal(root.p.x,1);
        const nested=s.childNodes(root)[0];
        assert.equal(nested.p.y,1);
        nested.p.y=6;
    }
});

test('cancel during activation delay releases the entire snapshot and notifies listeners exactly once',()=>{
    const {s,create,flush,operation}=start();
    const op=create(7);op.allowSceneActivation=0;
    let calls=0;
    const entry={$nativeDelegate:result=>{assert.equal(result,op);++calls}};
    s.call('AsyncOperation','add_completed',op,[entry]);
    flush();operation(op,'Cancel');flush();flush();operation(op,'WaitForCompletion');
    assert.equal(calls,1);
    assert.equal(op.result,null);
    assert.equal(op.progress,1);
    assert(!op.packet&&!op.registration&&!op.pending);
    assert.equal(s.nodes.length,2);
    s.call('AsyncOperation','add_completed',op,[entry]);
    assert.equal(calls,2);
    for(const total of [0,-1])assert.throws(()=>create(total),e=>e.$type==='System.ArgumentException');
    assert.throws(()=>operation(null,'SetIntegrationTimeMS',0),e=>e.$type==='System.ArgumentOutOfRangeException');
});
