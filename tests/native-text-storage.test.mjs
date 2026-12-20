import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const ns='Unity.Collections.',native=ns+'NativeText',raw=ns+'LowLevel.Unsafe.UnsafeText';
function setup(){
    const s=polyScene({v:1,nodes:[],types:{},buffers:true,fixedValues:true,nativeText:true,
        unsafeContainers:true,memoryViews:true,pointers:true,spans:true,jobs:true},[]);
    const call=(x,name,...args)=>s.nativeText.call(x.$type,name,x,args);
    const make=(type,a,allocator=4)=>s.nativeText.call(type,'.ctor',null,[a,allocator]);
    return {s,call,make,p:s.pointers};
}

test('NativeText copies and read-only views track the same header during growth and fail once their owner is released',()=>{
    const {s,call,make,p}=setup();
    const x=make(native,'Words: 漢水 🌅'),copy=s.val(x),view=call(x,'AsReadOnly');
    const start=call(x,'get_Length');
    assert.equal(start,Buffer.byteLength('Words: 漢水 🌅'));
    const data=call(view,'GetUnsafePtr');
    assert.equal(p.load(p.add(data,start),'Byte'),0);
    assert.throws(()=>p.store(data,'Byte',1));
    for(const name of ['set_Item','set_Length','set_Capacity','ElementAt','TryResize','Clear','set_IsEmpty'])
        assert.throws(()=>call(view,name,0,1),undefined,name);
    call(copy,'set_Capacity',400);
    assert.throws(()=>p.load(data,'Byte'));
    assert.equal(call(x,'get_Capacity'),call(copy,'get_Capacity'));
    call(copy,'Add',33);
    assert.equal(call(view,'ToString'),'Words: 漢水 🌅!');
    assert.equal(call(view,'get_Length'),start+1);
    assert.throws(()=>call(x,'get_Item',start+1));
    s.write(call(x,'ElementAt',0),119);
    assert.equal(call(copy,'get_Item',0),119);
    const p2=call(copy,'GetUnsafePtr');
    call(x,'Dispose');
    assert.equal(call(x,'get_IsCreated'),0);
    assert.throws(()=>p.load(p2,'Byte'));
    assert.throws(()=>call(copy,'get_Length'));
    assert.throws(()=>call(view,'GetUnsafePtr'));
});
test('UnsafeText has an independent length on assignment and a shared byte allocation',()=>{
    const {s,call,make,p}=setup();
    const x=make(raw,6);
    call(x,'set_Length',4);
    p.transfer(call(x,'GetUnsafePtr'),Uint8Array.of(114,111,98,111),true);
    const copy=s.val(x);
    call(copy,'set_Item',1,105);
    call(copy,'set_Length',3);
    assert.equal(call(x,'get_Length'),4);
    assert.equal(call(copy,'get_Length'),3);
    assert.equal(call(copy,'ToString'),'rib');
    assert.equal(call(x,'ToString'),'rib\0');
    assert.throws(()=>call(x,'set_Capacity',2));
    assert.throws(()=>call(x,'set_Length',-1));
    call(x,'Dispose');
    assert.throws(()=>call(copy,'get_Item',0));
});
test('Native and fixed text use UTF-8 content for equality, rune iteration and hashing',()=>{
    const {s,call,make}=setup(),content='A\0β💫';
    const x=make(native,content),r=call(x,'AsReadOnly'),f=s.fixedValues;
    const type=ns+'FixedString32Bytes',value=f.call(type,'.ctor',null,[r],'ReadOnly',f.zero(type,29,0,1));
    assert.equal(f.call(type,'ToString',value,[],''),content);
    assert.equal(call(r,'GetHashCode'),f.call(type,'GetHashCode',value,[],''));
    assert.equal(call(r,'Equals',value),1);
    assert.equal(call(r,'Equals',null),0);
    assert.equal(call(r,'Equals','A'),0);
    const it=call(r,'GetEnumerator');
    const seen=[];
    while(call(it,'MoveNext'))seen.push(call(it,'get_Current').value);
    assert.deepEqual(seen,[65,0,946,0x1f4ab]);
    call(it,'Reset');assert.equal(call(it,'MoveNext'),1);
    assert.equal(call(it,'get_Current').value,65);
    call(x,'Clear');
    assert.equal(call(x,'get_IsEmpty'),1);
    assert.equal(call(x,'GetHashCode'),5381);
    assert.equal(f.call(type,'ToString',value,[],''),content);
    call(x,'Dispose');
});
test('A fixed list pointer follows reassignment, and a span cannot overwrite the header',()=>{
    const {s,p}=setup(),f=s.fixedValues,type=ns+'FixedList32Bytes`1';
    const layout=[32,type,[],false,[4,7,'Int32']];
    const box=[f.zero(type,7,0,4)],ref=s.ref(box,0);
    box[0].values.push(1,2);
    const ptr=f.address('GetUnsafePtr',ref,[],layout);
    const span=f.address('AsReadOnlySpan',ref,[],layout);
    const ro=s.memoryViews.address(span,'Int32');
    assert.equal(p.load(ro,'Int32'),1);
    assert.throws(()=>p.store(ro,'Int32',4));
    assert.throws(()=>p.store(p.add(ptr,-4),'Int32',123));
    const other=f.zero(type,7,0,4);other.values.push(10,11);
    s.write(ref,other);
    assert.equal(p.load(ptr,'Int32'),10);
    p.store(p.add(ptr,4),'Int32',159);
    assert.deepEqual(Array.from(box[0].values),[10,159]);
    f.address('AddRange',ref,[ptr,2],layout);
    assert.deepEqual(Array.from(box[0].values),[10,159,10,159]);
    assert.throws(()=>f.address('AddRangeNoResize',ref,[ptr,4],layout));
    assert.equal(box[0].values.length,4);
});
