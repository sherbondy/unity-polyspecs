import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';

const commands=Function(readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/primitives.js','utf8')+';return polyPrimitives')();
function source(){
    const s=polyScene({v:1,types:{},compute:{shaders:[]},mutableMeshes:{},meshBuffers:true,nodes:[]},[]);
    const api=(type,k,t,...args)=>s.call(type,k,t,args);
    const make=(flags,n,stride=4)=>api('GraphicsBuffer','.ctor',null,flags,n,stride);
    const material={$type:'Material'},matrix={$type:'Matrix4x4'},camera={$node:{id:5}},block={$type:'MaterialPropertyBlock',values:{}};
    const params={material,matProps:block,layer:23,camera,shadowCastingMode:2,receiveShadows:false};
    const {decode,ranges}=commands(null,s);
    return {s,api,make,material,matrix,camera,block,params,decode,ranges};
}

test('direct procedural draws distinguish index buffers, instance counts and camera ownership',()=>{
    const {make,material,matrix,camera,block,params,decode,ranges}=source();
    const idx=make(2,7,2);
    new Uint16Array(idx.data.buffer).set([0,5,4,0,1,3,2]);
    const a=decode('RenderPrimitivesIndexed',[params,0,idx,3,2,7]);
    assert.deepEqual([...ranges(a)[0].indices],[4,0,1]);
    assert.equal(a.view,camera.$node);assert.equal(a.block,block);
    assert.deepEqual([a.layer,a.cast,a.receive,a.instances],[23,2,false,7]);
    const b=decode('DrawProcedural',[idx,matrix,material,1,3,4,8,block],true);
    assert.deepEqual([...ranges(b)[0].indices],[0,5,4,0]);
    assert.equal(b.pass,1);assert.equal(b.matrix,matrix);assert.equal(b.block,block);
    const c=decode('DrawProcedural',[material,{},0,18,3,camera,block,2,false,5]);
    assert.equal(ranges(c)[0].instances,3);assert.equal(c.view,camera.$node);
    assert.equal(c.layer,5);assert.equal(c.pass,-1);
    const d=decode('DrawProceduralNow',[0,idx,6,9]);
    assert.equal(d.now,true);assert.equal(d.instances,9);
    assert.deepEqual(ranges(decode('RenderPrimitives',[params,2,0,1])),[]);
});

test('recorded indirect draws read both buffers at submission and use signed base vertices',()=>{
    const {s,api,make,material,matrix,block,decode,ranges}=source();
    const index=make(2,6),args=api('ComputeBuffer','.ctor',null,6,4,256);
    const draw=decode('DrawProceduralIndirect',[index,matrix,material,-1,0,args,4,block],true);
    assert.deepEqual(ranges(draw),[]);
    new Uint32Array(index.data.buffer).set([7,3,9,13,10,8]);
    const pointer=new Int32Array(args.data.buffer);
    pointer.set([0,3,5,2,-3,6]);
    assert.equal(draw.block,block);
    const [a]=ranges(draw);
    assert.deepEqual([...a.indices],[6,10,7]);
    assert.deepEqual([a.command,a.offset,a.first,a.base,a.instance,a.instances],[0,4,2,-3,6,5]);
    pointer[3]=0;pointer[4]=1;
    assert.deepEqual([...ranges(draw)[0].indices],[8,4,10]);
    api('ComputeBuffer','Dispose',args);
    assert.throws(()=>ranges(draw));
    api('GraphicsBuffer','Dispose',index);
    assert.equal(s.compute.storage.allocated,0);
});

test('modern indirect draws use the correct wire stride and skip zero draws without losing command identity',()=>{
    const {api,make,params,decode,ranges}=source();
    for(const indexed of [false,true]){
        const index=make(2,8),stride=indexed?20:16,args=make(256,5,stride);
        new Uint32Array(index.data.buffer).set([9,11,13,15,17,19,21,23]);
        const draw=decode('RenderPrimitives'+(indexed?'Indexed':'')+'Indirect',[params,0,...(indexed?[index]:[]),args,3,1]);
        const words=new Uint32Array(args.data.buffer);
        words.set([6,1,2,...(indexed?[2]:[]),10],stride/4);
        words.set([3,5,0,...(indexed?[3]:[]),4],3*stride/4);
        const chunks=ranges(draw);
        assert.deepEqual(chunks.map(a=>[a.command,a.offset,a.instance,a.first]),[[1,stride,10,2],[3,3*stride,4,0]]);
        if(indexed)assert.deepEqual([...chunks[0].indices],[15,17,19,21,23,25]);
        api('GraphicsBuffer','Dispose',index);api('GraphicsBuffer','Dispose',args);
    }
});

test('bounds, argument offsets and resource limits fail before primitive expansion',()=>{
    const {make,params,decode,ranges}=source();
    const raw=make(32,8),index=make(2,3),args=make(256,5);
    assert.throws(()=>decode('DrawProceduralIndirectNow',[0,raw,0]));
    assert.throws(()=>decode('DrawProceduralIndirectNow',[0,index,args,4]));
    assert.throws(()=>decode('DrawProceduralIndirectNow',[0,args,2]));
    assert.throws(()=>decode('RenderPrimitivesIndirect',[params,0,args,2,0]));
    assert.throws(()=>decode('RenderPrimitivesIndexed',[params,0,raw,3]));
    const draw=decode('RenderPrimitivesIndexedIndirect',[params,0,index,args,1,0]);
    const data=new Uint32Array(args.data.buffer);
    for(const words of [[3,1,2,0,0],[3,1,0,-1,0],[3,0xffffffff,0,0,2],[3,99999,0,0,0]]){
        data.set(words);assert.throws(()=>ranges(draw));
    }
});

function testMesh(){
    return {$type:'Mesh',format:0,vertexCount:7,parts:[
        {start:1,base:0,mode:0,indices:[4,3,2]},
        {start:6,base:2,mode:0,indices:[0,1,2]}]};
}
test('mesh draw ranges honor submesh offsets, sparse index streams and graphics-only updates',()=>{
    const {decode,params,ranges,camera,block,material}=source();
    for(const format of [0,1]){
        const mesh=Object.assign(testMesh(),{format});
        const draw=decode('RenderMeshPrimitives',[params,mesh,1,5]);
        const [batch]=ranges(draw);
        assert.equal(batch.mesh,mesh);assert.equal(draw.view,camera.$node);
        assert.equal(draw.block,block);
        assert.deepEqual([batch.instances,batch.first,batch.base,...batch.indices],[5,6,2,2,3,4]);
        const held=decode('DrawMeshInstancedProcedural',[mesh,1,material,3,4,block],true);
        assert.equal(held.pass,3);assert.equal(held.block,block);
        const changed=mesh.indexBytes.slice(),data=new DataView(changed.buffer);
        data[format?'setUint32':'setUint16'](6*(format?4:2),4,true);
        mesh.gpu={view:{...mesh,indexBytes:changed}};
        const [next]=ranges(held);
        assert.equal(next.mesh,mesh.gpu.view);assert.equal(next.instances,4);
        assert.deepEqual([...next.indices],[6,3,4]);
        assert.deepEqual(mesh.parts[1].indices,[0,1,2]);
        assert.deepEqual([...batch.indices],[2,3,4]);
        const live=decode('DrawMeshInstancedProcedural',[mesh,0,material,{},2,block,1,true,2,camera]);
        assert.equal(live.view,camera.$node);assert.deepEqual([live.layer,live.pass,live.instances],[2,-1,2]);
    }
});
test('indirect mesh submissions reread signed offsets and instance bases, including padded arguments',()=>{
    const {decode,params,ranges,api,make,block,material,s}=source();
    const mesh=testMesh(),args=make(256,5,20);
    const words=new Int32Array(args.data.buffer);
    words.set([3,5,1,-1,9],5);words.set([3,1,6,4,12],15);
    const draw=decode('RenderMeshIndirect',[params,mesh,args,3,1]);
    assert.deepEqual(ranges(draw).map(a=>[a.command,a.instance,...a.indices]),[[1,9,3,2,1],[3,12,4,5,6]]);
    const held=decode('DrawMeshInstancedIndirect',[mesh,0,material,2,args,20,block],true);
    assert.equal(held.block,block);assert.equal(held.pass,2);
    assert.equal(ranges(held,2)[0].instances,5);
    const direct=decode('DrawMeshInstancedProcedural',[mesh,0,material,0,3,block],true);
    assert.equal(ranges(direct,2)[0].instances,6);
    words[8]=2;
    assert.deepEqual([...ranges(held)[0].indices],[6,5,4]);
    words[8]=3;
    assert.throws(()=>ranges(held));
    words[8]=-3;
    assert.throws(()=>ranges(held));
    words[8]=0;words[7]=7;
    assert.throws(()=>ranges(held));
    assert.throws(()=>decode('RenderMeshIndirect',[params,mesh,args,3,3]));
    assert.throws(()=>decode('RenderMeshPrimitives',[params,mesh,2,1]));
    api('GraphicsBuffer','Dispose',args);
    assert.throws(()=>ranges(draw));assert.equal(s.compute.storage.allocated,0);
});
