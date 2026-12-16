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
