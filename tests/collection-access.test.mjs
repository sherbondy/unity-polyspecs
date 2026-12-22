import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const array='Unity.Collections.NativeArray`1',list='Unity.Collections.NativeList`1';
function create(){
    const s=polyScene({v:1,nodes:[],i64:true,spans:true,buffers:true,pointers:{},memoryViews:true},[]);
    const b=s.buffers;
    const op=(name,...args)=>b.safety(name,args);
    const make=(t=array,n=4,a=4)=>b.make(t,n,a,0,4);
    const call=(x,k,...args)=>b.call(x.$type,k,x,args);
    return {s,b,make,op,call};
}

test('Typed views use subarray offsets, live writes, read permissions and allocation lifetime',()=>{
    const {s,b,make,op,call}=create(),x=make();
    const y=call(x,'GetSubArray',1,2);
    const view=b.typedSpan(y,false);
    const read=b.typedSpan(call(y,'AsReadOnly'),true);
    assert.equal(view.length,2);
    assert.equal(view.first,1);
    const identity={id:1};
    b.put(x,1,{$type:'Sample',$struct:true,index:3,target:identity});
    const item=read.values[read.first];
    assert.equal(item.target,identity);
    item.index=12;
    assert.equal(b.get(x,1).index,3);
    view.values[view.first+1]=37;
    assert.equal(b.get(x,2),37);
    assert.equal(read.values[read.first+1],37);
    assert.throws(()=>{read.values[read.first]=0});
    const token=op('GetAtomicSafetyHandle',call(y,'AsReadOnly'));
    op('CheckReadAndThrow',s.val(token));
    assert.throws(()=>op('CheckWriteAndThrow',token));
    const other=s.val(x);
    b.dispose(x);
    assert.throws(()=>op('CheckReadAndThrow',token));
    assert.throws(()=>b.get(other,1));
    assert.throws(()=>read.values[read.first]);
    assert.throws(()=>{view.values[view.first]=3});
});

test('Copied safety handles retain the same state and expire secondary views independently',()=>{
    const {s,b,make,op}=create();
    const source=op('Create'),alias=s.val(source),other=s.val(source);
    op('UseSecondaryVersion',other);
    op('CheckReadAndThrow',other);
    op('SetAllowSecondaryVersionWriting',alias,true);
    op('CheckWriteAndThrow',other);
    op('CheckWriteAndBumpSecondaryVersion',source);
    assert.throws(()=>op('CheckReadAndThrow',other));
    op('SetAllowReadOrWriteAccess',source,false);
    assert.equal(op('GetAllowReadOrWriteAccess',alias),false);
    assert.throws(()=>op('CheckReadAndThrow',alias));
    op('SetAllowReadOrWriteAccess',source,true);
    const data=make(),a=[data];
    op('SetAtomicSafetyHandle',s.ref(a,0),alias);
    op('CheckReadAndThrow',op('GetAtomicSafetyHandle',a[0]));
    op('Release',source);
    assert.throws(()=>op('CheckReadAndThrow',alias));
    assert.throws(()=>b.get(a[0],0));
    assert.throws(()=>op('Release',alias));
    const temp=op('GetTempMemoryHandle');
    assert(op('IsTempMemoryHandle',temp));
    b.endFrame();
    assert.throws(()=>op('CheckReadAndThrow',temp));
});

test('A list keeps working after a resize invalidates a safety handle to its array',()=>{
    const {b,make,op,call}=create();
    const x=make(list,1);
    call(x,'Add',11);
    const arr=call(x,'AsArray'),h=op('GetAtomicSafetyHandle',arr);
    assert.equal(b.get(arr,0),11);
    for(let i=0;i<40;i++)call(x,'Add',i);
    assert.throws(()=>op('CheckReadAndThrow',h));
    assert.throws(()=>b.get(arr,0));
    assert.equal(b.get(x,0),11);
    const next=op('GetAtomicSafetyHandle',call(x,'AsArray'));
    op('CheckReadAndThrow',next);
    b.dispose(x);
    assert.throws(()=>op('CheckReadAndThrow',next));
});
