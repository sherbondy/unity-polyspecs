import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const {color}=polyMath(),red=color(1,0,0,1),green=color(0,1,0,1),blue=color(0,0,1,1);
function scene(linear=false){
    const s=polyScene({v:1,nodes:[],types:{},buffers:true,pixels:true,cubemaps:true,
        commands:true,targets:{linear},transfers:true,readback:true,scheduling:true,compute:{shaders:{}}},[]);
    const api=type=>(name,obj,...args)=>s.call(type,name,obj,args);
    const cmd=api('Rendering.CommandBuffer'),rt=api('RenderTexture'),tex=api('Texture2D'),cube=api('Cubemap');
    const graphics=(name,...args)=>s.call('Graphics',name,null,args);
    function target(w,h,automatic=true,dimension=2){
        const t=rt('.ctor',null,w,h,0,0);
        rt('set_dimension',t,dimension);
        rt('set_useMipMap',t,1);rt('set_autoGenerateMips',t,+automatic);
        rt('Create',t);return t;
    }
    function read(t,m=0,f=0){
        const r=s.call('Rendering.AsyncGPUReadback','Request',null,[t,m,null],'','',{texture:true});
        const query=(name,...args)=>s.call('Rendering.AsyncGPUReadbackRequest',name,r,args,'','',{layout:'Byte'});
        query('WaitForCompletion');
        assert.equal(query('get_hasError'),0);
        return Array.from(s.buffers.toArray(query('GetData',f)));
    }
    function fill(t,rgb){
        const a=new Uint8Array(4*t.width*t.height);
        for(let i=0;i<a.length;i+=4)a.set([...rgb,255],i);
        s.targets.uploaded(t,a);
    }
    return {s,tex,cube,cmd,rt,target,read,fill,graphics};
}

test('mip generation freezes explicit levels and recomputes automatic levels after subsequent draws',()=>{
    const {s,rt,target,read,fill,cmd,graphics}=scene();
    const t=target(8,4,false);
    assert.equal(s.call('Texture','get_mipmapCount',t,[]),4);
    fill(t,[10,20,30]);
    rt('GenerateMips',t);
    fill(t,[40,50,60]);
    assert.deepEqual(read(t,3),[10,20,30,255]);
    const b=cmd('.ctor',null);
    cmd('GenerateMips',b,t);
    assert.deepEqual(read(t,2),[10,20,30,255,10,20,30,255]);
    graphics('ExecuteCommandBuffer',b);
    assert.deepEqual(read(t,3),[40,50,60,255]);
    rt('set_autoGenerateMips',t,1);
    fill(t,[70,80,90]);assert.deepEqual(read(t,3),[70,80,90,255]);
    rt('Release',t);rt('set_width',t,2);rt('Create',t);
    fill(t,[0,1,2]);assert.deepEqual(read(t,2),[0,1,2,255]);
    assert.throws(()=>read(t,3),/mip level/);
});

test('render target copies address subresources and preserve pending CPU edits and sibling mips',()=>{
    const {rt,target,tex,read,fill,graphics}=scene();
    const t=target(8,4,false),dst=tex('.ctor',null,8,4,4,true);
    fill(t,[245,17,88]);rt('GenerateMips',t);
    tex('SetPixels',dst,Array(32).fill(blue));tex('Apply',dst);
    tex('SetPixel',dst,1,0,green,1);
    graphics('CopyTexture',t,0,1,0,0,2,1,dst,0,1,1,0);
    assert.deepEqual(read(dst,1).slice(0,12),[0,0,255,255,245,17,88,255,245,17,88,255]);
    assert.equal(tex('GetPixel',dst,1,0,1).g,1);
    graphics('CopyTexture',dst,0,1,t,0,1);
    assert.deepEqual(read(t,1),read(dst,1));
    assert.deepEqual(read(t,3),[245,17,88,255]);
    graphics('CopyTexture',dst,t);
    assert.deepEqual(read(t,3),[0,0,255,255]);
    assert.throws(()=>graphics('CopyTexture',dst,0,1,t,0,2),/mip level/);
});

test('R16 manual mips and subregions never pass through the display byte image',()=>{
    const {s,rt,target,read,graphics}=scene();
    const t=target(4,2,false),u=target(2,1,false);
    t.graphicsFormat=u.graphicsFormat=21;
    const raw=new Uint16Array([1,1,513,513,1,1,513,513]);
    s.targets.uploaded(t,null,raw);rt('GenerateMips',t);
    assert.deepEqual(read(t,1),[1,0,1,2]);
    assert.deepEqual(read(t,2),[1,1]);
    graphics('CopyTexture',t,0,1,u,0,0);
    assert.deepEqual(read(u),[1,0,1,2]);
    graphics('CopyTexture',t,0,1,0,0,1,1,u,0,0,1,0);
    assert.deepEqual(read(u),[1,0,1,0]);
});

test('ConvertTexture resamples uploaded pixels and only publishes on command execution',()=>{
    const {tex,cmd,graphics,read}=scene();
    const src=tex('.ctor',null,2,1,4,false),dst=tex('.ctor',null,4,1,14,true);
    tex('SetPixels',src,[red,blue]);tex('Apply',src);
    tex('SetPixels',dst,Array(4).fill(green));tex('Apply',dst);
    const b=cmd('.ctor',null);
    cmd('ConvertTexture',b,src,dst);
    tex('SetPixel',src,0,0,blue);
    assert.deepEqual(read(dst).slice(0,4),[0,255,0,255]);
    graphics('ExecuteCommandBuffer',b);
    assert.deepEqual(read(dst),[0,0,255,255,64,0,191,255,191,0,64,255,255,0,0,255]);
    assert.equal(tex('GetPixel',dst,0,0).g,1);
    assert.equal(graphics('ConvertTexture',src,2,dst,0),0);
    assert.equal(graphics('ConvertTexture',src,dst),1);
    assert.deepEqual(read(dst,2),[128,0,128,255]);
});

test('panorama reads all cube faces and keeps independent stereo bands',()=>{
    const {s,rt,target,read}=scene();
    const t=target(4,4,false,4),p=target(16,16);
    const paint=phase=>{
        for(let i=0;i<6;i++){
            const data=new Uint8Array(64);
            for(let j=0;j<data.length;j+=4)data.set([10+i,phase,0,255],j);
            s.cubes.write(t,i,data);
        }
    };
    paint(25);rt('GenerateMips',t);
    for(let i=0;i<6;i++)assert.deepEqual(read(t,2,i),[10+i,25,0,255]);
    rt('ConvertToEquirect',t,p,0);
    paint(120);rt('ConvertToEquirect',t,p,1);
    const pixels=read(p),row=(x,y)=>pixels.slice((x+16*y)*4,(x+16*y)*4+2);
    for(const [x,y,face] of [[0,4,5],[4,4,1],[8,4,4],[12,4,0],[4,0,3],[7,7,2]]){
        assert.deepEqual(row(x,y+8),[10+face,25]);
        assert.deepEqual(row(x,y),[10+face,120]);
    }
    assert.deepEqual(read(t,1,1).slice(0,4),[11,25,0,255]);
    rt('ConvertToEquirect',t,p,2);
    assert.deepEqual(read(p,4).slice(1),[120,0,255]);
    assert.throws(()=>rt('ConvertToEquirect',p,p,2),/cube render/);
});

test('an unapplied cube and array slice conversions maintain separate CPU storage',()=>{
    const {s,tex,cube,graphics,read}=scene();
    const c=cube('.ctor',null,4,4,true);
    cube('SetPixel',c,4,1,0,red,0);
    assert.equal(s.cubes.atlas(c,true).length,4*4*32);
    assert.deepEqual(read(c,0,4).slice(4,8),[0,0,0,0]);
    const src=tex('.ctor',null,3,2,4,false);
    tex('SetPixels',src,Array(6).fill(blue));tex('Apply',src,false,true);
    assert.equal(graphics('ConvertTexture',src,0,c,4),1);
    assert.deepEqual(read(c,1,4).slice(0,4),[0,0,255,255]);
    assert.deepEqual(read(c,2,0),[0,0,0,0]);
    assert.equal(cube('GetPixel',c,4,1,0,0).r,1);
    const arr=s.compute.images.call('Texture2DArray','.ctor',null,[4,4,6,4,true,false],
        'Int32/Int32/Int32/TextureFormat/Boolean/Boolean');
    assert.equal(graphics('ConvertTexture',c,4,arr,1),1);
    assert.deepEqual(read(arr,2,1),[0,0,255,255]);
    assert.deepEqual(read(arr,2,4),[0,0,0,0]);
    assert.equal(graphics('ConvertTexture',c,arr),1);
    assert.deepEqual(read(arr,2,4),[0,0,255,255]);
    assert.deepEqual(read(arr,2,1),[0,0,0,0]);
    assert.equal(graphics('ConvertTexture',c,src),0);
});

test('sRGB transfer mips average light and leave the alpha channel linear',()=>{
    const {s,target,read}=scene(true);
    const t=target(2,1);
    t.sRGB=true;
    s.targets.uploaded(t,Uint8Array.of(0,0,0,0,255,255,255,255));
    assert.deepEqual(read(t,1),[188,188,188,128]);
});

test('panorama waits for both camera submissions without running a second Unity update',()=>{
    const passes=[],frames=[],images=new Map();
    const s=polyScene({v:1,camera:1,types:{Grab:{Update:0}},renderSteps:[0],targets:{},hasDisplay:true,
        cubemaps:true,pixels:true,transfers:true,buffers:true,aspect:1,
        nodes:[{id:1,camera:true,tag:'MainCamera',p:[0,0,-10]},
            {id:2,camera:true,p:[1,2,-3],projection:{enabled:false}},
            {id:3,name:'Client',scripts:[{type:'Grab',enabled:true}]}]},[function* (r){
                frames.push(r.time.frameCount);
                const camera=r.map[2].components.Camera;
                assert.equal(r.call('Camera','RenderToCubemap',camera,[cube,63]),1);
                yield* r.pixelCall('RenderTexture','ConvertToEquirect',cube,[view,2]);
                frames.push(r.time.frameCount);
            }],{deferDraw:true,drawReady:item=>images.has(item.id),readTexture:item=>images.get(item.id),
            sync:state=>{
                const group=state.targets.passes();
                if(group.length)passes.push(Array.from(group,pass=>pass.face.face));
                for(const pass of group)images.set(pass.face.id,new Uint8Array(16).fill(10+pass.face.face));
            }});
    const rt=(name,t,...args)=>s.call('RenderTexture',name,t,args);
    const cube=rt('.ctor',null,2,2,0,0),view=rt('.ctor',null,16,8,0,0);
    rt('set_dimension',cube,4);
    s.tick(1/60);
    assert.deepEqual(frames,[1]);assert.equal(s.waitingForRender,true);
    s.tick(.2);
    assert.deepEqual(frames,[1]);assert.equal(s.waitingForRender,true);
    s.tick(.3);
    assert.deepEqual(passes,[[0,1,2],[3,4,5]]);
    assert.deepEqual(frames,[1,1]);
    assert.deepEqual([...new Set(view.cpu)].sort(),[10,11,12,13,14,15]);
    assert.equal(s.waitingForRender,false);
});

test('native read-only import uses the full GPU layout instead of the resized display preview',()=>{
    const {tex,read,graphics}=scene();
    const asset={id:'a',graphicsFormat:8,format:3,sourceWidth:2,width:1,height:1,
        mipmapCount:1,byteCount:8,fill:77,readable:false,
        gpuLayout:{levels:[{width:2,height:1,offset:0,length:8}],blockWidth:1,blockHeight:1,stride:4}};
    const dst=tex('.ctor',null,2,1,4,false);
    assert.equal(graphics('ConvertTexture',asset,dst),1);
    assert.deepEqual(read(dst),Array(8).fill(77));
    assert.equal(asset.data,undefined);
    tex('SetPixels',dst,[red,blue]);tex('Apply',dst,false,true);
    assert.equal(graphics('ConvertTexture',dst,asset),1);
    assert.deepEqual(read(asset),[255,0,0,255,0,0,255,255]);
    assert.equal(asset.readable,false);assert.equal(asset.format,3);
});

test('Panorama mip selection varies by latitude and keeps the previous manual levels',()=>{
    const {s,rt,target,read}=scene();
    const t=target(4,4,false,4),p=target(8,8),n=target(12,6);
    t.filter=0;
    function write(seed){
        for(let i=0;i<6;i++){
            const data=new Uint8Array(64);
            for(let j=0;j<data.length;j+=4)data.set([10+i,seed,0,255],j);
            s.cubes.write(t,i,data);
        }
    }
    write(25);rt('GenerateMips',t);write(120);
    rt('ConvertToEquirect',t,p,2);
    const pixels=read(p);
    for(let i=0;i<64;i++){
        const y=i>>3;
        assert.equal(pixels[i*4+1],y<2||y>=6?120:25);
    }
    rt('ConvertToEquirect',t,n,2);
    const frame=read(n);
    const row=(x,y)=>frame.slice((x+12*y)*4,(x+12*y)*4+2);
    assert.deepEqual(row(4,2),[11,25]);
    assert.deepEqual(row(7,3),[10,25]);
    assert.deepEqual(row(8,2),[10,120]);
    assert.deepEqual(row(8,5),[12,25]);
});

test('The first stereo write skips native readback but a previously drawn half survives',()=>{
    const {s,rt,target,read}=scene();
    const t=target(4,4,false,4),p=target(16,16,false);
    for(let i=0;i<6;i++)s.cubes.write(t,i,new Uint8Array(64).fill(56));
    let calls=0;
    s.adapter.readTexture=src=>{
        assert.equal(src,p);calls++;
        return new Uint8Array(16*16*4).fill(123);
    };
    rt('ConvertToEquirect',t,p,0);
    assert.equal(calls,0);
    const mono=read(p);
    assert.equal(mono.filter(x=>x===56).length,16*8*4);
    rt('ConvertToEquirect',t,p,1);
    assert.equal(calls,0);
    assert.ok(read(p).every(x=>x===56));
    s.targets.draw(p);
    rt('ConvertToEquirect',t,p,1);
    assert.equal(calls,1);
    assert.equal(read(p).filter(x=>x===123).length,16*8*4);
    rt('Release',p);rt('Create',p);
    rt('ConvertToEquirect',t,p,0);
    assert.equal(calls,1);
});
