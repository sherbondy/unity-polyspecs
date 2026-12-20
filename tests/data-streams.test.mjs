import {test} from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

// Public CalculateBucket, GetCompressedSizeInBits and WritePackedUInt on
// Unity 6000.7.1f1. Exports measure their own model in the installed Editor.
const book=[[0,0,2,0],[1,0,3,2],[2,1,3,6],[4,2,3,1],[8,3,4,5],[16,4,4,13],[32,6,4,3],[96,8,5,11],[352,10,5,27],[1376,12,5,7],[5472,15,6,23],[38240,18,6,55],[300384,21,6,15],[2397536,24,6,47],[19174752,27,6,31],[153392480,32,6,63]];
function setup(capacity=64){
    const s=polyScene({v:1,nodes:[],types:{},buffers:true,pointers:true,memoryViews:true,fixedValues:true,
        i64:true,dataStreams:book},[]);
    const model=s.dataStreams.call('StreamCompressionModel','get_Default',null,[]);
    const call=(x,name,...args)=>s.dataStreams.call(x.$type.slice('Unity.Collections.'.length),name,x,args);
    const w=s.dataStreams.call('DataStreamWriter','.ctor',null,[capacity,2]);
    const array=()=>call(w,'AsNativeArray');
    const read=()=>s.dataStreams.call('DataStreamReader','.ctor',null,[array()]);
    const hex=()=>Buffer.from(s.buffers.toArray(array())).toString('hex');
    return {s,model,call,w,array,read,hex};
}

test('Unaligned raw writes preserve adjacent high bits and Flush pads only the last byte',()=>{
    const {s,w,call,read,hex,array}=setup();
    s.pointers.utility('MemSet',[w.p,255,w.n]);
    call(w,'WriteRawBits',0,9);
    assert.equal(hex(),'00fe');
    const previous=array();
    call(w,'Flush');
    assert.equal(hex(),'0000');
    assert.equal(s.buffers.get(previous,1),0);
    call(w,'WriteUIntNetworkByteOrder',0xfedcba98);
    call(w,'WriteUInt',0xfedcba98);
    assert.equal(hex(),'0000fedcba9898badcfe');
    const r=read();
    assert.equal(call(r,'ReadRawBits',9),0);
    assert.equal(call(r,'GetBitsRead'),9);
    assert.equal(call(r,'GetBytesRead'),2);
    assert.equal(call(r,'ReadUIntNetworkByteOrder'),0xfedcba98);
    assert.equal(call(r,'ReadUInt'),0xfedcba98);
    assert.equal(call(r,'get_HasFailedReads'),0);
    s.pointers.endFrame();
    assert.throws(()=>call(r,'GetUnsafeReadOnlyPtr'),/released/);
    assert.throws(()=>s.buffers.get(previous,0),/released/);
});

test('Every prefix length decodes at every bit alignment and typed copies keep their own cursor',()=>{
    const {w,call,model,read}=setup(8192);
    const values=[];
    for(let i=0;i<book.length;i++){
        const [lo,width,prefix]=book[i],hi=(book[i+1]?.[0]??4294967296)-1;
        for(const n of [lo,hi,Math.floor((lo+hi)/2)].filter(v=>v>=lo&&v<=hi)){
            assert.equal(call(model,'CalculateBucket',n),i);
            assert.equal(call(model,'GetCompressedSizeInBits',n),prefix+width);
            for(let start=0;start<8;start++){
                call(w,'Flush');call(w,'WriteRawBits',0,start);
                const bits=w.bits;
                assert.equal(call(w,'WritePackedUInt',n,model),1);
                assert.equal(w.bits-bits,prefix+width);
                values.push([start,n]);
            }
        }
    }
    const r=read(),copy={...r};
    for(const [start,n] of values){
        call(r,'Flush');assert.equal(call(r,'ReadRawBits',start),0);
        assert.equal(call(r,'ReadPackedUInt',model),n);
    }
    assert.equal(copy.bits,0);
    assert.equal(call(r,'get_HasFailedReads'),0);
});

test('Unity packed sequence bytes and signed word boundaries',()=>{
    const {s,w,call,model,hex,read}=setup();
    const examples=[
        ['UInt',[0xffffffff],38,'ffa7dab63d'],
        ['UInt',[65536],24,'37a81a'],
        ['Int',[-2147483648],38,'ffa7dab63d'],
        ['IntDelta',[1,2],4,'06'],
        ['IntDelta',[2,1],3,'02'],
        ['ULong',[s.i64.make(-1,-1)],76,'ffa7dab6fdffa9b66d0f'],
        ['Long',[-1],5,'02'],
        ['FloatDelta',[-3.5,1],33,'0100c08001'],
        ['Double',[1],65,'010000000000e07f00']
    ];
    for(const [type,args,bits,expected] of examples){
        call(w,'Clear');assert.equal(call(w,'WritePacked'+type,...args,model),1);
        assert.equal(w.bits,bits);
        call(w,'Flush');assert.equal(hex(),expected);
        const value=call(read(),'ReadPacked'+type,...args.slice(1),model);
        if(args[0]?.$i64)assert.equal(s.i64.compare(value,args[0]),0);
        else assert.equal(value,args[0]);
    }
});

test('Exhaustion is sticky, failed writes preserve partial bytes and reading garbage is bounded',()=>{
    const {s,w,call,model,hex,read}=setup(5);
    assert.equal(call(w,'WritePackedULong',s.i64.make(-1,-1),model),0);
    assert.equal(w.bits,38);
    assert.equal(call(w,'get_HasFailedWrites'),1);
    assert.equal(hex(),'ffa7dab63d');
    call(w,'Clear');
    assert.equal(call(w,'get_HasFailedWrites'),0);
    call(w,'WriteRawBits',7,3);
    assert.equal(call(w,'WriteDouble',0),0);
    assert.equal(w.bits,3);
    const r=read();
    assert.equal(call(r,'ReadRawBits',3),7);
    assert.equal(call(r,'ReadUInt'),0);
    assert.equal(r.bits,3);
    call(r,'SeekSet',0);
    assert.equal(call(r,'get_HasFailedReads'),1);
    assert.equal(call(r,'ReadPackedUInt',model),0);
    assert.equal(r.bits,0);
    assert.throws(()=>call(w,'WriteRawBits',0,33),/Invalid/);
    assert.throws(()=>call(r,'ReadRawBits',-1),/Invalid/);
});

test('Fixed text snapshots use byte lengths, atomic capacity checks and bounded destinations',()=>{
    const {s,w,call,model,read,hex}=setup(64);
    const str=v=>({$fixed:true,capacity:29,values:Array.from(Buffer.from(v))});
    for(const [a,b,bits,bytes] of [['abc','abc',8,'00'],['abc','abd',10,'8001'],['a','',16,'5a01']]){
        call(w,'Clear');
        assert.equal(call(w,'WritePackedFixedString32Delta',str(a),str(b),model),1);
        assert.equal(w.bits,bits);call(w,'Flush');assert.equal(hex(),bytes);
        const item=s.dataStreams.call('DataStreamReader','ReadPackedFixedString32Delta',read(),[str(b),model],str(''));
        assert.deepEqual(Array.from(item.values),str(a).values);
    }
    call(w,'Clear');call(w,'WriteFixedString32',str('aélan'));
    assert.equal(hex(),'060061c3a96c616e');
    const short=read(),p=s.pointers.stack(3);
    assert.equal(s.dataStreams.call('DataStreamExtensions','ReadFixedStringUnsafe',null,[short,p,3]),0);
    assert.deepEqual(Array.from(s.pointers.bytes(p,3)),[0,0,0]);
    assert.equal(call(short,'get_HasFailedReads'),1);
    const tiny=setup(3);
    assert.equal(tiny.call(tiny.w,'WritePackedFixedString32Delta',str('abcdef'),str(''),tiny.model),0);
    assert.equal(tiny.w.bits,0);
});
