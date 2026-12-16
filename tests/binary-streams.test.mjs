import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';
import {verifyBinaryIO} from '../tools/binaryio-evidence.mjs';
import {verifyFileIO} from '../tools/fileio-evidence.mjs';
import {verifyCharIO} from '../tools/chario-evidence.mjs';

for(const [key,verify] of [['fileio',verifyFileIO],['chario',verifyCharIO]]){
    test(key+' compares every byte and operation recorded in Simulator against Unity',()=>{
        const p=JSON.parse(readFileSync('Validation/simulator/'+key+'.json'));
        assert.equal(verify(p),0);
        for(let i=1;i<p.comparison.count;i+=43){
            const q=structuredClone(p),bytes=Buffer.from(q.comparison.simulator,'base64');
            bytes.writeFloatLE(bytes.readFloatLE(4*i)+.5,4*i);
            q.comparison.simulator=bytes.toString('base64');
            assert.throws(()=>verify(q));
        }
    });
}
test('stateful encoders preserve a partial surrogate and report short destinations without overwriting',()=>{
    const s=state(),f=s.textConversion,x=f('Encoding','get_UTF8',null,[],'array');
    const enc=f('Encoding','GetEncoder',x,[],'array');
    const target=new Array(6).fill(8);
    const convert=(units,flush,capacity)=>{
        const data=[-1,-1,-1],refs=data.map((_,key)=>s.ref(data,key));
        f('Encoder','Convert',enc,[units,0,units.length,target,1,capacity,flush,...refs],'array');
        return data;
    };
    assert.deepEqual(convert([0x41,0xd83d],false,4),[2,1,1]);
    assert.equal(target[1],65);
    assert.throws(()=>convert([0xde80],true,3));
    assert.deepEqual(convert([0xde80],true,4),[1,4,1]);
    assert.deepEqual(target,[8,240,159,154,128,8]);
});

const state=()=>polyScene({v:1,nodes:[],types:{},tasks:true,collections:true,scheduling:true,storage:{},
    pointers:{},i64:true,textConversion:true,fileStreams:true,valueContracts:true},[]);

test('a short-read Stream subclass, binary record and async consumer match all Unity bytes',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/binaryio.json'));
    assert.equal(verifyBinaryIO(proof),0);
    for(const at of [0,32,87,372,374,376,388,392,413]){
        const q=structuredClone(proof),r=q.comparison,bytes=Buffer.from(r.simulator,'base64');
        bytes.writeFloatLE(bytes.readFloatLE(at*4)+1,at*4);
        r.simulator=bytes.toString('base64');
        assert.throws(()=>verifyBinaryIO(q));
    }
});

test('Buffer.BlockCopy operates on primitive storage and handles overlapping ranges',()=>{
    const s=state(),p=s.pointers,words=s.boxes.tag([0xfedc,0xba98,0x7654,0x3210],'System.UInt16[]');
    assert.equal(p.buffer('ByteLength',[words]),8);
    assert.equal(p.buffer('GetByte',[words,3]),186);
    p.buffer('BlockCopy',[words,0,words,1,7]);
    assert.deepEqual(words,[0xdcdc,0x98fe,0x54ba,0x1076]);
    p.buffer('SetByte',[words,3,7]);
    assert.equal(words[1],0x7fe);
    assert.throws(()=>p.buffer('BlockCopy',[words,0,words,1,8]));
    assert.throws(()=>p.buffer('GetByte',[words,8]));
    assert.throws(()=>p.buffer('ByteLength',[[]]));
});

test('stream handles share live bytes and retain their own seek origin, locks and access mode',()=>{
    const s=state(),fs=s.fileStreams,file='/cache/level.save',h={},q={},z={};
    const io=(n,...a)=>fs.call(n,a);
    io('.ctor',h,file,2,3,3);io('Write',h,[0,1,2,3],0,4);
    io('.ctor',q,file,3,3,3);
    assert.equal(io('ReadByte',q),0);assert.equal(io('get_Position',h),4);
    io('Lock',h,1,2);
    assert.throws(()=>io('WriteByte',q,15));
    assert.throws(()=>io('ReadByte',q));
    io('Unlock',h,1,2);io('WriteByte',q,15);io('Seek',h,1,0);
    assert.equal(io('ReadByte',h),15);
    assert.throws(()=>io('.ctor',z,file,3,1,0));
    io('Dispose',h);io('Dispose',q);
    assert.throws(()=>io('ReadByte',q));
    assert.deepEqual(Array.from(s.storage.file('ReadAllBytes',[file])),[0,15,2,3]);
    io('.ctor',z,file,6,2,1);
    assert.throws(()=>io('Seek',z,-1,1));
    assert.throws(()=>io('SetLength',z,0));
    io('WriteByte',z,44);
    fs.shutdown();
    assert.deepEqual(Array.from(s.storage.file('ReadAllBytes',[file])),[0,15,2,3,44]);
    assert.throws(()=>io('.ctor',{},'/data/StreamingAssets/save',2,2));
    assert.throws(()=>io('.ctor',{},'/cache/../outside',2,2));
});

test('the task semaphore wakes waiters in order, respects timeouts and never blocks an update',()=>{
    const s=state(),a=s.tasks.semaphore,x=a('.ctor',null,[1,2]);
    assert.equal(a('Wait',x,[0]),1);
    assert.equal(a('Wait',x,[0]),0);
    const first=a('WaitAsync',x,[]),last=a('WaitAsync',x,[50]);
    assert.throws(()=>a('Wait',x,[]));
    assert.equal(a('Release',x,[]),0);
    assert.equal(first.status,5);assert.equal(last.status,1);
    s.time.realtimeSinceStartup+=.051;
    s.tasks.advance();
    assert.equal(last.status,5);assert.equal(last.output,0);
    assert.equal(a('Release',x,[2]),0);
    assert.equal(a('get_CurrentCount',x,[]),2);
    assert.throws(()=>a('Release',x,[]));
    s.release(x);
    assert.throws(()=>a('Wait',x,[0]));
});
