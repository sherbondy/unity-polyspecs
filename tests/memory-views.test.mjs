import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';
import {verifyViews} from '../tools/views-evidence.mjs';

const make=()=>polyScene({v:1,nodes:[],i64:true,spans:true,buffers:true,pointers:{},memoryViews:true},[]);
const array='Unity.Collections.NativeArray`1',span='System.Span`1';
test('Unity and Simulator compare every value in the collection, span and texture transfers',()=>{
    const p=JSON.parse(readFileSync('Validation/simulator/memoryviews.json','utf8'));
    assert.equal(verifyViews(p),0);
    for(const i of [3,11,88,124,232,309,359,385,422]){
        const q={...p.comparison},values=Buffer.from(q.simulator,'base64');
        values.writeFloatLE(values.readFloatLE(i*4)+1,i*4);q.simulator=values.toString('base64');
        assert.throws(()=>verifyViews({...p,comparison:q}));
    }
});

test('strided slices, native reinterpretation and spans stay live and expire together',()=>{
    const s=make(),m=s.memoryViews,p=s.pointers,b=s.buffers;
    const src=b.make(array,4,4,0,4);
    const view=m.nativeCall(array,'Reinterpret',src,[4],'Int32','Byte');
    const odds=m.nativeCall('Unity.Collections.NativeSlice`1','SliceWithStride',src,[1],'Int32','Byte');
    assert.equal(odds.block.stride,4);
    b.put(odds,2,241);
    assert.equal(b.get(view,9),241);
    const w=m.nativeCall(array,'AsSpan',view,[],'Byte');
    s.write(m.location(w,8),99);
    assert.equal(b.get(src,2),241*256+99);
    const pointer=p.array(view,'Byte');
    assert.equal(p.compare('-',p.array(odds,'Byte'),pointer),1);
    assert.throws(()=>m.nativeCall(array,'Reinterpret',src,[2],'Int32','Byte'));
    assert.throws(()=>m.nativeCall(array,'ReinterpretLoad',src,[2],'Int32',[12,'Tuple',[]]));
    b.dispose(src);
    assert.throws(()=>b.get(view,0));
    assert.throws(()=>b.put(odds,1,22));
    assert.throws(()=>s.get(m.location(w,8)));
});
test('the same managed slice can be observed through unaligned casts and shared block copies',()=>{
    const s=make(),m=s.memoryViews,p=s.pointers;
    const bytes=[9,1,2,3,4,5,6,7,8,0];
    const src=s.spans(span,'.ctor',null,[bytes,1,8],'System.Byte');
    const half=m.marshal('Cast',span,null,[src],'Byte','UInt16');
    assert.equal(half.length,4);
    s.write(m.location(half,1),0xface);
    assert.deepEqual(bytes,[9,1,2,206,250,5,6,7,8,0]);
    const view=m.marshal('AsBytes',span,null,[half],'UInt16');
    const sub=s.spans(span,'Slice',view,[2]);
    const first=s.spans(span,'Slice',src,[0,6]);
    s.spans(span,'CopyTo',first,[sub]);
    assert.deepEqual(bytes,[9,1,2,1,2,206,250,5,6,0]);
    const data=p.stack(8),external=m.marshal('ConvertExistingDataToNativeArray',array,null,[data,2,1],'UInt32');
    s.buffers.put(external,1,45);
    assert.equal(p.load(p.add(data,4),'UInt32'),45);
    assert.throws(()=>m.marshal('ConvertExistingDataToNativeArray',array,null,[data,3,1],'UInt32'));
});
