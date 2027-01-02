import {test} from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const ns='Unity.Collections.',manager=ns+'AllocatorManager',handle=manager+'+AllocatorHandle',
    memory=ns+'RewindableAllocator',owner=ns+'AllocatorHelper`1',list=ns+'NativeList`1',array=ns+'NativeArray`1';

function create(n=32,enabled=false,s=polyScene({v:1,nodes:[],types:{},tables:true,buffers:true,pointers:true,i64:true,arenas:true},[])){
    const P=s.pointers,B=s.buffers,A=s.arenas;
    const pool=A.call(owner,'.ctor',null,[4,0,0]);
    const address=A.call(owner,'get_Allocator',pool,[]);
    const call=(op,...args)=>A.call(memory,op,address,args,0,4);
    call('Initialize',n,enabled);
    const id=call('get_Handle');
    const take=(size,align=4)=>P.utility('Malloc',[size,align,id]);
    const free=ptr=>P.utility('Free',[ptr,id]);
    const dispose=()=>{call('Dispose');A.call(owner,'Dispose',pool,[])};
    return {s,P,B,A,call,take,free,dispose,id,pool,address};
}

test('rewind retains the high water mark for one cycle, then drops unused pages',()=>{
    const {call,take,dispose}=create();
    assert.equal(call('get_InitialSizeInBytes'),131072);
    for(const n of [131072,262144,524288])take(n);
    assert.equal(call('get_BlocksAllocated'),3);
    call('Rewind');
    assert.equal(call('get_BlocksAllocated'),3);
    take(131072);take(1);
    call('Rewind');
    assert.equal(call('get_BlocksAllocated'),2);
    call('Rewind');
    assert.equal(call('get_BlocksAllocated'),1);
    dispose();
});

test('first fit, cache-line padding and over-alignment affect growth',()=>{
    const {call,take,dispose}=create(132000);
    take(131072);
    take(131072);
    take(768,128);
    take(132928);
    assert.equal(call('get_BlocksAllocated'),2);
    take(1);
    assert.equal(call('get_BlocksAllocated'),3);
    dispose();
});

test('a pointer cannot outlive rewind, wrong frees cannot recycle a live region',()=>{
    const {call,take,P,free,dispose,s}=create(32,true),second=create(64,false,s);
    const old=take(4);
    P.store(old,'Int32',77);
    assert.throws(()=>second.free(old),/allocator/);
    assert.throws(()=>free(P.add(old,1)),/allocator/);
    assert.equal(P.load(old,'Int32'),77);
    call('Rewind');
    const next=take(4);
    P.store(next,'Int32',83);
    assert.throws(()=>P.load(old,'Int32'),/released/);
    assert.throws(()=>free(old),/allocator/);
    assert.equal(P.load(next,'Int32'),83);
    second.dispose();dispose();
    assert.throws(()=>P.load(next,'Int32'),/released/);
});

test('explicit free resets a page only after its last live allocation',()=>{
    const {call,take,free,dispose}=create(64,true);
    const a=take(16),b=take(16);
    free(a);
    take(131008);
    assert.equal(call('get_BlocksAllocated'),2);
    free(b);
    take(131072);take(131072);
    assert.equal(call('get_BlocksAllocated'),2);
    call('Rewind');
    call('set_EnableBlockFree',false);
    free(take(131072));
    call('set_EnableBlockFree',true);
    take(131072);take(131073);
    assert.equal(call('get_BlocksAllocated'),3);
    dispose();
});

test('array views, spans, typed references and pointers expire on rewind',()=>{
    const {call,B,s,P,dispose}=create();
    const x=call('AllocateNativeList',4);
    const act=(op,...args)=>B.call(list,op,x,args);
    act('Add',11);
    const v=act('AsArray'),span=B.typedSpan(v,false),p=P.array(v,'Int32');
    const alias=act('ElementAt',0);
    s.write(alias,17);
    assert.equal(span.values[0],17);assert.equal(P.load(p,'Int32'),17);
    call('Rewind');
    for(const f of [()=>B.get(v,0),()=>span.values[0],()=>P.load(p,'Int32'),()=>s.get(alias),()=>s.write(alias,27)])
        assert.throws(f,/disposed|released/);
    dispose();
});

test('list growth preserves values, revokes old element pointers and fails safely at the arena limit',()=>{
    const {B,s,id,P,dispose}=create(262144,true);
    const x=B.make(list,1,id,0,4),act=(op,...a)=>B.call(list,op,x,a);
    act('Add',7);
    const ref=act('ElementAt',0),p=P.utility('GetUnsafePtr',[x],'Int32');
    act('set_Capacity',32768);
    assert.equal(act('get_Item',0),7);
    assert.throws(()=>s.get(ref),/stale/);
    assert.throws(()=>P.load(p,'Int32'),/stale/);
    const blocker=P.utility('Malloc',[15*1024*1024,64,4]);
    assert.throws(()=>act('set_Capacity',600000),/limit/);
    assert.equal(act('get_Capacity'),32768);
    assert.equal(act('get_Item',0),7);
    P.utility('Free',[blocker,4]);B.dispose(x);dispose();
});

test('the byte budget is shared with direct allocations, failure leaves the arena usable',()=>{
    const {P,A,id,s,call,take,dispose}=create(1<<20);
    const a=take(1<<20);
    P.store(a,'Int32',42);
    const live=P.utility('Malloc',[15<<20,64,4]),block={};
    const slot=[block];
    assert.equal(A.call(handle,'TryAllocateBlock',id,[s.ref(slot,0),1],0,4),-1);
    assert.equal(call('get_BlocksAllocated'),1);
    assert.equal(P.load(a,'Int32'),42);
    P.utility('Free',[live,4]);
    assert.equal(A.call(handle,'TryAllocateBlock',id,[s.ref(slot,0),1],0,4),0);
    assert.equal(slot[0].AllocatedItems,1);
    dispose();
    P.utility('Free',[P.utility('Malloc',[16<<20,64,4]),4]);
});

test('rewind cannot run inside a job, a stale allocator cannot address a new registration',()=>{
    const {call,take,s,P,dispose}=create();
    const p=take(8);
    s.executingJob=true;
    for(const name of ['Dispose','Rewind'])assert.throws(()=>call(name),/job/);
    s.executingJob=false;
    P.store(p,'Int32',55);
    assert.equal(P.load(p,'Int32'),55);
    dispose();
    const other=create(1,false,s);
    assert.throws(()=>take(4),/unregistered/);
    assert.throws(()=>call('Rewind'),/unregistered/);
    other.dispose();
});

test('a released page cannot smuggle an address into newly allocated storage',()=>{
    const {P,take,call,dispose}=create();
    const object=P.stack(4),address=take(8);
    P.store(address,'ManagedAddress',object);
    assert.throws(()=>P.copyToPlugin(address,new Uint8Array(8)),/plugin/);
    call('Rewind');
    const fresh=take(8);
    P.utility('MemClear',[fresh,8]);
    assert.equal(P.load(fresh,'ManagedAddress'),0);
    assert.doesNotThrow(()=>P.copyToPlugin(fresh,new Uint8Array(8)));
    dispose();
});

test('handle fields round-trip as unsigned halves and comparisons use the slot index',()=>{
    const {s,B,id,dispose}=create();
    const words=[id],p=s.ref(words,0);
    s.write(B.half(p,16),0xf123);
    const h=(name,...args)=>B.call(handle,name,p,args);
    assert.equal(h('get_Value'),id);
    assert.equal(h('get_ToAllocator'),(0xf123<<16)|id);
    assert.equal(s.get(B.half(p,16)),0xf123);
    assert.equal(h('op_Equality',words[0],id),1);
    assert.equal(h('EqualsAllocator',id),0);
    assert.equal(h('get_IsCustomAllocator'),1);
    s.write(B.half(p,0),3);
    assert.equal(s.get(B.half(p,16)),0xf123);
    assert.equal(h('get_Value'),3);
    dispose();
});

test('hash storage respects the byte cap and keeps the previous map on failed growth',()=>{
    const {s,id,call,dispose}=create(131072,true);
    const type=ns+'NativeHashMap`2';
    const map=s.tables.call(type,'.ctor',null,[8,id],0,4,'System.Int32',0,4);
    const use=(x,name,...args)=>s.tables.call(x.$type,name,x,args);
    use(map,'Add',3,49);
    const iterator=use(map,'GetEnumerator');
    assert.equal(use(iterator,'MoveNext'),1);
    const pair=use(iterator,'get_Current'),ref=use(pair,'get_Value');
    s.write(ref,73);
    assert.throws(()=>use(map,'set_Capacity',900000),/limit/);
    assert.equal(use(map,'get_Item',3),73);
    assert.equal(s.get(ref),73);
    use(map,'set_Capacity',32768);
    assert.equal(call('get_BlocksAllocated'),2);
    assert.throws(()=>s.get(ref),/stale/);
    call('Rewind');
    assert.throws(()=>use(map,'get_Item',3),/disposed/);
    dispose();
});

test('queue pages are reserved as they fill and retired by clearing and rewinding',()=>{
    const {s,id,call,take,free,dispose}=create(131072,true);
    const type=ns+'NativeQueue`1';
    const q=s.tables.call(type,'.ctor',null,[id],0,4,'System.Int32');
    const use=(name,...args)=>s.tables.call(type,name,q,args);
    const p=take(131072-16384-128);
    for(let i=0;i<4092;i++)use('Enqueue',i);
    assert.equal(call('get_BlocksAllocated'),1);
    use('Enqueue',4092);
    assert.equal(call('get_BlocksAllocated'),2);
    for(let i=0;i<4092;i++)assert.equal(use('Dequeue'),i);
    use('Clear');free(p);
    const other=take(262144);
    assert.equal(call('get_BlocksAllocated'),2);
    free(other);
    call('Rewind');
    assert.throws(()=>use('Enqueue',4),/disposed/);
    dispose();
});

test('native list ElementAt and array aliases name the same managed address',()=>{
    const {s,B,P,id,dispose}=create();
    const x=B.make(list,3,id,0,4);
    const op=(name,...args)=>B.call(list,name,x,args);
    op('Add',6);op('Add',4);
    const ref=op('ElementAt',1);
    const p=P.local(P.mark(ref,'Int32'),'Int32');
    const q=P.add(P.array(op('AsArray'),'Int32'),4);
    assert.equal(P.compare('===',p,q),true);
    P.store(q,'Int32',29);assert.equal(s.get(ref),29);
    op('set_Capacity',8192);
    assert.throws(()=>P.load(p,'Int32'),/stale/);
    dispose();
});
