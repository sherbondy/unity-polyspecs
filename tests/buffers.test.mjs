import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyScene} from '../tools/runtime.mjs';

test('A Play Mode collection program produces the same geometry and values at five frame rates',()=>{
    const key='../Validation/Fixtures/buffers';
    const {facts}=JSON.parse(readFileSync(new URL(key+'/reference.json',import.meta.url)));
    assert.equal(facts.length,184);
    for(const hz of [15,30,60,90,120]){
        const app=play(key);
        app.tick(4,1/hz);
        const script=app.script('BufferProbe');
        assert.equal(script.used,facts.length);
        facts.forEach((expected,i)=>assert(Math.abs(script.facts[i]-expected)<=1e-5,
            'Observation '+i+' at '+hz+' Hz, got '+script.facts[i]+' expected '+expected));
        assert.equal(script.trail.block,null);
        assert.deepEqual(app.logs,[]);
    }
});

const array='Unity.Collections.NativeArray`1',list='Unity.Collections.NativeList`1';
function app(){
    const s=polyScene({v:1,nodes:[],types:{},buffers:true},[]);
    const b=s.buffers;
    const call=(x,name,...args)=>b.call(x.$type,name,x,args);
    const create=(type,n,allocator=4,zero=0,stride=4)=>b.call(type,'.ctor',null,[n,allocator],zero,stride);
    return {s,b,call,create};
}

test('Array copies share data, disposal detaches one handle and invalidates all uses',()=>{
    const {s,b,create,call}=app();
    const x=create(array,4),alias=s.val(x),read=call(alias,'AsReadOnly');
    assert.notEqual(alias,x);
    call(alias,'set_Item',1,19);
    assert.equal(call(read,'get_Item',1),19);
    const y=create(array,x);
    assert.equal(call(y,'Equals',x),0);
    assert.throws(()=>b.exchange(read,()=>1),/read-only/);
    const part=call(x,'GetSubArray',1,2);
    call(part,'Dispose');
    assert.equal(call(part,'get_IsCreated'),0);
    assert.equal(call(part,'get_Length'),2);
    assert.equal(call(x,'get_IsCreated'),1);
    s.release(x);
    assert.equal(call(x,'get_IsCreated'),0);
    assert.equal(call(alias,'get_IsCreated'),1);
    assert.throws(()=>call(alias,'get_Item',1),/disposed/);
    assert.throws(()=>call(read,'ToArray'),/disposed/);
    assert.equal(call(y,'get_Item',1),19);
});

test('Reads and writes copy struct elements, including nested data, at view boundaries',()=>{
    const {s,b,create,call}=app();
    const x=create(array,5,4,{$struct:true,point:s.v(),tag:0},16);
    const value=call(x,'get_Item',1);
    value.point.y=7;
    call(x,'set_Item',2,value);
    value.point.y=12;
    const range=call(x,'GetSubArray',1,3);
    const written=b.exchange(range,arr=>{
        assert.deepEqual(Array.from(arr,o=>o.point.y),[0,7,0]);
        arr[0].point.y=4;arr[1].point.y=-4;
        return 1;
    });
    assert.equal(written,1);
    assert.deepEqual(Array.from(b.toArray(x),o=>o.point.y),[0,4,7,0,0]);
});

test('Invalid ranges and allocator requests fail before any write',()=>{
    const {b,call,create}=app();
    const x=create(array,[1,2,3,4]);
    for(const n of [-1,1.1,Number.NaN,1000001])assert.throws(()=>create(array,n),/element count/);
    assert.throws(()=>create(array,1,999),/allocator/);
    assert.throws(()=>call(x,'GetSubArray',4,1),/range/);
    assert.throws(()=>call(x,'set_Item',-1,4),/index/);
    assert.throws(()=>call(x,'CopyFrom',[8]),/differ/);
    assert.throws(()=>b.call(array,'Copy',null,[[0,1],0,x,3,2]),/range/);
    assert.deepEqual(Array.from(b.toArray(x)),[1,2,3,4]);
});

test('List copies see each other’s structural changes but old array views expire',()=>{
    const {s,create,call}=app();
    const x=create(list,3);
    assert.equal(call(x,'get_Capacity'),16);
    call(x,'Add',9);
    const peer=s.val(x),view=call(x,'AsArray');
    call(peer,'set_Item',0,4);
    assert.equal(call(view,'get_Item',0),4);
    call(peer,'Add',5);
    assert.equal(call(x,'get_Length'),2);
    assert.throws(()=>call(view,'get_Item',0),/stale view/);
    call(peer,'TrimExcess');
    assert.throws(()=>call(x,'AddNoResize',8),/capacity/);
    assert.equal(call(x,'get_Length'),2);
    assert.throws(()=>call(x,'set_Capacity',1),/below/);
    call(x,'Clear');
    assert.equal(call(peer,'get_IsEmpty'),1);
});

test('Temporary storage expires at frame end and persistent storage survives',()=>{
    const {s,create,call}=app();
    const temp=create(array,4,2),persistent=create(array,4,4);
    call(persistent,'set_Item',0,51);
    s.tick(1/60);
    assert.throws(()=>call(temp,'get_Item',0),/disposed/);
    assert.equal(call(persistent,'get_Item',0),51);
    assert.equal(polyScene({v:1,nodes:[],types:{}},[]).buffers,undefined);
});
