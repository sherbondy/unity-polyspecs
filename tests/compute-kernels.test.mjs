import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';
import {verifyKernel} from '../tools/kernel-evidence.mjs';

import {verifyVolume} from '../tools/volume-evidence.mjs';

test('a native Lens kernel samples imported volumes, layers, mips and staged CPU changes',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/texelvolumes.json'));
    assert.equal(verifyVolume(proof),0);
    const actual=Buffer.from(proof.comparison.simulator,'base64');
    actual.writeFloatLE(0,204*4);
    proof.comparison.simulator=actual.toString('base64');
    assert.throws(()=>verifyVolume(proof));
});

const base='Playground/Packages/com.polyspecs.bridge/Native~/prebuilt/';
const scene=()=>polyScene({v:1,camera:1,types:{},buffers:true,compute:{shaders:{}},nodes:[{id:1,camera:true}]},[]);
const code=type=>e=>e?.managed&&e.$type==='System.'+type+'Exception';

test('a signed Lens dispatches four original HLSL kernels through the native simulator ABI',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/kernel.json'));
    assert.equal(verifyKernel(proof),0);
    assert(proof.diagnostics.includes('PS347'));
    assert(proof.packageBytes>0&&proof.packageBytes<=25_000_000);
    const edited=structuredClone(proof);
    const raw=Buffer.from(edited.comparison.simulator,'base64');
    raw.writeFloatLE(0,240*4);
    edited.comparison.simulator=raw.toString('base64');
    assert.throws(()=>verifyKernel(edited));
});

test('the translator stays on the host and the compute libraries target the two NDK architectures',()=>{
    const elf=readFileSync(base+'libpolyspecscompute.so');
    assert.equal(elf.readUInt32BE(0),0x7f454c46);
    assert.equal(elf.readUInt16LE(18),183);
    assert(elf.includes(Buffer.from('libvulkan.so')));
    for(const name of ['libpolyspecscompute.dylib','host/polycompute']){
        const macho=readFileSync(base+name);
        assert.equal(macho.readUInt32LE(0),0xfeedfacf);
        assert.equal(macho.readUInt32LE(4),0x0100000c);
    }
    for(const name of ['libpolyspecscompute.so','libpolyspecscompute.dylib']){
        const driver=readFileSync(base+name);
        assert(driver.includes(Buffer.from('CoreJsOnLoad')));
        assert(!driver.includes(Buffer.from('DxcCreateInstance')));
    }
});

test('buffer ranges, staged writes, released handles and the memory cap are enforced',()=>{
    const s=scene(),api=s.compute.storage;
    const call=(name,x,args=[],type)=>api.call('ComputeBuffer',name,x,args,type);
    const b=call('.ctor',null,[5,4]);
    assert.equal(api.allocated,20);
    call('SetData',b,[[20,30,40,50],1,2,3],'Int32');
    const r=Array(6).fill(1);
    call('GetData',b,[r,1,1,4],'Int32');
    assert.deepEqual(r,[1,0,30,40,50,1]);
    const values=[20,42,51];
    const [dest,bytes,offset]=api.transfer(b,false,[values,0,1,2],'Int32',true);
    values[1]=0;
    assert.equal(dest,b);
    assert.equal(offset,4);
    assert.deepEqual(Array.from(new Int32Array(bytes.buffer)),[20,42]);
    assert.throws(()=>call('GetData',b,[r,3,2,4],'Int32'),code('ArgumentOutOfRange'));
    assert.throws(()=>call('.ctor',null,[1,7]),code('ArgumentOutOfRange'));
    assert.throws(()=>call('.ctor',null,[1<<22,4]),code('OutOfMemory'));
    call('Release',b);call('Dispose',b);
    assert.equal(api.allocated,0);
    assert.throws(()=>call('SetData',b,[[2]],'Int32'),code('ObjectDisposed'));
});

test('a host without a GPU module does not claim kernel execution',()=>{
    const s=scene();
    assert.equal(s.compute.supported(),false);
    const shader={kernels:new Map([[0,{name:'Kernel'}]])};
    assert.equal(s.compute.shader('IsSupported',shader,[0]),0);
    assert.throws(()=>s.compute.shader('Dispatch',shader,[0,1,1,1]),code('NotSupported'));
});

function copyScene(){
    const s=polyScene({v:1,camera:1,types:{},buffers:true,compute:{shaders:{}},targets:{},hasDisplay:true,commands:true,nodes:[{id:1,camera:true}]},[]);
    const gpu=(flags,count,stride,usage)=>s.call('GraphicsBuffer','.ctor',null,
        usage==null?[flags,count,stride]:[flags,usage,count,stride]);
    const buffer=s.call('Rendering.CommandBuffer','.ctor',null,[]);
    const record=(name,...args)=>s.call('Rendering.CommandBuffer',name,buffer,args);
    const copy=(a,b)=>s.call('Graphics','CopyBuffer',null,[a,b]);
    return {s,gpu,buffer,record,copy,execute:()=>s.call('Graphics','ExecuteCommandBuffer',null,[buffer])};
}

test('CopyBuffer uses byte lengths across layouts and publishes mesh-backed writes once',()=>{
    const {s,gpu,copy}=copyScene(),a=gpu(2|4,6,2),b=gpu(8|16,3,4);
    s.compute.storage.call('GraphicsBuffer','SetData',a,[[1,2,3,5,8,13]],'UInt16');
    copy(a,b);
    const out=[0,0,0];
    s.compute.storage.call('GraphicsBuffer','GetData',b,[out],'UInt32');
    assert.deepEqual(out,[1+2*65536,3+5*65536,8+13*65536]);
    const commits=[],block=new Uint8Array(20).fill(127);
    const mesh=s.compute.storage.meshBuffer({live:true,flags:1|8,data:block.subarray(4,16),stride:3,commit:(...v)=>commits.push(v)});
    copy(a,mesh);
    assert.deepEqual([...block],[127,127,127,127,...a.data,127,127,127,127]);
    assert.deepEqual(commits,[[0,12]]);
    mesh.owner.live=false;
    assert.throws(()=>copy(a,mesh),code('ObjectDisposed'));
    assert.equal(b.view.getUint16(10,true),13);
});

test('recorded copies retain resource handles, observe prior writes and validate again on each submission',()=>{
    const {s,gpu,buffer,record,execute}=copyScene();
    const a=gpu(4,12,1),b=gpu(12,4,3),c=gpu(8,3,4);
    a.data.fill(33);b.data.fill(17);c.data.fill(65);
    record('CopyBuffer',a,b);record('CopyBuffer',b,c);
    assert.equal(b.data[0],17);assert.equal(c.data[0],65);
    a.data.fill(42);execute();
    assert.deepEqual([...c.data],Array(12).fill(42));
    a.data.fill(64);execute();
    assert.deepEqual([...c.data],Array(12).fill(64));
    s.call('GraphicsBuffer','Release',b,[]);
    assert.throws(execute,code('ObjectDisposed'));
    record('Clear');
    assert.equal(buffer.records.length,0);
    execute();
});

test('invalid graphics copy uses are rejected before recording and leave the destination untouched',()=>{
    const {s,gpu,record,buffer,copy}=copyScene(),a=gpu(4,4,1),b=gpu(8,2,2);
    b.data.fill(99);
    for(const [x,y,t] of [[null,b,'ArgumentNull'],[a,null,'ArgumentNull'],[a,gpu(8,6,1)],[b,a],[a,a],[b,b]]){
        assert.throws(()=>record('CopyBuffer',x,y),code(t||'Argument'));
        assert.throws(()=>copy(x,y),code(t||'Argument'));
    }
    assert.equal(buffer.records.length,0);
    assert.deepEqual([...b.data],[99,99,99,99]);
    assert.throws(()=>gpu(8,1,1,1),code('Argument'));
    assert.throws(()=>gpu(2,2,3),code('Argument'));
    assert.throws(()=>gpu(16,4,3),code('Argument'));
    assert.throws(()=>gpu(1|32,1,3),code('Argument'));
    assert.equal(gpu(1|32,4,3).data.length,12);
    const mapped=gpu(4,1,4,1);
    const api=s.compute.storage;
    api.call('GraphicsBuffer','LockBufferForWrite',mapped,[0,1],'Int32');
    assert.throws(()=>record('CopyBuffer',mapped,b),code('InvalidOperation'));
    api.call('GraphicsBuffer','UnlockBufferAfterWrite',mapped,[0],'Int32');
    record('CopyBuffer',mapped,b);
    assert.equal(buffer.records.length,1);
});

test('SetGlobalConstantBuffer takes the command buffer overload with its handle before the property',()=>{
    const {s,gpu,record,execute}=copyScene();
    const data=gpu(512,32,16);
    const read=()=>s.compute.property('Shader','GetGlobalBuffer',null,['_Frame']);
    record('SetGlobalConstantBuffer',data,'_Frame',256,16);
    assert.equal(read(),null);
    execute();
    assert.equal(read(),data);
    s.call('Shader','SetGlobalConstantBuffer',null,['_Frame',null,0,0]);
    assert.equal(read(),null);
});
