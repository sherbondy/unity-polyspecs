import {test} from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const ns='Unity.Collections.LowLevel.Unsafe.',list=ns+'UnsafeList`1',ring=ns+'UnsafeRingQueue`1';
const header=[24,list,[['Ptr',0,'Allocation'],['m_length',8,'Int32'],['m_capacity',12,'Int32'],['Allocator',16,'Int32']]];
function setup(type=list){
    const s=polyScene({v:1,nodes:[],types:{},buffers:true,memoryViews:true,unsafeContainers:true,pointers:true,jobs:true,i64:true},[]);
    const p=s.pointers;
    function call(target,name,...args){
        return s.unsafeContainers.call(target?.$type||type,name,target,args,'Int32',0,header);
    }
    const get=x=>Array.from({length:call(x,'get_Length')},(_,i)=>call(x,'get_Item',i));
    return {s,p,call,get};
}

test('UnsafeList grows, moves overlapping ranges, preserves aliased input and invalidates old pointers',()=>{
    const {p,call,get}=setup();
    const x=call(null,'.ctor',3,4);
    assert.equal(x.m_capacity,16);
    for(let i=0;i<12;i++)call(x,'Add',i);
    const stale=x.Ptr,view=call(x,'AsReadOnly');
    call(x,'AddRange',x);
    const values=[...Array(12).keys()];
    assert.deepEqual(get(x),values.concat(values));
    assert.throws(()=>p.load(stale,'Int32'),/released/);
    assert.throws(()=>call(view,'AsReadOnlySpan'),/released/);
    call(x,'RemoveRange',7,14);
    assert.deepEqual(get(x),[0,1,2,3,4,5,6,9,10,11]);
    call(x,'RemoveRangeSwapBack',1,5);
    assert.deepEqual(get(x),[0,6,9,10,11]);
    call(x,'InsertRangeWithBeginEnd',1,4);
    const span=call(x,'AsSpan');
    span.values[1]=-1;span.values[2]=-2;span.values[3]=-3;
    assert.deepEqual(get(x),[0,-1,-2,-3,6,9,10,11]);
    call(x,'TrimExcess');
    assert.equal(x.m_capacity,8);
    assert.throws(()=>call(x,'AddNoResize',99),/capacity/);
    assert.throws(()=>call(x,'RemoveRange',7,2),/Index/);
    assert.deepEqual(get(x),[0,-1,-2,-3,6,9,10,11]);
    call(x,'Dispose');
    assert.equal(call(x,'get_IsCreated'),0);
});

test('ListData aliases header fields and its payload, parallel readers keep their original length',()=>{
    const {p,call,get,s}=setup();
    const x=call(null,'.ctor',4,4);
    const writer=call(x,'AsParallelWriter');
    call(writer,'AddNoResize',21);
    const view=call(x,'AsParallelReader');
    call(writer,'AddNoResize',17);
    assert.equal(view.Length,1);
    assert.equal(p.load(writer.ListData,header).m_length,2);
    assert.equal(p.compare('===',call(writer,'get_Ptr'),x.Ptr),true);
    s.write(call(x,'ElementAt',0),8);
    const row=call(view,'AsReadOnlySpan');
    assert.equal(row.values[0],8);
    assert.throws(()=>{row.values[0]=99},/read-only/);
    call(x,'AddRange',row);
    assert.deepEqual(get(x),[8,17,8]);
    call(x,'Dispose');
});

test('Owned headers can be created and destroyed through an address, released storage cannot be resurrected',()=>{
    const {p,call,get}=setup();
    const x=call(null,'Create',2,4,1);
    for(let i=0;i<37;i++)call(x,'Add',i);
    assert.deepEqual(get(x),Array.from({length:37},(_,i)=>i));
    const y=p.stack(24);
    p.transfer(y,p.bytes(x,24),true);
    call(null,'Destroy',x);
    assert.throws(()=>p.load(y,header),/released/);
    assert.throws(()=>p.load(x,header),/released/);
    assert.throws(()=>p.store(y,header,{Ptr:p.stack(16)}),/live allocation/);
    assert.throws(()=>p.store(y,header,{Ptr:4294967296}),/live allocation/);
    assert.throws(()=>p.store(y,header,{Ptr:p.native(4294967296)}),/live allocation/);
});

test('UnsafeRingQueue wraps and reuses borrowed storage without acquiring ownership',()=>{
    const {p,call,s}=setup(ring);
    const base=p.stack(12),q=call(null,'Borrow',base,3);
    call(q,'Enqueue',-9);call(q,'Enqueue',7);call(q,'Enqueue',3);
    assert.equal(call(q,'TryEnqueue',444),0);
    assert.equal(call(q,'Dequeue'),-9);
    assert.equal(call(q,'TryEnqueue',5),1);
    assert.equal(p.load(base,'Int32'),5);
    const tmp={item:8};
    for(const value of [7,3,5]){
        assert.equal(call(q,'TryDequeue',s.ref(tmp,'item')),1);
        assert.equal(tmp.item,value);
    }
    assert.equal(call(q,'TryDequeue',s.ref(tmp,'item')),0);
    assert.equal(tmp.item,0);
    call(q,'Dispose');
    assert.equal(p.load(base,'Int32'),5);
});

test('UnsafeList mutators agree with a reference array for 1500 mixed operations',()=>{
    const {call,get}=setup();
    const x=call(null,'.ctor',1,4),a=[];
    let seed=12731;
    const pick=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n};
    for(let i=0;i<1500;i++){
        const at=pick(a.length+1),span=pick(a.length-at+1);
        switch(pick(8)){
            case 0:call(x,'Add',i);a.push(i);break;
            case 1:call(x,'RemoveRange',at,span);a.splice(at,span);break;
            case 2:{
                call(x,'RemoveRangeSwapBack',at,span);
                const replaced=Math.min(a.length-at-span,span);
                a.copyWithin(at,a.length-replaced);a.length-=span;break;
            }
            case 3:call(x,'TrimExcess');break;
            case 4:{
                const n=pick(15);
                call(x,'Resize',n,1);while(a.length<n)a.push(0);a.length=n;break;
            }
            case 5:call(x,'AddReplicate',i,2);a.push(i,i);break;
            case 6:call(x,'InsertRange',at,1);call(x,'set_Item',at,i);a.splice(at,0,i);break;
            case 7:if(at<a.length){call(x,'RemoveAt',at);a.splice(at,1)}break;
        }
        assert.deepEqual(get(x),a);
    }
    call(x,'Dispose');
});
