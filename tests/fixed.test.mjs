import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyScene} from '../tools/runtime.mjs';

const ns='Unity.Collections.';
function scene(){
    const state=polyScene({v:1,nodes:[],types:{},buffers:true,fixedValues:true,jobs:true,nativeSort:true,
        sorting:[[0,'Default',0],[57,'Sky',-1]]},[]);
    const f=state.fixedValues;
    const text=(n=32)=>f.zero(ns+'FixedString'+n+'Bytes',n-3,0,1);
    const op=(x,name,...args)=>f.call(x.$type,name,x,args,'');
    const ext=(x,name,...args)=>f.call(ns+'FixedStringMethods',name,null,[x,...args],'String,String');
    return {state,f,text,op,ext};
}

test('Fixed values and sorting reproduce the Play Mode record at four frame rates',()=>{
    const ref=JSON.parse(readFileSync(new URL('../Validation/Fixtures/fixed/reference.json',import.meta.url)));
    assert.equal(ref.facts.length,132);
    assert.equal(ref.labels.length,18);
    for(const rate of [15,30,60,120]){
        const app=play('../Validation/Fixtures/fixed');
        app.tick(3,1/rate);
        const p=app.script('FixedProbe');
        assert.deepEqual(Array.from(p.facts).slice(0,p.used),ref.facts);
        assert.deepEqual(Array.from(p.labels).slice(0,p.strings),ref.labels);
        assert.deepEqual(app.logs,[]);
    }
});

test('Fixed text measures bytes, preserves complete scalars on truncation and reports overflow',()=>{
    const {text,op,ext}=scene();
    for(const n of [32,64,128,512,4096]){
        const v=text(n),limit=n-3;
        for(const ch of ['\0','A','é','雪','🚀']){
            const bytes=Buffer.byteLength(ch),prefix='a'.repeat(limit-bytes);
            assert.equal(ext(v,'CopyFromTruncated',prefix+ch),0);
            assert.equal(op(v,'get_Length'),limit);
            assert.equal(op(v,'ToString'),prefix+ch);
            assert.equal(ext(v,'Append','x'),1);
            assert.equal(op(v,'ToString'),prefix+ch);
            assert.equal(ext(v,'CopyFromTruncated',prefix+'x'+ch),1);
            assert.equal(op(v,'ToString'),prefix+'x');
            assert.equal(ext(v,'CopyFrom',prefix+ch+'y'),1);
            assert.equal(op(v,'get_Length'),0);
        }
    }
});

test('Invalid sequences advance byte by byte without getting stuck or reading past the end',()=>{
    const {state,text,op,ext}=scene(),v=text();
    const index=[0],ref=state.ref(index,0);
    for(const data of [[0xf0,0x9f],[0x80],[0xc0,0xaf],[0xed,0xa0,0x80],[0xf4,0x90,0x80,0x80]]){
        op(v,'Clear');index[0]=0;
        for(const b of [...data,65])ext(v,'AppendRawByte',b);
        for(let i=0;i<data.length;i++){
            assert.equal(ext(v,'Read',ref).value,0xfffd);
            assert.equal(index[0],i+1);
        }
        assert.equal(ext(v,'Read',ref).value,65);
        assert.equal(ext(v,'Read',ref).value,-1);
        assert.equal(index[0],data.length+1);
        assert.throws(()=>op(v,'get_Item',index[0]));
    }
});

test('Inline lists copy their nested values and keep capacity failures atomic',()=>{
    const {state,f,text,op,ext}=scene(),name=text(),list=f.zero(ns+'FixedList128Bytes\u00601',3,text(),32);
    ext(name,'Append','Wave');op(list,'Add',name);op(name,'Clear');
    op(list,'AddReplicate',name,2);
    const saved=state.val(list);
    ext(state.get(op(list,'ElementAt',1)),'Append','Foam');
    assert.deepEqual(Array.from(list.values,x=>op(x,'ToString')),['Wave','Foam','']);
    assert.deepEqual(Array.from(saved.values,x=>op(x,'ToString')),['Wave','','']);
    assert.throws(()=>op(list,'Add',name));
    assert.throws(()=>op(list,'InsertRange',0,3));
    assert.throws(()=>op(list,'RemoveRange',1,3));
    assert.equal(op(list,'get_Length'),3);
    assert.equal(op(op(list,'get_Item',1),'ToString'),'Foam');
});

test('NativeSort works alongside renderer sorting and honors readonly, resized and disposed views',()=>{
    const {state:s}=scene(),b=s.buffers;
    const sort=(key,items,...args)=>s.nativeSort(key,null,[items,...args],'System.Int32');
    const a=b.call(ns+'NativeArray\u00601','.ctor',null,[[7,4,5,8,6],4],0,4);
    const call=(x,name,...args)=>b.call(x.$type,name,x,args);
    const view=call(a,'GetSubArray',1,3),ro=call(a,'AsReadOnly');
    assert.throws(()=>sort('Sort',ro));
    const job=sort('SortJob',view);
    b.put(view,1,-2);
    s.nativeSort('Schedule',job,[],'System.Int32');
    assert.deepEqual(Array.from(b.toArray(a)),[7,-2,4,8,6]);
    assert.equal(sort('BinarySearch',view,5),~2);
    assert.equal(sort('BinarySearch',view,8),2);
    assert.equal(s.sorting.lookup('IDToName',null,57),'Sky');
    call(a,'Dispose');
    assert.throws(()=>s.nativeSort('Schedule',job,[],'System.Int32'));
    const list=b.call(ns+'NativeList\u00601','.ctor',null,[8,4],0,4);
    call(list,'Add',8);call(list,'Add',4);
    const pending=sort('SortJob',list);
    call(list,'Add',1);
    assert.throws(()=>s.nativeSort('Schedule',pending,[],'System.Int32'));
});
