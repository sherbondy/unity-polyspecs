import assert from 'node:assert/strict';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';
import {gzipSync,deflateRawSync,gunzipSync,inflateRawSync} from 'node:zlib';
import {runtimeSource} from '../tools/runtime.mjs';

const factory=runInNewContext(runtimeSource+'\npolyCompression');
function host(){
    const state={
        doc:{compression:['read','write']},
        exception:(msg,type)=>Object.assign(new Error(msg),{type}),
        method:(id,source)=>source[id],
        run:(fn,a)=>fn(...a),
        array:(size,n)=>Array(size).fill(n),
        step:()=>{if(++steps>200000)throw new Error('bounded stream stalled')}
    };
    let steps=0;
    return factory(state);
}
function source(bytes,step=4096){
    return {at:0,read(x,b,offset,count){
        const n=Math.min(bytes.length-x.at,step,count);
        for(let i=0;i<n;i++)b[offset+i]=bytes[x.at++];
        return n;
    }};
}
function compress(plain,gzip,flush=true){
    const call=host(),out=[];
    const stream={native:call('Create',[{write(x,bytes,offset,length){
        assert(length>0&&length<=4096);
        for(let i=0;i<length;i++)out.push(bytes[i+offset]);
    }},1,+gzip])};
    const split=plain.length>>1;
    call('WriteInternal',[stream,plain,0,split]);
    if(flush){
        call('Flush',[stream.native]);
        call('Flush',[stream.native]);
    }
    call('WriteInternal',[stream,plain,split,plain.length-split]);
    call('Dispose',[stream.native,1]);
    call('Dispose',[stream.native,1]);
    return Buffer.from(out);
}
function expand(bytes,gzip,chunk,ask){
    const call=host(),stream={native:call('Create',[source(bytes,chunk),0,+gzip])};
    const out=[],data=Array(ask+11).fill(473);
    for(;;){
        const n=call('ReadInternal',[stream,data,5,ask]);
        if(!n)break;
        assert(n>0&&n<=ask);
        assert.equal(data[4],473);assert.equal(data[ask+5],473);
        for(let i=0;i<n;i++)out.push(data[i+5]);
    }
    assert.equal(call('ReadInternal',[stream,data,5,1]),0);
    call('Dispose',[stream.native,1]);
    return Buffer.from(out);
}
let seed=1753;
const bytes=Buffer.from(Array.from({length:96253},()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed>>>24}));
for(const gzip of [false,true]){
    const write=gzip?gzipSync:deflateRawSync,read=gzip?gunzipSync:inflateRawSync;
    test((gzip?'Gzip':'Raw deflate')+' writes cross-decode in zlib after offset writes and sync flush',()=>{
        for(const data of [bytes,bytes.subarray(0,1),bytes.subarray(0,8192),Buffer.alloc(23321,53)])
            for(const flush of [false,true])assert.deepEqual(read(compress(data,gzip,flush)),data);
    });
    test((gzip?'Gzip':'Raw deflate')+' reads zlib dynamic, stored and fixed blocks through short reads',()=>{
        for(const data of [bytes,Buffer.alloc(32500,27),Buffer.from('π🥯\0'.repeat(400))])
            for(const opt of [{},{strategy:4},{level:0}]){
                const packed=write(data,opt);
                for(const [step,ask] of [[4096,65536],[3,83],[64,4096],[41,257]])
                    assert.deepEqual(expand(packed,gzip,step,ask),data);
            }
    });
}
test('Corrupt compression headers and invalid read counts report I/O errors',()=>{
    const io={type:'System.IO.IOException'};
    assert.throws(()=>expand(Buffer.from([7,255,0,0]),false,1,100),io);
    assert.throws(()=>expand(Buffer.from([1,2,3,4,255]),true,1,100),io);
    const call=host();
    const stream={native:call('Create',[{read(){return 4097}},0,0])};
    assert.throws(()=>call('ReadInternal',[stream,[0],0,1]),io);
    call('Dispose',[stream.native,1]);
});
