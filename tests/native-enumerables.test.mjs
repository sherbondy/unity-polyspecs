import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const native='Unity.Collections.NativeArray`1',list='Unity.Collections.NativeList`1';
const sequence='System.Collections.Generic.IEnumerable`1';
function context(){
    const s=polyScene({v:1,nodes:[],types:{},collections:true,valueContracts:true,managedText:true,buffers:true,
        readback:true,compute:{shaders:{}},pixels:true,targets:{},scheduling:true,awaitables:true},[]);
    const b=s.buffers;
    const array=(values,kind=native)=>b.call(kind,'.ctor',null,[values,4],0,4);
    const wrap=x=>s.boxes.wrap(x.$type,x);
    const join=(x,type='System.Int32')=>s.call('System.String','Join',null,[' / ',x],type,'System.String','System.String|'+sequence);
    const concat=(x,type)=>s.call('System.String','Concat',null,[x],type,sequence,sequence);
    const iterator=x=>s.call(sequence,'GetEnumerator',wrap(x),[],{initial:0,valueType:false,shape:'System.Int32'});
    return {s,b,array,wrap,join,concat,iterator};
}

test('IEnumerable reads boxed GPU results during the callback and refuses the expired view',()=>{
    const {s,wrap,join,iterator}=context();
    const src=s.compute.storage.call('GraphicsBuffer','.ctor',null,[16,3,4]);
    new Int32Array(src.data.buffer,src.data.byteOffset,3).set([-3,38,790]);
    let result,box,it;
    const callback={$nativeDelegate:r=>{
        const values=s.call('Rendering.AsyncGPUReadbackRequest','GetData',r,[0],'','',{layout:'Int32'});
        box=wrap(values);
        it=iterator(values);
        result=join(box);
    }};
    s.call('Rendering.AsyncGPUReadback','Request',null,[src,callback],'','',{});
    const step=()=>{s.time.frameCount++;s.readbacks.tick()};
    step();
    assert.equal(result,'-3 / 38 / 790');
    assert.deepEqual(Array.from(s.collections.items(box)),[-3,38,790]);
    assert.equal(s.nextItem(it),1);
    assert.equal(s.currentItem(it),-3);
    step();
    assert.throws(()=>join(box),/disposed/);
    assert.throws(()=>s.nextItem(it),/disposed/);
    assert.equal(s.readbacks.bytes,0);
});

test('native read-only and offset views feed generic list, builder and string consumers',()=>{
    const {s,b,array,wrap,join,concat}=context();
    const a=array([99,65,66,67,0]);
    const part=b.call(native,'GetSubArray',a,[1,3]),box=wrap(b.call(native,'AsReadOnly',part,[]));
    const collection=s.collections.create('List',box);
    assert.deepEqual(Array.from(collection),[65,66,67]);
    assert.equal(collection.$capacity,4);
    assert.equal(join(box,'System.Char'),'A / B / C');
    assert.equal(concat(box,'System.Char'),'ABC');
    b.put(a,2,68);
    assert.equal(join(part),'65 / 68 / 67');
    assert.equal(concat(box,'System.Char'),'ADC');
    assert.equal(collection[1],66);
    const name='System.Text.StringBuilder';
    const builder=s.call(name,'.ctor',null,[]);
    s.call(name,'AppendJoin',builder,['-',box],'System.Char','System.String','System.String|'+sequence);
    assert.equal(builder.text,'A-D-C');
    const flags=wrap(array([0,1,1]));
    assert.equal(join(flags,'System.Boolean'),'False / True / True');
    assert.equal(concat(flags,'System.Boolean'),'FalseTrueTrue');
    s.release(a);
    assert.throws(()=>concat(box,'System.Char'),/disposed/);
});

test('interface cursors see element edits, keep distinct positions and expire on resize',()=>{
    const {s,b,wrap,iterator}=context();
    const x=b.call(list,'.ctor',null,[6,4],0,4);
    for(const n of [10,20,30])b.call(list,'Add',x,[n]);
    const it=iterator(x),other=iterator(x);
    assert.equal(s.nextItem(it),1);
    assert.equal(s.currentItem(it),10);
    b.put(x,1,218);
    assert.equal(s.nextItem(it),1);
    assert.equal(s.currentItem(it),218);
    assert.equal(s.nextItem(other),1);
    assert.equal(s.currentItem(other),10);
    s.collections.call('System.Collections.IEnumerator','Reset',other,[]);
    assert.equal(s.nextItem(other),1);
    assert.equal(s.currentItem(other),10);
    b.call(list,'Add',x,[40]);
    assert.throws(()=>s.nextItem(it),/stale/);
    assert.deepEqual(Array.from(s.collections.items(wrap(x))),[10,218,30,40]);
    s.release(x);
});
