import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const shape=[8,'Cell',[['id',0,'Int32'],['tag',4,'Int32']]];
const cell=(id,tag=0)=>({$type:'Cell',$struct:true,id,tag});
const ns='Unity.Collections.',arr=ns+'NativeArray`1',list=ns+'NativeList`1';
function scene(){
    const s=polyScene({v:1,nodes:[],types:{},buffers:true,collectionOps:true,pointers:true,
        memoryViews:true,spans:true,i64:true},[
        (s,[x,y])=>+(s.get(x).id===y),
        (s,[x,y])=>+(s.get(x).id===y.id)
    ]);
    return {s,b:s.buffers,p:s.pointers,op:s.collectionOps};
}
test('IEquatable<U> compares T to U in every range without boxing, reordering or mixing the two contracts',()=>{
    const {op,b,p,s}=scene(),a=b.make(arr,5,4,cell(0),8),u=b.make(list,6,4,cell(0),8);
    for(const [i,v] of [8,13,13,3,1].entries()){
        b.put(a,i,cell(v,i));
        b.call(list,'Add',u,[cell(v,-1)]);
    }
    const ptr=p.array(a,shape);
    const read=s.memoryViews.fromPointer('System.ReadOnlySpan`1',ptr,5,shape);
    const raw={$type:ns+'LowLevel.Unsafe.UnsafeList`1+ReadOnly',Ptr:ptr,Length:5};
    for(const args of [[a],[u],[raw],[read],[ptr,5]]){
        assert.equal(op('Contains',[...args,1],shape,0),1);
        assert.equal(op('IndexOf',[...args,13],shape,0),1);
        assert.equal(op('IndexOf',[...args,2],shape,0),-1);
        assert.equal(op('IndexOf',[...args,cell(3,765)],shape,1),3);
    }
    assert.equal(op('ArraysEqual',[u,raw],shape,1),1);
    b.put(a,4,cell(19));
    assert.equal(op('ArraysEqual',[u,raw],shape,1),0);
    b.call(list,'set_Length',u,[4]);
    assert.equal(op('ArraysEqual',[u,a],shape,1),0);
    assert.equal(op('IndexOf',[0,0,0],shape,0),-1);
    assert.throws(()=>op('Contains',[ptr,6,13],shape,0));
    assert.throws(()=>op('IndexOf',[ptr,-1,13],shape,0));
    b.dispose(a);
    assert.throws(()=>op('IndexOf',[raw,3],shape,0));
});
test('Borrowed collection helpers respect physical storage, declared capacity and disposal',()=>{
    const {op,b,p}=scene(),ptr=p.stack(16);
    const view=op('ConvertExistingDataToNativeArray',[ptr,4,1,false],'Int32');
    for(let i=0;i<4;i++)op('WriteArrayElementBoundsChecked',[ptr,i,i+1,4],'Int32');
    assert.deepEqual(Array.from(b.toArray(view)),[1,2,3,4]);
    b.put(view,3,4095);
    assert.equal(op('ReadArrayElementBoundsChecked',[ptr,3,4],'Int32'),4095);
    for(const [i,limit] of [[-1,4],[4,5],[2,2],[0,0]]){
        assert.throws(()=>op('ReadArrayElementBoundsChecked',[ptr,i,limit],'Int32'));
        assert.throws(()=>op('WriteArrayElementBoundsChecked',[ptr,i,7,limit],'Int32'));
    }
    assert.deepEqual(Array.from(b.toArray(view)),[1,2,3,4095]);
    const u=b.make(list,8,4,0,4);
    b.call(list,'Add',u,[51]);
    const head=op('ConvertExistingNativeListToNativeArray',[u,1,1],'Int32');
    b.put(head,0,87);assert.equal(b.get(u,0),87);
    assert.throws(()=>op('ConvertExistingNativeListToNativeArray',[u,2,1],'Int32'));
    assert.throws(()=>op('Dispose',[u,3]));
    assert.equal(b.get(u,0),87);
    b.dispose(u);
    assert.throws(()=>b.get(head,0));
});
test('Alignment and byte hashing include offset, empty and high bit inputs',()=>{
    const {op,p}=scene(),a=p.stack(128);
    for(let k=0;k<64;k++)p.store(p.add(a,k),'Byte',255-k);
    for(let n=0;n<=64;n++){
        let h=5381;
        for(let i=n-1;i>=0;i--)h=(Math.imul(h,33)+255-i)>>>0;
        assert.equal(op('Hash',[a,n],'Pointer'),h);
        for(const mask of [1,2,4,8,16,32]){
            assert.equal(op('IsAligned',[p.add(a,n),mask],'Pointer'),+(n%mask===0));
            assert.equal(op('Align',[n,mask],'Int32'),Math.ceil(n/mask)*mask);
        }
    }
    assert.throws(()=>op('Align',[1,3],'Int32'));
    assert.throws(()=>op('Hash',[a,129],'Pointer'));
});

test('Typed allocations check byte multiplication and handle identity before exposing bytes',()=>{
    const {op,b,p,s}=scene(),type=ns+'AllocatorManager+AllocatorHandle';
    const raw=(...args)=>p.utility('Allocate',args);
    const release=(ptr,allocator)=>p.utility('Free',[ptr,allocator]);
    const q=raw(3,8,8,7);
    const view=p.add(q,48);
    p.store(view,shape,cell(23,4));
    assert.equal(p.load(view,shape).id,23);
    assert.throws(()=>p.check(view,9));
    for(const args of [[1,4,4,3],[2,-4,4,-3],[4,16,7,3],[4,8,4,0x7fffffff],[4,1,16,16777216],
        [4,4,4,NaN],[5,4,4,3],[null,1,1,1],[undefined,1,1,1],[3,8,undefined,2]]){
        assert.throws(()=>raw(...args));
    }
    assert.throws(()=>release(q,2));
    assert.throws(()=>release(view,3));
    assert.equal(p.load(view,shape).tag,4);
    assert.equal(op('ShouldDeallocate',[1]),0);
    assert.equal(op('ShouldDeallocate',[4]),1);
    const local=s.ref([1],0);
    b.call(type,'set_Handle',local,[3]);
    assert.equal(b.call(type,'get_Handle',local,[]),3);
    assert.equal(b.call(type,'op_LessThan',null,[3,4]),1);
    assert.equal(b.call(type,'op_GreaterThanOrEqual',null,[3,4]),0);
    assert.equal(b.call(type,'CompareTo',local,[1]),2);
    const temp=raw(2,4,4,10);
    p.endFrame();
    assert.throws(()=>p.check(temp,1));
    release(q,3);
    assert.throws(()=>p.load(view,shape));
    assert.throws(()=>release(q,3));
});
