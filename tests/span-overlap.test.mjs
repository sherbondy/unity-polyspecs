import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

function workspace(){
    const s=polyScene({v:1,nodes:[],spans:true,buffers:true,pointers:{},memoryViews:true},[]);
    const span='System.Span`1', extension='System.MemoryExtensions';
    const raw=Array.from({length:48},(_,i)=>i);
    const bytes=(start,count)=>s.spans(span,'.ctor',null,[raw,start,count],'System.Byte');
    const words=(start,count)=>s.memoryViews.marshal('Cast',span,null,[bytes(start,count)],'Byte','Int32');
    const slice=(a,i,n)=>s.spans(span,'Slice',a,[i,n],'System.Int32');
    const overlap=(...args)=>s.spans(extension,'Overlaps',null,args,'System.Int32');
    function offset(a,b,expected){
        const result=[173];
        assert.equal(overlap(a,b),+(expected!=null));
        assert.equal(overlap(a,b,s.ref(result,0)),+(expected!=null));
        assert.equal(result[0],expected??0);
    }
    return {s,span,raw,words,bytes,overlap,slice,offset};
}
test('span overlap reports the signed element offset of separately cast intervals',()=>{
    const {s,span,words,bytes,slice,offset}=workspace();
    const a=words(5,16),b=words(9,24);
    offset(a,b,1);offset(b,a,-1);
    offset(a,words(5,16),0);
    offset(a,words(21,8),null);
    offset(a,words(26,12),null);
    offset(slice(a,1,0),slice(b,0,0),null);
    offset(slice(a,1,3),slice(b,0,3),0);
    const c=s.memoryViews.marshal('AsBytes',span,null,[slice(b,1,3)],'Int32');
    offset(bytes(4,17),c,9);
    offset(c,bytes(4,17),-9);
});
test('unaligned aliases still overlap and copy correctly in either direction',()=>{
    const {s,span,raw,words,overlap}=workspace();
    const a=words(5,16),b=words(6,16),r=[77];
    assert.equal(overlap(a,b),1);
    assert.throws(()=>overlap(a,b,s.ref(r,0)),e=>e.$type==='System.ArgumentException');
    const original=raw.slice(5,21);
    s.spans(span,'CopyTo',a,[b],'System.Int32');
    assert.deepEqual(raw.slice(6,22),original);
    s.spans(span,'CopyTo',b,[a],'System.Int32');
    assert.deepEqual(raw.slice(5,21),original);
});
test('cast spans use the same stride as the original typed array',()=>{
    const {s,span,offset,overlap}=workspace();
    const full=s.spans(span,'.ctor',null,[Array(12).fill(0)],'System.Int32');
    const a=s.spans(span,'Slice',full,[3,4],'System.Int32');
    const bytes=s.memoryViews.marshal('AsBytes',span,null,[full],'Int32');
    const from=i=>s.memoryViews.marshal('Cast',span,null,[s.spans(span,'Slice',bytes,[i,8],'System.Byte')],'Byte','Int32');
    offset(a,from(16),1);
    assert.equal(overlap(a,from(5)),1);
    assert.throws(()=>overlap(a,from(5),s.ref([0],0)),e=>e.$type==='System.ArgumentException');
});
