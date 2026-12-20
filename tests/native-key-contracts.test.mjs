import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const ns='Unity.Collections.',raw=ns+'LowLevel.Unsafe.';
const top=ns+'NativeParallelHashMapExtensions';
const key=(id,tag=0)=>({$type:'Cell',$struct:true,id,tag});
const layout=[8,'Cell',[['id',0,'Int32'],['tag',4,'Int32']]];
const kind={custom:'Cell'};
function create(){
    const types={$objectSlots:{GetHashCode:0},$dispatch:[{Cell:0},{Cell:1},{Cell:2}],
        $comparisons:{Cell:{equatable:1,compareTo:2}}};
    const s=polyScene({v:1,nodes:[],types,tables:true,buffers:true,jobs:true,pointers:true,
        bucketViews:true,collections:true,comparisons:true,valueContracts:true,i64:true},[
        (s,[a])=>s.get(a).id&1,
        (s,[a,b])=>+(s.get(a).id===b.id),
        (s,[a,b])=>s.get(a).id-b.id
    ]);
    const call=(x,name,...args)=>s.tables.call(x.$type,name,x,args);
    const make=(type,n=80,rule=kind)=>s.tables.call(type,'.ctor',null,[n,4],key(0),8,rule,0,4);
    return {s,call,make};
}

for(const prefix of [ns+'Native',raw+'Unsafe']){
    test(prefix+' maps retain value semantics under hash collisions, deletion and slot reuse',()=>{
        const {s,make,call}=create();
        const x=make(prefix+'HashMap`2'),k=key(3);
        call(x,'Add',k,30);
        k.id=7;
        for(let i=0;i<60;i++)assert.equal(call(x,'TryAdd',key(i),i*10),+(i!==3));
        const view=call(x,'AsReadOnly');
        assert.equal(call(view,'get_Item',key(3,99)),30);
        assert.equal(call(x,'Remove',key(3,333)),1);
        assert.equal(call(view,'ContainsKey',key(3)),0);
        assert.equal(call(view,'get_Item',key(7)),70);
        call(x,'Add',key(3),503);
        assert.equal(call(view,'get_Item',key(3)),503);
        assert.equal(call(view,'get_Count'),60);
        call(x,'Clear');
        assert.equal(call(x,'TryAdd',key(3),55),1);
        const pairs=call(x,'GetKeyValueArrays',4);
        call(x,'Dispose');
        assert.equal(s.buffers.get(pairs.Values,0),55);
        call(pairs,'Dispose');
        assert.throws(()=>call(view,'ContainsKey',key(3)),/disposed/);
    });
    test(prefix+' multi-map groups distinct keys even when every bucket has collisions',()=>{
        const {s,make,call}=create();
        const x=make(prefix+'ParallelMultiHashMap`2'),writer=call(x,'AsParallelWriter');
        for(let i=0;i<54;i++)call(writer,'Add',key(8-i%9,i),i,0);
        assert.equal(call(x,'CountValuesForKey',key(7)),6);
        const temp=s.tables.call(top,'GetUniqueKeyArray',null,[x,4],kind);
        assert.equal(temp.Item2,9);
        assert.deepEqual(Array.from(s.buffers.toArray(temp.Item1)).slice(0,9).map(k=>k.id),[0,1,2,3,4,5,6,7,8]);
        s.buffers.dispose(temp.Item1);
        const p=s.pointers,view=s.bucketViews(x,'Cell',layout,'Int32');
        const at=(a,n)=>p.load(p.add(a,n*4),'Int32');
        const seen=new Set();
        for(let b=0;b<=view.bucketCapacityMask;b++)
            for(let i=at(view.buckets,b);i>=0;i=at(view.next,i)){
                const k=p.load(p.add(view.keys,i*8),layout);
                assert.equal(b,k.id&1);
                assert.ok(!seen.has(i));seen.add(i);
                assert.equal(at(view.values,i),k.tag);
            }
        assert.equal(seen.size,54);
        assert.equal(call(x,'Remove',key(6)),6);
        assert.throws(()=>at(view.buckets,0),/stale/);
        assert.equal(call(x,'CountValuesForKey',key(8)),6);
        for(let i=0;i<3;i++)call(x,'Add',key(6,100+i),40+i);
        assert.equal(call(x,'CountValuesForKey',key(6)),3);
        assert.equal(call(x,'Count'),51);
        call(x,'Dispose');
    });
    test(prefix+' set operations use destination equality for multiple source layouts and shared storage',()=>{
        const {s,make,call}=create();
        const x=make(prefix+'ParallelHashSet`1'),y=make(raw+'UnsafeHashSet`1');
        const write=call(x,'AsParallelWriter');
        const apply=(op,source)=>s.tables.setOperation(op,[s.ref([x],0),source]);
        for(let i=0;i<20;i++){
            assert.equal(call(write,'TryAdd',key(i,1),0),1);
            assert.equal(call(write,'TryAdd',key(i,2),0),0);
            call(y,'Add',key(i+5,3));
        }
        assert.throws(()=>call(write,'TryAdd',key(20),3),/single executing thread/);
        apply('IntersectWith',call(y,'AsReadOnly'));
        assert.equal(call(x,'Count'),15);
        apply('UnionWith',{$fixed:true,values:[key(6),key(20),key(21),key(20)]});
        assert.equal(call(x,'Count'),17);
        const z=s.buffers.make(ns+'NativeArray`1',3,4,key(0),8);
        for(let i=0;i<3;i++)s.buffers.put(z,i,key(i+10));
        apply('ExceptWith',z);
        assert.equal(call(x,'Count'),14);
        apply('IntersectWith',call(x,'AsReadOnly'));
        assert.equal(call(x,'Count'),14);
        apply('ExceptWith',x);
        assert.equal(call(x,'Count'),0);
        assert.equal(call(y,'get_Count'),20);
        call(x,'Dispose');call(y,'Dispose');s.buffers.dispose(z);
    });
}

test('Unique preserves full unsigned precision in compacted key arrays',()=>{
    const {s,make,call}=create();
    const x=make(raw+'UnsafeParallelMultiHashMap`2',5,'System.UInt64');
    const max=s.i64.make(0xffffffff,0xffffffff);
    for(const n of [max,7,s.i64.make(8,0x12345678),max,7])call(x,'Add',n,1);
    const pair=s.tables.call(top,'GetUniqueKeyArray',null,[x,4],'System.UInt64');
    assert.equal(pair.Item2,3);
    assert.equal(s.buffers.get(pair.Item1,0),7);
    assert.equal(s.i64.string(s.buffers.get(pair.Item1,2),true),'18446744073709551615');
    call(x,'Dispose');s.buffers.dispose(pair.Item1);
});

test('Unsafe headers capture count, share entries and reject copies after structural changes',()=>{
    const {make,call}=create();
    for(const type of [raw+'UnsafeHashSet`1',raw+'UnsafeHashMap`2']){
        const x=make(type),set=type.includes('Set');
        call(x,'Add',key(0),2);
        const v=call(x,'AsReadOnly');
        if(!set){
            call(x,'set_Item',key(0),4);
            assert.equal(call(v,'get_Item',key(0)),4);
        }
        call(x,'Add',key(1),6);
        assert.equal(call(v,'get_Count'),1);
        assert.equal(call(x,'get_Count'),2);
        assert.throws(()=>call(v,set?'ToNativeArray':'GetKeyArray',4),/reacquire/);
        const updated=call(x,'AsReadOnly');
        call(x,'set_Capacity',512);
        assert.throws(()=>call(updated,'get_Count'),/stale/);
        call(x,'Dispose');
    }
});
