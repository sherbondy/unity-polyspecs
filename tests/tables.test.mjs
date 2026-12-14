import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyScene} from '../tools/runtime.mjs';

const ns='Unity.Collections.';
const fresh=()=>polyScene({v:1,nodes:[],types:{},buffers:true,tables:true,jobs:true},[]);
const op=(s,t,m,x,...args)=>s.tables.call(ns+t,m,x,args);
const create=(s,type,n=4,allocator=4,key='System.Int32')=>
    s.tables.call(ns+type,'.ctor',null,[n,allocator],0,4,key,0,4);
const map='NativeHashMap`2',multi='NativeParallelMultiHashMap`2',parallel='NativeParallelHashMap`2';

test('Compiled job writers, views, multi-key updates and queue boundaries match all Unity observations',()=>{
    const ref=JSON.parse(readFileSync('Validation/Fixtures/table/reference.json','utf8'));
    assert.equal(ref.facts.length,126);
    for(const hz of [15,60,90,120]){
        const app=play('../Validation/Fixtures/table');app.tick(2,1/hz);
        const p=app.script('TableProbe');
        assert.equal(p.used,ref.facts.length);
        assert.deepEqual(Array.from(p.facts).slice(0,p.used),ref.facts);
        for(const flag of ['numericHashes','numericText','affine','mathRandom'])assert.equal(app.state.doc[flag],undefined);
    }
});
test('A copied map shares writes. Snapshot and input vectors have independent values',()=>{
    const s=fresh(),x=create(s,map,4,4,'Unity.Mathematics.int2');
    const alias=s.val(x),k={x:1,y:23},v={x:4,y:9};
    op(s,map,'Add',x,k,v);k.x=7;v.y=11;
    assert.equal(op(s,map,'TryAdd',x,{x:1,y:23},v),0);
    assert.throws(()=>op(s,map,'Add',x,{x:1,y:23},v));
    op(s,map,'Add',x,{x:12,y:3},v);
    const lookup={y:23,x:1};
    const item=op(s,map,'get_Item',alias,lookup);
    assert.equal(item.y,9);item.x=102;
    assert.equal(op(s,map,'get_Item',x,lookup).x,4);
    const read=op(s,map,'AsReadOnly',alias);
    assert.throws(()=>op(s,map,'Clear',read));
    const both=op(s,map,'GetKeyValueArrays',read,4);
    op(s,map,'Clear',alias);
    assert.equal(op(s,map,'get_Count',x),0);
    assert.equal(s.buffers.count(both.Keys),2);
    const saved=s.buffers.toArray(both.Values);
    assert.deepEqual(Array.from(saved,u=>u.y).sort((a,b)=>a-b),[9,11]);
    s.release(s.ref([both],0));assert.throws(()=>s.buffers.toArray(both.Keys));
    op(s,map,'Dispose',alias);assert.throws(()=>op(s,map,'get_Count',x));
});
test('Writers require reserved space and reject stale access, expired temporaries and invalid iterators',()=>{
    const s=fresh(),x=create(s,parallel,1,2);
    const writer=op(s,parallel,'AsParallelWriter',x);
    assert.equal(op(s,parallel+'+ParallelWriter','TryAdd',writer,10,5),1);
    assert.equal(op(s,parallel+'+ParallelWriter','TryAdd',writer,10,6),0);
    assert.throws(()=>op(s,parallel+'+ParallelWriter','TryAdd',writer,11,6));
    const iter=op(s,parallel,'GetEnumerator',x);
    op(s,parallel,'Remove',x,10);
    assert.throws(()=>op(s,parallel+'+Enumerator','MoveNext',iter));
    s.buffers.endFrame();
    assert.throws(()=>op(s,parallel,'ContainsKey',x,10));
    const y=create(s,multi),other=create(s,multi);
    op(s,multi,'Add',y,3,5);op(s,multi,'Add',other,3,7);
    const out=[],it=s.ref(out,0);
    assert.equal(op(s,multi,'TryGetFirstValue',y,3,s.ref(out,1),it),1);
    assert.equal(op(s,multi,'SetValue',other,99,out[0]),0);
    op(s,multi,'Remove',y,out[0]);
    op(s,multi,'Add',y,3,9);
    assert.equal(op(s,multi,'SetValue',y,100,out[0]),0);
    assert.throws(()=>op(s,multi,'Remove',y,out[0]));
});
test('Read-only queue indexing follows the observed package while Peek and ToArray always use the logical head',()=>{
    for(const blocks of [true,false]){
        const s=fresh(),t='NativeQueue`1';
        const q=s.tables.call(ns+t,'.ctor',null,[4],0,4,'System.Int32',null,0,blocks);
        for(let i=0;i<8204;i++)op(s,t,'Enqueue',q,i);
        for(let i=0;i<8204;i++){
            if([230,4091,4092,4093,8183,8184,8185].includes(i)){
                const view=op(s,t,'AsReadOnly',q);
                assert.equal(op(s,t,'Peek',q),i);
                assert.equal(op(s,t+'+ReadOnly','get_Count',view),8204-i);
                assert.equal(op(s,t+'+ReadOnly','get_Item',view,0),blocks?4092*Math.floor(i/4092):i);
                const snapshot=op(s,t,'ToArray',q,4);
                assert.equal(s.buffers.get(snapshot,0),i);
                s.buffers.dispose(snapshot);
            }
            assert.equal(op(s,t,'Dequeue',q),i);
        }
        assert.throws(()=>op(s,t,'Dequeue',q));
    }
});
