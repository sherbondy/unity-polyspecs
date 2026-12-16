import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';
import {verifyImport} from '../tools/import-evidence.mjs';
import {verifyRange} from '../tools/range-evidence.mjs';

for(const [id,verify] of [['imports',verifyImport],['ranges',verifyRange]]){
    test(id+' compares the real C ABI in Unity and Lens Studio, including pinned upstream source',()=>{
        const proof=JSON.parse(readFileSync('Validation/simulator/'+id+'.json'));
        assert.equal(verify(proof),0);
        const q=proof.comparison,p=proof.plugins;
        for(const i of [0,1,9,57,111,221,q.count-2,q.count-1]){
            const b=Buffer.from(q.simulator,'base64');
            b.writeFloatLE(b.readFloatLE(4*i)+.125,4*i);
            assert.throws(()=>verify({...proof,comparison:{...q,simulator:b.toString('base64')}}));
        }
        for(const part of [{arm64:p.macOS},{bytes:0},{entries:p.entries-1},{revision:'moved'},
            {inputs:{...p.inputs,'xxhash.c':'modified'}}])
            assert.throws(()=>verify({...proof,plugins:{...p,...part}}));
    });
}
const scene=(doc={},adapter={})=>polyScene({v:1,nodes:[],i64:true,buffers:true,pointers:{},plugins:{calls:[]},...doc},[],adapter);
test('memory windows share native container state, check bounds and expire with owners',()=>{
    const s=scene(),a=s.pointers;
    const buf=s.buffers.make('Unity.Collections.NativeArray`1',8,2,0,4);
    const p=a.array(buf,'Int32');
    const sub=a.array({...buf,start:1,size:4},'Int32');
    assert.equal(a.compare('-',sub,p),4);
    a.store(sub,'UInt32',0xf01a27fe);
    assert.equal(a.load(a.add(p,5),'Byte'),0x27);
    a.store(a.add(sub,1),'UInt16',0x12ff);
    assert.equal(s.buffers.get(buf,1)>>>0,0xf012fffe);
    s.buffers.put(buf,1,13);
    assert.equal(a.load(sub,'Int32'),13);
    assert.throws(()=>a.load(a.add(sub,13),'Int32'));
    assert.throws(()=>a.store(a.add(sub,-1),'Byte',6));
    const read=a.utility('GetUnsafeReadOnlyPtr',[buf],'Int32');
    assert.throws(()=>a.store(read,'Byte',1));
    assert.throws(()=>a.load(0,'Byte'));
    s.buffers.dispose(buf);
    assert.throws(()=>a.load(p,'Int32'));
    assert.throws(()=>a.load(sub,'Byte'));
});
test('fixed arrays, managed references and packed writes have byte-level aliasing',()=>{
    const s=scene(),a=s.pointers,src=[0x00010203,0x04050607,0x08090a0b];
    const p=a.array(src,'Int32');
    const mid=a.convert(a.mark(s.ref(src,1),'Int32',true));
    assert.equal(a.compare('===',mid,a.add(p,4)),true);
    a.store(a.add(p,3),'UInt32',0x1426384a);
    assert.deepEqual(src,[0x4a010203,0x04142638,0x08090a0b]);
    const slot=a.reference(mid,'Int32');
    s.write(slot,-41);assert.equal(src[1],-41);
    assert.equal(a.load(mid,'Int32'),-41);
    const b=a.stack(6);
    a.utility('MemSet',[b,11,6]);
    a.store(b,'UInt16',513);
    a.utility('MemMove',[a.add(b,1),b,5]);
    assert.deepEqual(Array.from(a.bytes(b,6)),[1,1,2,11,11,11]);
    const u=a.utility('Malloc',[16,8,2]);
    a.endFrame();
    assert.throws(()=>a.load(u,'Byte'));
    assert.throws(()=>a.stack(16777217));
    assert.throws(()=>a.utility('Malloc',[-1,8,3]));
    assert.throws(()=>a.utility('MemCpy',[p,b,7]));
});
test('native call frames encode overlapping byte windows, null arguments and LPArray bounds',()=>{
    let calls=0;
    const ptr={kind:'pointer',layout:'Byte'};
    const contract={args:[ptr,ptr,{kind:'array',layout:'Byte',lengthArg:3},
        {kind:'value',layout:'Int32'},ptr],result:{kind:'value',layout:'UInt32'}};
    const s=scene({plugins:{calls:[contract]}},{openPlugins:()=>buffer=>{
        const v=new DataView(buffer),at=i=>v.getUint32(16+i*8,true);
        assert.equal(v.getUint32(0,true),0x31505350);
        assert.equal(at(2)-at(1),3);
        assert.equal(at(3),at(1));
        assert.equal(at(5),0);
        assert.equal(v.getUint8(at(2)),4);
        v.setUint8(at(2),29);
        v.setUint32(at(0),v.getUint8(at(1)+3),true);
        calls++;
    }});
    const data=[1,2,3,4,5],p=s.pointers.array(data,'Byte');
    const call=n=>s.plugins.invoke(0,[p,s.pointers.add(p,3),data,n,0]);
    assert.throws(()=>call(6));
    assert.throws(()=>call(-1));
    assert.equal(call(5),29);
    assert.deepEqual(data,[1,2,3,29,5]);
    assert.equal(calls,1);
});
test('released GC handles invalidate pins and a managed exception unwinds across a nested callback',()=>{
    const args=['Int32',{ref:false,layout:'Int32'}];
    const spec={args:[{kind:'callback',args}],result:{kind:'void'}};
    const s=scene({plugins:{calls:[spec]}},{openPlugins:()=>((buf,callback)=>{
        assert.equal(callback(1,new ArrayBuffer(16)),false);
        return 'Callback failed';
    })});
    const a=s.pointers;
    const key=a.gc('Alloc',null,['abs',3]),p=a.gc('AddrOfPinnedObject',key,[]);
    assert.equal(a.load(p,'UInt16'),97);
    a.gc('Free',key,[]);
    assert.throws(()=>a.load(p,'UInt16'));
    assert.throws(()=>a.gc('Free',key,[]));
    const error=new Error('Managed exception');
    s.broadcast=()=>{throw error};
    assert.throws(()=>s.plugins.invoke(0,[{}]),e=>e===error);
});
