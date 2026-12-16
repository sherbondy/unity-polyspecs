import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {deflateRawSync} from 'node:zlib';
import {polyScene,runtimeSource} from '../tools/runtime.mjs';
import {verifyTexture} from '../tools/texture-evidence.mjs';

function sample(doc={},adapter={}){
    const s=polyScene({v:1,nodes:[],types:{},buffers:true,pixels:true,...doc},[],
        {bytes:str=>Buffer.from(str,'base64'),...adapter});
    const call=(method,t,args=[],type='',spec)=>s.call('Texture2D',method,t,args,type,'',spec);
    return {s,call};
}
test('imported pixel blocks decode lazily at source resolution with independent identities',()=>{
    const bytes=Buffer.alloc(8*8*4);
    for(let i=0;i<bytes.length;i++)bytes[i]=i%8;
    const info={width:4,height:4,sourceWidth:8,sourceHeight:8,readable:true,format:4,
        byteCount:bytes.length,block:'data',wrap:1,filter:1};
    const sent=[];
    const {s,call}=sample({textureInfo:{a:{...info,name:'A'},b:{...info,name:'B',image:'a'}},
        pixelBlocks:{data:deflateRawSync(bytes).toString('base64')}},
        {upload(t,rgba){sent.push([t.id,t.width,t.height,rgba?.length])}});
    const a=s.visual.texture('a'),b=s.visual.texture('b');
    assert.notEqual(a,b);
    assert.equal(s.visual.texture('a'),a);
    assert.equal(a.data,undefined);
    assert.equal(s.call('Texture','get_isReadable',a,[]),1);
    assert.equal(s.call('Texture','get_width',a,[]),8);
    const first=call('GetRawTextureData',a);
    assert.deepEqual(Buffer.from(first),bytes);
    first[2]=255;
    const view=call('GetPixelData',a,[0],'System.Byte','Byte');
    assert.equal(s.buffers.get(view,2),2);
    s.buffers.put(view,2,120);
    assert.equal(call('GetPixels32',a)[0].b,120);
    assert.equal(b.data,undefined);
    assert.equal(call('GetPixels32',b)[0].b,2);
    call('Apply',a,[false,false]);
    assert.deepEqual(sent,[['a',8,8,256]]);
    assert.equal(s.pixels.pool.a,a);
    assert.equal(s.pixels.pool.b,undefined);
    assert.equal(b.width,4);
    assert.equal(s.buffers.get(view,2),120);
    call('Apply',a,[false,true]);
    assert.throws(()=>s.buffers.get(view,2),/disposed/);
    assert.equal(s.call('Texture','get_isReadable',a,[]),0);
    assert.throws(()=>call('GetRawTextureData',a),/readable/);
    assert.throws(()=>call('Reinitialize',a,[2,2]),/readable/);
    assert.equal(s.call('Texture','get_isReadable',b,[]),1);
});
test('native views honor packed offsets, nested fields, mip offsets, subarray copies and invalidation',()=>{
    const {s,call}=sample(),p=call('.ctor',null,[4,4,4,true]);
    const record=[4,'Packed',[['a',0,'Byte'],['b',1,[2,'Small',[['value',0,'UInt16']]]],['c',3,'Byte']]];
    const bytes=call('GetRawTextureData',p,[],'System.Byte','Byte');
    const words=call('GetPixelData',p,[1],'Packed',record);
    const B=s.buffers;
    assert.equal(B.count(bytes),84);assert.equal(B.count(words),4);
    B.put(words,2,{a:3,b:{value:0x1234},c:6});
    assert.deepEqual(Array.from(B.toArray(bytes)).slice(72,76),[3,52,18,6]);
    B.put(bytes,74,140);
    assert.equal(B.get(words,2).b.value,0x8c34);
    const word=B.call('Unity.Collections.NativeArray`1','GetSubArray',words,[2,1]);
    call('SetPixelData',p,[word,2,0],'Packed',record);
    assert.deepEqual(Array.from(B.toArray(bytes)).slice(80),[3,52,140,6]);
    assert.throws(()=>call('GetPixelData',p,[2],'Invalid',[3,'Invalid',[]]),/multiple/);
    assert.throws(()=>call('SetPixelData',p,[word,1,0],'Packed',record),/short/);
    assert.throws(()=>call('GetPixel',p,[0,0,3]),/mip level/);
    assert.equal(call('Reinitialize',p,[0,0]),0);
    assert.equal(B.get(bytes,74),140);
    assert.equal(call('Reinitialize',p,[8,4]),1);
    for(const v of [words,bytes,word])assert.throws(()=>B.get(v,0),/disposed/);
    assert.equal(p.mipmapCount,4);
});
test('CPU read/write supports shared uploads, packed blocks and signed high dynamic range',()=>{
    const {call}=sample();
    const rgb=call('.ctor',null,[4,4,10,false]);
    call('LoadRawTextureData',rgb,[[0,248,224,7,0xe4,0,0,0]]);
    const a=call('GetPixels32',rgb);
    assert.deepEqual(Array.from(a.slice(0,4),p=>[p.r,p.g,p.b]),[[255,0,0],[0,255,0],[170,85,0],[85,170,0]]);
    const alpha=call('.ctor',null,[4,4,12,false]);
    call('LoadRawTextureData',alpha,[[0,255,0x88,0x46,0,0,0,0,0,0,255,255,0,0,0,0]]);
    assert.deepEqual(Array.from(call('GetPixels32',alpha).slice(0,5),p=>p.a),[0,255,51,102,153]);
    assert.throws(()=>call('LoadRawTextureData',alpha,[[1]]),/short/);
    const fp=call('.ctor',null,[4,1,17,false]);
    call('SetPixel',fp,[0,0,{r:-50000,g:.33,b:2**-24,a:.5}]);
    const r=call('GetPixel',fp,[0,0]);
    assert.equal(r.b,2**-24);assert.equal(r.a,.5);assert(r.r<-49900);
    const blank=call('.ctor',null,[2,2,1,false]);
    call('SetPixel',blank,[1,1,{a:.75,r:1,g:0,b:1}]);
    assert.deepEqual(Array.from(call('GetRawTextureData',blank)),[0,0,0,191]);
    assert.equal(call('GetPixel',blank,[1,1]).r,1);
    assert.equal(call('GetPixels32',blank)[3].r,0);
});
test('raw deflate accepts stored, fixed and dynamic blocks and rejects corrupted lengths or distances',()=>{
    const inflate=runInNewContext(runtimeSource+'\npolyInflate');
    for(const n of [1,257,65537,262144]){
        const buf=Buffer.alloc(n);
        for(let i=0;i<n;i++)buf[i]=(i^(i>>5))%83;
        for(const settings of [{level:0},{strategy:4},{level:9}]){
            const data=deflateRawSync(buf,settings);
            assert.deepEqual(Buffer.from(inflate(data,n)),buf);
            assert.throws(()=>inflate(data,n-1),/deflate/);
            assert.throws(()=>inflate(data.subarray(0,-1),n),/deflate/);
        }
    }
    assert.throws(()=>inflate([7],3),/deflate/);
    assert.throws(()=>inflate([3,2,0],3),/deflate/);
    assert.throws(()=>inflate([],16777217),/size/);
});
test('Unity and signed Lens compare all 21 formats with separate CPU and renderer checks',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/texels.json'));
    assert(verifyTexture(proof)<1e-5);
    for(const change of [
        p=>p.comparison.checks--,
        p=>p.comparison.count--,
        p=>p.comparison.sources={},
        p=>p.comparison.reference=p.comparison.reference.slice(4),
        p=>{const b=Buffer.from(p.comparison.simulator,'base64');b.writeFloatLE(33,32);p.comparison.simulator=b.toString('base64')},
        p=>p.errors++
    ]){
        const edited=structuredClone(proof);change(edited);
        assert.throws(()=>verifyTexture(edited));
    }
});
