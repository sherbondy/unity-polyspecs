import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import test from 'node:test';
import {polyScene} from '../tools/runtime.mjs';

const build=(images=null,doc={})=>{
    const uploads=[];
    const s=polyScene({v:1,dt:.02,types:{},pixels:true,imageAPI:true,atlasAPI:true,buffers:true,nodes:[],...doc},
        [],{images,upload:(t,b)=>uploads.push([t.id,b?.slice()])});
    const texture=(w,h,format=4,mips=false)=>s.call('Texture2D','.ctor',null,[w,h,format,mips]);
    const px=(x,name,...args)=>s.call('Texture2D',name,x,args);
    const api=(name,...args)=>s.call('ImageConversion',name,null,args);
    const fill=(t,r,g,b,a=255)=>px(t,'SetPixels32',Array.from({length:t.width*t.height},()=>({r,g,b,a})));
    return {s,px,api,texture,uploads,fill};
};

const host=resolve(process.env.POLYSPECS_IMAGE_DRIVER||'.work/image-sdk/image_tests');
const native=existsSync(host);
if(process.env.POLYSPECS_IMAGE_DRIVER)assert.ok(native,'Missing host image driver');
function convert(header,pixels){
    const input=Buffer.concat([Buffer.from(header.buffer),Buffer.from(pixels)]);
    const run=spawnSync(host,['--bridge'],{input,maxBuffer:22*1024*1024});
    if(run.status===1)return null;
    assert.equal(run.status,0,String(run.error||run.stderr));
    assert.ok(run.stdout.length>32);
    for(let i=0;i<8;i++)header[i]=run.stdout.readInt32LE(4*i);
    return new Uint8Array(run.stdout.subarray(32));
}
function verifyRects(rects,W,H,padding){
    for(let i=0;i<rects.length;i++){
        const a=rects[i];
        assert.ok(a.x>=0&&a.y>=0&&a.width>0&&a.height>0&&a.x+a.width<=W&&a.y+a.height<=H);
        for(let j=0;j<i;j++){
            const b=rects[j];
            assert.ok(a.x>=b.x+b.width+padding||b.x>=a.x+a.width+padding||
                a.y>=b.y+b.height+padding||b.y>=a.y+a.height+padding);
        }
    }
}

test('Texture2D atlas generation keeps input order, reserves padding and rejects overlapping layouts',()=>{
    const {px}=build();
    let state=7239;
    const random=()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state>>>24};
    const entries=[];
    for(let n=1;n<=64;n++){
        const sizes=Array.from({length:n},()=>({x:1+random()%13,y:1+random()%16}));
        const padding=random()%4;
        assert.equal(px(null,'GenerateAtlas',sizes,padding,256,entries),1);
        assert.equal(entries.length,n);
        verifyRects(entries,256,256,padding);
        for(let i=0;i<n;i++){
            assert.equal(entries[i].width,sizes[i].x);
            assert.equal(entries[i].height,sizes[i].y);
        }
    }
    assert.equal(px(null,'GenerateAtlas',[{x:10,y:10},{x:10,y:10}],1,20,entries),0);
    assert.throws(()=>px(null,'GenerateAtlas',null,1,8,entries));
});

test('Packing consumes the original CPU images, invalidates old views, rebuilds mips and uploads once',()=>{
    const {s,px,texture,uploads,fill}=build();
    const atlas=texture(2,2),old=s.call('Texture2D','GetPixelData',atlas,[0],'Byte','','Byte');
    const tiles=[texture(12,6,4,true),texture(7,9,3),texture(4,5,5)];
    const colors=[[255,6,5,123],[28,30,178,255],[0,177,167,58]];
    tiles.forEach((t,i)=>fill(t,...colors[i]));
    const uv=px(atlas,'PackTextures',tiles,2,64,false);
    assert.equal(uv.length,3);
    assert.equal(old.block.live,false);
    assert.equal(atlas.format,4);
    assert.equal(atlas.mipmapCount,Math.floor(Math.log2(Math.max(atlas.width,atlas.height)))+1);
    assert.ok(px(atlas,'GetPixels32',1).some(c=>c.a>0));
    assert.equal(uploads.filter(row=>row[1]).length,1);
    for(const [i,r] of uv.entries()){
        const x=Math.floor((r.x+r.width/2)*atlas.width),y=Math.floor((r.y+r.height/2)*atlas.height);
        const p=px(atlas,'GetPixels32',x,y,1,1,0)[0];
        const pixel=px(atlas,'GetPixels32')[y*atlas.width+x];
        assert.deepEqual([pixel.r,pixel.g,pixel.b,pixel.a],colors[i]);
        assert.deepEqual([p.r,p.g,p.b,p.a],colors[i]);
    }
    // The three thin tiles cannot shrink enough to fit with a gutter.
    // A failed request must leave the old pixels and readability alone.
    const prior=atlas.data,live=s.call('Texture2D','GetPixelData',atlas,[0],'Byte','','Byte');
    assert.equal(px(atlas,'PackTextures',tiles,1,8,true),null);
    assert.equal(px(atlas,'get_isReadable'),1);
    assert.equal(atlas.data,prior);
    assert.equal(live.block.live,true);
    const pair=[texture(15,15),texture(15,15)];
    pair.forEach((t,i)=>fill(t,...colors[i]));
    const smaller=px(atlas,'PackTextures',pair,1,8,true);
    assert.deepEqual(Array.from(smaller,q=>[q.x*8,q.y*8,q.width*8,q.height*8]),[[0,0,3,3],[4,0,3,3]]);
    assert.deepEqual([atlas.width,atlas.height],[8,8]);
    assert.equal(live.block.live,false);
    assert.equal(px(atlas,'get_isReadable'),0);
    assert.throws(()=>px(atlas,'GetPixels32'));
    assert.ok(tiles.every(t=>t.data));
});

test('Atlas UVs address the right source texels after sorting, clipping and resizing',()=>{
    const {px,texture,fill}=build();
    let seed=40782;
    function between(max){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        return (seed>>>16)%max;
    }
    // Vary both aspect and area. A legal layout can change between
    // platforms. What matters is that all source tiles sample correctly.
    let success=0,resized=0;
    for(let i=0;i<90;i++){
        const padding=i%5,atlas=texture(2,2),cap=16<<(i%3);
        const inputs=Array.from({length:2+between(7)},(_,j)=>{
            const src=texture(1+between(22),1+between(22));
            fill(src,24+j*17,53+j,89+j*3,198+j);
            return src;
        });
        const uv=px(atlas,'PackTextures',inputs,padding,cap);
        if(!uv){
            assert.equal(atlas.width,2);
            assert.equal(atlas.height,2);
            continue;
        }
        success++;
        const {width:w,height:h}=atlas;
        assert.ok(w<=cap&&h<=cap);
        const out=px(atlas,'GetPixels32');
        const rects=uv.map(r=>({x:r.x*w,y:r.y*h,width:r.width*w,height:r.height*h}));
        verifyRects(rects,w,h,padding);
        for(const [j,r] of rects.entries()){
            assert.ok(Object.values(r).every(Number.isInteger));
            if(r.width!==inputs[j].width||r.height!==inputs[j].height)resized++;
            const expected=[24+j*17,53+j,89+j*3,198+j];
            for(let y=0;y<r.height;y++)for(let x=0;x<r.width;x++){
                const p=out[(r.y+y)*w+r.x+x];
                assert.deepEqual([p.r,p.g,p.b,p.a],expected);
            }
        }
    }
    assert.ok(success>50&&resized>10);
});

test('GenerateAtlas allocates a fixed square, PackTextures reuses repeated inputs and reserves edge padding',()=>{
    const {px,texture,fill}=build();
    const rs=[];
    assert.equal(px(null,'GenerateAtlas',[{x:8,y:4},{x:10,y:2},{x:6,y:6}],1,32,rs),1);
    assert.deepEqual(Array.from(rs,q=>[q.x,q.y,q.width,q.height]),[[0,0,8,4],[9,0,10,2],[0,5,6,6]]);
    const atlas=texture(2,2),left=texture(1,1),right=texture(1,1);
    fill(left,121,28,11);fill(right,20,211,230);
    const rects=px(atlas,'PackTextures',[left,right,left],2,16,false);
    assert.deepEqual([atlas.width,atlas.height],[4,8]);
    assert.deepEqual(Array.from(rects,r=>[r.x*4,r.y*8,r.width*4,r.height*8]),
        [[0,0,1,1],[0,3,1,1],[0,0,1,1]]);
    const values=px(atlas,'GetPixels32');
    assert.deepEqual([values[0].r,values[12].g],[121,211]);
    assert.notEqual(rects[0],rects[2]);
});

test('Strided input and native element layouts are checked before invoking any codec',()=>{
    const {s,api,px,texture}=build();
    const t=texture(2,2);
    assert.equal(api('get_EnableLegacyPngGammaRuntimeLoadBehavior'),0);
    api('set_EnableLegacyPngGammaRuntimeLoadBehavior',true);
    assert.equal(api('get_EnableLegacyPngGammaRuntimeLoadBehavior'),1);
    assert.equal(build().api('get_EnableLegacyPngGammaRuntimeLoadBehavior'),0);
    const call=(data,w,h,stride)=>s.call('ImageConversion','EncodeNativeArrayToPNG',null,
        [data,8,w,h,stride],'Byte','','Byte');
    const buf=s.buffers.borrow(new Uint8Array(16),1);
    assert.throws(()=>call(buf,2,2,7),/stride/);
    assert.throws(()=>call(buf,2,2,12),/too short/);
    assert.throws(()=>call(buf,90000,2,0));
    assert.throws(()=>api('EncodeToPNG',t),/native image module/);
    assert.throws(()=>api('EncodeToPNG',texture(4,4,10)),/block-compressed/);
    assert.equal(api('LoadImage',t,[]),0);
    assert.equal(px(t,'get_isReadable'),1);
});

test('PNG preserves orientation and alpha. Failed loads replace the texture. JPEG discards alpha.',{skip:!native},()=>{
    const {s,api,px,texture}=build(convert);
    const t=texture(7,5),copy=texture(8,4,4,true);
    const values=Array.from({length:35},(_,i)=>({r:i*7,g:255-i*3,b:45,a:i*5}));
    px(t,'SetPixels32',values);
    const encoded=api('EncodeToPNG',t);
    assert.deepEqual([...encoded.slice(0,4)],[137,80,78,71]);
    assert.equal(api('LoadImage',copy,encoded,false),1);
    assert.deepEqual([copy.width,copy.height,copy.mipmapCount,copy.format],[7,5,3,5]);
    assert.deepEqual(Array.from(copy.data.subarray(0,8)),[0,0,255,45,5,7,252,45]);
    assert.equal(JSON.stringify(px(copy,'GetPixels32')),JSON.stringify(values));
    const borrowed=s.call('Texture2D','GetPixelData',copy,[0],'Byte','','Byte');
    assert.equal(api('LoadImage',copy,encoded.slice(0,18),false),0);
    assert.equal(borrowed.block.live,false);
    assert.deepEqual([copy.width,copy.height,copy.mipmapCount,copy.format],[8,8,1,3]);
    const error=px(copy,'GetPixels32');
    assert.equal(error.filter(c=>c.r===255&&c.g===0&&c.b===0).length,20);
    assert.equal(error.filter(c=>c.g===255&&c.b===255).length,44);
    assert.equal(Array.from({length:8},(_,y)=>error.slice(y*8,y*8+8).map(c=>c.g?'w':'r').join('')).join('/'),
        'wwwrrwww/wwwrrwww/wwwwwwww/wwwrrwww/wwwwrrww/wrrwwrrw/wrrwwrrw/wwrrrrww');
    const tga=api('EncodeToTGA',t);
    assert.deepEqual([...tga.slice(18,22)],[45,255,0,0]);
    assert.equal(api('LoadImage',copy,tga),0);
    const jpg=api('EncodeToJPG',t,97);
    assert.equal(api('LoadImage',copy,jpg,false),1);
    assert.equal(borrowed.block.live,false);
    assert.equal(copy.format,3);
    const colors=px(copy,'GetPixels32');
    // Halftone stage 0, Unity 6000.7.1f1 player. Compare every channel
    // including the unpaired right column and bottom row after JPEG 4:2:0.
    assert.deepEqual(Array.from(colors, c=>[c.r,c.g,c.b,c.a]).flat(), [
        22,245,43,255,25,243,43,255,32,240,43,255,38,238,43,255,45,234,44,255,51,232,43,255,59,229,45,255,
        57,230,44,255,60,228,44,255,67,225,44,255,74,223,43,255,81,219,45,255,89,217,44,255,95,214,46,255,
        100,211,44,255,103,210,42,255,111,207,45,255,117,205,43,255,125,202,46,255,132,199,44,255,137,196,46,255,
        149,191,45,255,154,189,43,255,161,185,45,255,167,184,44,255,174,180,46,255,180,177,44,255,186,175,47,255,
        175,181,45,255,178,180,45,255,187,177,46,255,193,174,46,255,200,170,46,255,207,168,47,255,212,165,47,255
    ]);
    assert.equal(api('LoadImage',copy,encoded,true),1);
    assert.equal(px(copy,'get_isReadable'),0);
    assert.equal(api('LoadImage',copy,jpg),1);
    assert.equal(px(copy,'get_isReadable'),0);
    for(const bytes of [null,[],tga,encoded.slice(0,9),[6,10,9,17]]){
        const dst=texture(4,4);
        assert.equal(api('LoadImage',dst,bytes,true),0);
        assert.deepEqual([dst.width,dst.height,dst.format,px(dst,'get_isReadable')],[8,8,3,0]);
    }
});

test('Array and NativeArray image conversion honor odd row strides and independent ownership', {skip:!native},()=>{
    const {s,texture,api,px}=build(convert,{types:{$storage:{'Byte[]':'Byte'}}});
    const values=[10,20,30,40,120,121,122,123,88,89,90,91,92,40,50,60,70,71,72,73,74];
    const tile=texture(2,2);
    const bytes=s.buffers.borrow(Uint8Array.from(values),1);
    const output=s.call('ImageConversion','EncodeNativeArrayToPNG',null,[bytes,8,2,2,13],'Byte','','Byte');
    assert.ok(output.owns);
    assert.equal(api('LoadImage',tile,s.buffers.toArray(output),false),1);
    const colors=px(tile,'GetPixels32');
    assert.deepEqual(Array.from(colors,c=>[c.r,c.a]),[[10,40],[120,123],[40,70],[71,74]]);
    const copy={...output};
    s.buffers.dispose(output);
    assert.throws(()=>s.buffers.get(copy,0));
    assert.equal(s.buffers.get(bytes,0),10);
});

test('HDR samples preserve range, channel order and precision across each EXR compression mode', {skip:!native},()=>{
    const {api,px,texture}=build(convert);
    const t=texture(3,2,20),copy=texture(1,1);
    const data=Array.from({length:6},(_,i)=>({r:i-.5,g:i*4,b:-.25,a:.875}));
    px(t,'SetPixels',data);
    for(const flag of [0,1,2,3,4,5,8,9]){
        const encoded=api('EncodeToEXR',t,flag);
        assert.equal(api('LoadImage',copy,encoded,false),1);
        assert.deepEqual([copy.format,copy.width,copy.height],[20,3,2]);
        assert.equal(JSON.stringify(px(copy,'GetPixels')),JSON.stringify(data));
    }
});

test('Compress builds every mip, including partial blocks, and preserves single or paired channel data',{skip:!native},()=>{
    const {api,texture,px,fill}=build(convert);
    for(const [from,to] of [[63,26],[62,27],[3,10],[4,12]]){
        for(const n of [2,7,9]){
            const odd=texture(n,4,from,true);
            const data=odd.data;
            px(odd,'Compress',true);
            assert.equal(odd.format,from);
            assert.equal(odd.data,data);
        }
        const t=texture(12,8,from,true);
        fill(t,194,137,55,100);
        px(t,'Apply');
        px(t,'Compress',true);
        assert.equal(t.format,to);
        const raw=t.data;
        for(let m=0;m<t.mipmapCount;m++){
            const c=px(t,'GetPixels32',m)[0];
            assert.ok(Math.abs(c.r-194)<8);
            if(from!==63)assert.ok(Math.abs(c.g-137)<8);
            if(from===4)assert.ok(Math.abs(c.a-100)<4);
        }
        px(t,'Compress',false);
        assert.equal(t.data,raw);
    }
    for(const [w,h] of [[7,5],[2,4],[4,6],[11,11]]){
        const dest=texture(8,8,10,true);
        assert.equal(api('LoadImage',dest,api('EncodeToPNG',texture(w,h))),0);
        assert.deepEqual([dest.width,dest.height,dest.format,dest.mipmapCount],[8,8,3,1]);
    }
    const x=texture(8,4),target=texture(8,8,12,true);
    fill(x,19,159,48,72);
    assert.equal(api('LoadImage',target,api('EncodeToPNG',x),false),1);
    assert.equal(target.format,12);
    const atlas=texture(1,1);
    const rects=px(atlas,'PackTextures',[target,target],0,32,false);
    assert.equal(rects.length,2);
    assert.equal(atlas.format,12);
    assert.deepEqual(rects[0],rects[1]);
    assert.notEqual(rects[0],rects[1]);
    const other=texture(8,4);
    fill(other,19,159,48,72);
    const packed=px(atlas,'PackTextures',[other,x,other],1,32,false);
    assert.equal(atlas.format,4);
    assert.deepEqual(packed[0],packed[2]);
    assert.notDeepEqual(packed[0],packed[1]);
    assert.equal(packed[0].width*atlas.width,8);
    assert.equal(packed[0].height*atlas.height,4);
    for(const fmt of [63,62]){
        const channel=texture(8,8,fmt);
        fill(channel,123,145,189);
        px(channel,'Compress',true);
        px(atlas,'PackTextures',[channel],1,32,false);
        assert.equal(atlas.format,4);
        assert.ok(Math.abs(px(atlas,'GetPixels32')[0].r-123)<4);
    }
});

test('LoadImage respects byte offsets and lengths in a ReadOnlySpan<byte>',{skip:!native},()=>{
    const {s,api,texture,fill,px}=build(convert,{spans:true});
    const src=texture(8,4),dst=texture(2,2);
    fill(src,179,41,67,221);
    const png=api('EncodeToPNG',src);
    const packet=[1,2,3,...png,0,0,0,0];
    const span=s.spans('System.ReadOnlySpan`1','.ctor',null,[packet,3,png.length],'Byte');
    assert.equal(api('LoadImage',dst,span),1);
    assert.deepEqual([dst.width,dst.height],[8,4]);
    const p=px(dst,'GetPixels32')[0];
    assert.deepEqual([p.r,p.g,p.b,p.a],[179,41,67,221]);
    const cut=s.spans(span.$type,'Slice',span,[0,9],'Byte');
    assert.equal(api('LoadImage',dst,cut),0);
    assert.equal(packet[0],1);
});
