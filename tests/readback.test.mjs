import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';
import {verifyReadback} from '../tools/readback-evidence.mjs';
import {verifyUploads} from '../tools/uploads-evidence.mjs';
import {verifyUsage} from '../tools/usage-evidence.mjs';

test('signed readback clients match all Unity observations for submissions, mip storage and returned bytes',()=>{
    for(const [id,verify] of [['readback',verifyReadback],['uploads',verifyUploads]]){
        const q=JSON.parse(readFileSync('Validation/simulator/'+id+'.json'));
        assert.equal(verify(q),0);
        if(id==='readback')verifyUsage(q);
        for(const side of ['reference','simulator']){
            const invalid=structuredClone(q);
            const bytes=Buffer.from(invalid.comparison[side],'base64');
            bytes.writeFloatLE(-1,5*4);
            invalid.comparison[side]=bytes.toString('base64');
            assert.throws(()=>verify(invalid));
        }
    }
});

const native='Unity.Collections.NativeArray`1';
function scene(){
    const s=polyScene({v:1,nodes:[],types:{},buffers:true,readback:true,compute:{shaders:{}},
        pixels:true,targets:{},scheduling:true,awaitables:true},[]);
    const call=(name,args=[],mode)=>s.call('Rendering.AsyncGPUReadback',name,null,args,'','',mode);
    const request=(source,callback=null,params=[],options={})=>call('Request',[source,...params,callback],options);
    const state=(r,name,args=[],layout='Byte')=>s.call('Rendering.AsyncGPUReadbackRequest',name,r,args,'','',{layout});
    const data=(r,layout='Byte',offset=0)=>state(r,'GetData',[offset],layout);
    const buffer=s.compute.storage.call('ComputeBuffer','.ctor',null,[4,4]);
    buffer.data.set(Array.from({length:16},(_,i)=>i+1));
    const next=()=>{s.time.frameCount++;s.readbacks.tick()};
    return {s,buffer,call,request,state,data,next};
}

test('readback snapshots source bytes at issue and releases borrowed data after one completed frame',()=>{
    const {s,request,buffer,state,data,next}=scene();
    let observed;
    const r=request(buffer,{$nativeDelegate:v=>observed=Array.from(s.buffers.toArray(data(v)))},[6,4]);
    assert.equal(state(r,'get_done'),0);
    assert.equal(state(r,'get_width'),6);
    assert.equal(state(r,'get_layerDataSize'),0);
    assert.throws(()=>data(r),/not available/);
    buffer.data.fill(255);
    s.compute.storage.release(buffer);
    next();
    assert.deepEqual(observed,[5,6,7,8,9,10]);
    assert.equal(state(r,'get_layerDataSize'),6);
    const view=data(r,'Int32');
    assert.equal(s.buffers.count(view),1);
    assert.equal(s.buffers.get(view,0),0x08070605);
    assert.throws(()=>data(r,'Byte',1),/range/);
    next();
    assert.equal(state(r,'get_hasError'),1);
    assert.throws(()=>s.buffers.get(view,0),/disposed/);
    assert.throws(()=>data(r),/not available/);
    assert.equal(s.readbacks.bytes,0);
});

test('readback into a slice locks the allocation, preserves guard bytes and reinterprets live output',()=>{
    const {s,call,state,data,buffer,next}=scene();
    const out=s.buffers.make(native,4,4,0,4);
    const slice={...out,start:1,size:2,owns:false,$type:'Unity.Collections.NativeSlice`1'};
    s.buffers.put(out,2,0x44556677);
    const issue=(dest=slice)=>call('RequestIntoNativeSlice',[dest,buffer,6,0,null],{into:true,layout:'Int32'});
    const r=issue();
    assert.throws(()=>s.buffers.get(out,1),/locked/);
    assert.throws(()=>s.buffers.dispose(out),/locked/);
    assert.throws(()=>issue(),/locked/);
    state(r,'WaitForCompletion');
    assert.deepEqual(Array.from(s.buffers.toArray(out)),[0,0x04030201,0x44550605,0]);
    const raw=data(r);
    s.buffers.put(raw,4,0xaf);
    assert.equal(s.buffers.get(out,2),0x445506af);
    s.buffers.put(out,2,0x01020304);
    assert.equal(s.buffers.get(raw,5),3);
    next();
    assert.throws(()=>s.buffers.get(raw,4),/disposed/);
    assert.equal(s.buffers.get(out,2),0x01020304);
    for(const allocator of [2,3]){
        const temporary=s.buffers.make(native,2,allocator,0,4);
        assert.throws(()=>issue(temporary),/persistent/);
        s.buffers.dispose(temporary);
    }
    s.buffers.dispose(out);
    assert.throws(()=>issue(),/disposed/);
    assert.equal(s.readbacks.bytes,0);
});

test('repeated typed readback views share one lease, preserve struct padding and expire together',()=>{
    const {s,call,state,data,buffer,next}=scene();
    const out=s.buffers.make(native,3,4,0,4);
    const layout=[4,'Pair',[['low',0,'Byte'],['high',3,'Byte']]];
    const handle=call('RequestIntoNativeArray',[out,buffer,12,0,null],{into:true,layout});
    state(handle,'WaitForCompletion');
    const bytes=data(handle),first=data(handle,layout);
    for(let k=0;k<512;k++){
        const again=data(handle,structuredClone(layout));
        assert.notEqual(first,again);
        assert.equal(again.block,first.block);
    }
    assert.equal(handle.request.views.size,2);
    assert.deepEqual(Array.from(s.buffers.toArray(bytes)),[1,2,3,4,5,6,7,8,9,10,11,12]);
    const triples=data(handle,[3,'Triple',[['a',0,'Byte'],['b',1,'Byte'],['c',2,'Byte']]]);
    s.buffers.put(triples,1,{a:67,b:89,c:101});
    assert.equal(s.buffers.get(out,0).high,67);
    assert.equal(s.buffers.get(first,1).low,89);
    assert.equal(s.buffers.get(bytes,5),101);
    s.buffers.put(first,1,{$type:'Pair',$struct:true,low:9,high:40});
    assert.equal(s.buffers.get(bytes,4),9);
    assert.equal(s.buffers.get(bytes,5),101);
    assert.equal(s.buffers.get(bytes,7),40);
    next();
    for(const view of [first,bytes,triples])assert.throws(()=>s.buffers.get(view,0),/disposed/);
    assert.equal(s.buffers.get(out,1).high,40);
    s.buffers.dispose(out);
});

test('mixed element widths preserve the trailing bytes outside a partial transfer',()=>{
    const {s,call,state,data,buffer,next}=scene();
    const out=s.buffers.make(native,2,4,0,4);
    s.buffers.put(out,1,0x12345678);
    const r=call('RequestIntoNativeArray',[out,buffer,6,0,null],{into:true,layout:'Int32'});
    state(r,'WaitForCompletion');
    const triples=data(r,[3,'Three',[['a',0,'Byte'],['b',1,'Byte'],['c',2,'Byte']]]);
    s.buffers.put(triples,1,{a:0x21,b:0x32,c:0x43});
    assert.equal(s.buffers.get(out,0),0x21030201);
    assert.equal(s.buffers.get(out,1),0x12344332);
    const b=data(r);
    assert.equal(s.buffers.get(b,5),0x43);
    const later=call('RequestIntoNativeArray',[out,buffer,4,0,null],{into:true,layout:'Int32'});
    assert.throws(()=>s.buffers.get(b,0),/locked/);
    state(later,'WaitForCompletion');
    assert.equal(s.buffers.get(b,3),4);
    s.buffers.dispose(out);
    assert.throws(()=>s.buffers.get(b,3),/disposed/);
    next();
});

test('error paths never reserve staging data and draining a queue does not consume a newly posted request',()=>{
    const {s,call,request,buffer,next,state}=scene();
    for(const args of [[-2,0],[2,-1],[100,3],[0,2],[1,.2]])assert.throws(()=>request(buffer,null,args));
    assert.throws(()=>request({target:true,panel:true},null,[0],{texture:true}),/game-owned/);
    assert.equal(s.readbacks.bytes,0);
    let b;
    const a=request(buffer,{$nativeDelegate:()=>b=request(buffer)});
    call('WaitAllRequests');
    assert.equal(state(a,'get_done'),1);
    assert.equal(state(b,'get_done'),0);
    next();
    assert.equal(state(b,'get_done'),1);
    assert.equal(state(a,'get_hasError'),1);
    s.scheduling.close();
    assert.equal(s.readbacks.bytes,0);
    assert.throws(()=>request(buffer),/shutdown/);
});

test('texture reads use the latest Apply including a discarded CPU copy and crop within the selected mip',()=>{
    const {s,state,request,data}=scene();
    const tex=(name,t,args)=>s.call('Texture2D',name,t,args);
    const image=tex('.ctor',null,[4,4,4,true]);
    const bytes=Array.from({length:84},(_,i)=>i+1);
    tex('LoadRawTextureData',image,[bytes]);
    tex('Apply',image,[false,false]);
    tex('SetPixel',image,[1,1,{r:0,g:0,b:0,a:0}]);
    const read=args=>{
        const q=request(image,null,args,{texture:true,format:'t'});
        state(q,'WaitForCompletion');
        return Array.from(s.buffers.toArray(data(q)));
    };
    assert.deepEqual(read([0,1,2,1,2,0,1,63]),[21,25,37,41]);
    tex('Apply',image,[false,true]);
    assert.deepEqual(read([0,1,2,1,2,0,1,63]),[0,25,37,41]);
    assert.deepEqual(read([1,1,1,0,2,0,1,4]),[69,70,71,72,77,78,79,80]);
    assert.throws(()=>read([1,1,2,0,1,0,1,4]),/outside/);
    assert.throws(()=>read([3,4]),/mip/);
});
