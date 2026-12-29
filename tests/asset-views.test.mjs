import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function build(){
    const s=polyScene({v:1,nodes:[],types:{},pointers:{},memoryViews:true,buffers:true,spans:true,i64:true,
        resourceIndex:true,fileBytes:true,textAssets:[{name:'Wide',text:'Hi',size:6,raw:'//5IAGkA'}]},[]);
    const call=(obj,m,...args)=>s.call('TextAsset',m,obj,args);
    const tap=x=>call(x,'GetDataPtr');
    const view=(x,t='Byte')=>s.memoryViews.nativeView('Unity.Collections.NativeArray`1',tap(x),call(x,'GetDataSize')/s.pointers.width(t),t);
    const bytes=(values,first=0,length=values.length-first)=>call(null,'.ctor',{$type:'System.ReadOnlySpan`1',$struct:true,values,first,length});
    return {s,call,tap,bytes,view};
}
test('Text assets consume only the input span and keep BOM bytes even when text strips them',()=>{
    const {call,bytes}=build();
    const cases=[
        [[0xef,0xbb,0xbf,65,0,66],'A\0B'],
        [[255,254,0x71,0x67,0xAC,0x4E],'東京'],
        [[254,255,0,65,0,66],'AB'],
        [[0,0,254,255,0,1,0xF3,0x15],'🌕'],
        [[255,254,0,0,0x15,0xF3,1,0],'🌕'],
        [[], '']
    ];
    for(const [data,decoded] of cases){
        const arr=[1,...data,2],x=bytes(arr,1,data.length);
        arr.fill(100);
        assert.equal(call(x,'get_text'),decoded);
        assert.equal(x.toString(),decoded);
        assert.deepEqual([...call(x,'get_bytes')],data);
        assert.equal(call(x,'get_dataSize'),data.length);
    }
});
test('Native views share one byte address but byte copies and cloned assets are independent',()=>{
    const {s,tap,view,call,bytes}=build();
    const source=bytes([65,66,67,68]);
    const one=view(source),two=view(source,'UInt16');
    assert.equal(tap(source),tap(source));
    assert.equal(s.buffers.get(two,1),0x4443);
    const copy=call(source,'get_bytes');
    copy[0]=255;
    assert.equal(call(source,'get_text'),'ABCD');
    s.buffers.put(two,0,0x3231);
    assert.equal(s.buffers.get(one,1),50);
    const clone=s.files.clone(source);
    assert.notEqual(tap(source),tap(clone));
    s.buffers.put(one,0,48);
    assert.equal(call(source,'get_text'),'02CD');
    assert.equal(call(clone,'get_text'),'12CD');
    assert.throws(()=>s.buffers.get(two,2));
    source.$dead=true;
    assert.throws(()=>s.buffers.get(one,1));
    assert.throws(()=>s.buffers.put(two,0,0));
    assert.equal(s.buffers.get(view(clone),0),49);
});
test('Unloading invalidates every borrowed alias and reloading reads the original signed file',()=>{
    const {s,view,call,tap}=build();
    const a=s.files.files[0],x=view(a),p=tap(a);
    assert.equal(s.buffers.get(x,0),255);
    assert.equal(call(a,'get_text'),'Hi');
    s.buffers.put(x,2,65);
    assert.equal(call(a,'get_text'),'Ai');
    s.call('Resources','UnloadAsset',null,[a]);
    assert.throws(()=>s.buffers.get(x,0));
    assert.throws(()=>s.pointers.load(p,'Byte'));
    const b=s.files.files[0];
    assert.notEqual(a,b);
    assert.equal(call(b,'get_text'),'Hi');
    assert.equal(s.buffers.get(view(b,'UInt16'),1),72);
});

test('TextAsset native views share the safety lifetime of the owner, including after reload',()=>{
    const {s,view,call}=build();
    const safety=(op,...args)=>s.buffers.safety(op,args);
    const original=s.files.files[0],word=view(original,'UInt16'),data=view(original);
    const handle=call(null,'GetSafetyHandle',original);
    safety('SetAtomicSafetyHandle',word,handle);
    safety('SetAtomicSafetyHandle',data,call(null,'GetSafetyHandle',original));
    assert.equal(safety('GetAtomicSafetyHandle',data).state,handle.state);
    assert.throws(()=>safety('Release',handle));
    s.buffers.put(data,2,65);
    assert.equal(s.buffers.get(word,1),65);
    safety('SetAllowReadOrWriteAccess',handle,false);
    assert.throws(()=>s.buffers.get(data,2));
    safety('SetAllowReadOrWriteAccess',handle,true);
    const clone=s.files.clone(original);
    const copy=call(null,'GetSafetyHandle',clone);
    assert.notEqual(copy.state,handle.state);
    s.call('Resources','UnloadAsset',null,[original]);
    assert.equal(safety('IsHandleValid',handle),false);
    assert.equal(safety('IsHandleValid',copy),true);
    assert.throws(()=>s.buffers.get(word,0));
    assert.throws(()=>call(null,'GetSafetyHandle',original));
    assert.equal(s.buffers.get(view(s.files.files[0]),2),72);
    assert.equal(s.buffers.get(view(clone),2),65);
    clone.$dead=true;
    assert.equal(safety('IsHandleValid',copy),false);
});
