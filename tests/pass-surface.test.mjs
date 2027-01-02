import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const R='Rendering.',C=R+'CommandBuffer',T='RenderTexture';
const identity=[1,0,0,0,0,0,1,0,0,0,0,0,1,0,0,0,0,0,1,0];
function offscreen(linear=false){
    const taps=[[1,0,.25],[0,0,.5],[-1,0,.25]];
    const s=polyScene({v:1,nodes:[],scale:100,origin:[0,0,0],rotation:[0,0,0,1],host:{},
        commands:true,materialOps:true,features:true,fullScreenPasses:true,pixels:true,transfers:true,pipelineHooks:true,
        targets:{linear,formats:{0:[0,8,4],7:[0,8,4],11:[11,52,52],2:[2,48,48]},z:-.5,w:.5,y:1,textureY:-1},blitKernels:{Seam:{passes:[taps],input:'_MainTex'}}},[]);
    const call=(x,n,...args)=>s.call(typeof x==='string'?x:x.$type,n,typeof x==='string'?null:x,args);
    const target=(w,h=1)=>call(T,'.ctor',w,h,0);
    const image=(a,w=a.length)=>{
        const t=target(w,a.length/w);
        s.targets.uploaded(t,Uint8Array.from(a.flatMap(x=>[x,x,x,255])));
        return t;
    };
    const red=t=>Array.from(s.targets.data(t)).filter((_,i)=>i%4===0);
    const mat=(grade=identity)=>({$type:'Material',values:{},shader:{name:'Invert'},$grade:grade});
    const seam={$type:'Material',values:{},shader:{name:'Seam'}};
    const cmd=call(C,'.ctor');
    const id=()=>call('Matrix4x4','get_identity');
    const execute=()=>call('Graphics','ExecuteCommandBuffer',cmd);
    return {s,call,target,image,red,mat,seam,cmd,id,execute};
}

test('independent color surfaces preserve repeated three-tap quantization',()=>{
    const {call,target,image,red,seam}=offscreen();
    const src=image([0,255,255,0,255,255,0,255]),temp=target(8),dst=target(8);
    call('Graphics','Blit',src,temp,seam);
    call('Graphics','Blit',temp,dst,seam,0);
    assert.deepEqual(red(temp),[64,191,191,128,191,191,128,191]);
    assert.deepEqual(red(dst),[96,159,175,159,175,175,159,175]);
    assert.deepEqual(red(src),[0,255,255,0,255,255,0,255]);
    assert.throws(()=>call('Graphics','Blit',src,src,seam));
    assert.throws(()=>call('Graphics','Blit',src,dst,seam,1));
});

test('color transforms distinguish quadratic and neighborhood coefficients',()=>{
    const {call,target,image,red,mat}=offscreen();
    const src=image([0,128,255,255]),dst=target(4);
    const coeff=Array(92).fill(0);
    coeff[20]=1;
    call('Graphics','Blit',src,dst,mat(coeff));
    assert.deepEqual(red(dst),[0,64,255,255]);
    coeff[20]=0;coeff[0]=1;coeff[60+4*4]=1;
    call('Graphics','Blit',src,dst,mat(coeff),0);
    assert.deepEqual(red(dst),[128,255,255,255]);
});

test('partial writes scale the source UV and preserve pixels outside the viewport',()=>{
    const {s,image,red,mat}=offscreen();
    const src=image([2,3,4,5]),dst=image([6,6,6,6,7,7,7,7],4);
    const viewport={x:1,y:1,width:2,height:1};
    const scaleBias={x:-.5,y:1,z:1,w:0};
    s.features.blit(src,dst,mat(),0,false,{viewport,scaleBias});
    assert.deepEqual(red(dst),[6,6,6,6,7,5,4,7]);
    const rev=dst.revision;
    for(const bad of [{...viewport,x:-1},{...viewport,width:5},{...viewport,y:.5}]){
        assert.throws(()=>s.features.blit(src,dst,mat(),0,false,{viewport:bad}));
        assert.equal(dst.revision,rev);
    }
});

test('projection globals are restored even when a draw throws and custom matrices persist',()=>{
    const {call,id,cmd,execute}=offscreen();
    const get=k=>call('Shader','GetGlobalMatrix',k);
    const m=id();m.m00=2;
    call('Shader','SetGlobalMatrix','unity_MatrixV',m);
    m.m00=5;
    call(cmd,'SetGlobalMatrix',call('Shader','PropertyToID','unity_MatrixV'),m);
    call(cmd,'SetGlobalMatrix','_History',m);
    call(cmd,'SetGlobalMatrix','unity_MatrixInvP',m);
    call(cmd,'DrawProcedural',id(),null,0,0,6,1);
    assert.throws(execute);
    assert.equal(get('unity_MatrixV').m00,2);
    assert.equal(get('unity_MatrixInvV').m00,.5);
    assert.equal(get('unity_MatrixVP').m22,-.5);
    assert.equal(get('unity_MatrixVP').m00,2);
    assert.equal(get('unity_MatrixInvP').m00,5);
    assert.equal(get('_History').m00,5);
});

test('scissors clip pixel centers without remapping a procedural draw or changing neighboring pixels',()=>{
    const {call,cmd,execute,id,image,mat,red}=offscreen();
    const src=image([20,40,60,80,100,120,140,160],4),dst=image(Array(24).fill(5),6);
    call('Shader','SetGlobalTexture','_BlitTexture',src);
    call(cmd,'SetRenderTarget',dst);
    call(cmd,'SetViewport',{x:1,y:1,width:4,height:2});
    const clip={$type:'Rect',$struct:true,x:2,y:2,width:2,height:1};
    call(cmd,'EnableScissorRect',clip);
    clip.width=0;
    call(cmd,'DrawProcedural',id(),mat(),0,0,3,1);
    execute();
    const e=Array(24).fill(5);
    e[14]=120;e[15]=140;
    assert.deepEqual(red(dst),e);
    call(cmd,'Clear');
    call(cmd,'SetRenderTarget',dst);
    call(cmd,'SetViewport',{x:1,y:1,width:4,height:2});
    call(cmd,'EnableScissorRect',{x:7,y:0,width:1,height:4});
    call(cmd,'DrawProcedural',id(),mat(),0,0,3,1);
    execute();
    assert.deepEqual(red(dst),e);
    call(cmd,'DisableScissorRect');
    call(cmd,'DrawProcedural',id(),mat(),0,0,3,1);
    execute();
    e.splice(7,4,20,40,60,80);e.splice(13,4,100,120,140,160);
    assert.deepEqual(red(dst),e);
});

test('offscreen scissor geometry preserves viewport projection, partial overlaps and empty intersections',()=>{
    const {s}=offscreen(),t={width:320,height:160},v={x:80,y:40,width:160,height:80};
    const region=(x,y,width,height)=>structuredClone(s.commands.region(t,v,{x,y,width,height}));
    assert.deepEqual(region(0,60,120,45),{
        drawViewport:[.25,.375,.125,.28125],drawCrop:[0,.25,.25,.5625]});
    assert.deepEqual(region(80,40,800,400),{
        drawViewport:[.25,.25,.5,.5],drawCrop:[0,0,1,1]});
    const empty=region(270,30,1,12);
    assert.equal(empty.drawViewport[2],0);
    assert.equal(empty.drawCrop[2],0);
    assert.throws(()=>{
        const {call,cmd,execute}=offscreen();
        call(cmd,'EnableScissorRect',{x:5,y:1,width:-1,height:5});
        execute();
    });
});

test('a command blit resets the viewport, keeps the current scissor and samples the original coordinates',()=>{
    const {call,cmd,execute,image,red}=offscreen();
    const src=image([20,40,60,80,100,120,140,160],4),dst=image(Array(8).fill(5),4);
    call(cmd,'SetRenderTarget',dst);
    call(cmd,'SetViewport',{x:0,y:0,width:1,height:1});
    call(cmd,'EnableScissorRect',{x:1,y:0,width:2,height:2});
    call(cmd,'SetRenderTarget',dst);
    call(cmd,'Blit',src,dst);
    execute();
    assert.deepEqual(red(dst),[5,40,60,5,5,120,140,5]);
    const old=red(dst);
    call(cmd,'Clear');
    call(cmd,'SetRenderTarget',dst);
    call(cmd,'EnableScissorRect',{x:22,y:3,width:2,height:2});
    call(cmd,'Blit',src,dst);
    execute();
    assert.deepEqual(red(dst),old);
    const other=image(Array(8).fill(7),4);
    call(cmd,'Blit',src,other);
    call(cmd,'SetRenderTarget',dst);
    call(cmd,'Blit',other,dst);
    execute();
    assert.deepEqual(red(other),red(src));
    assert.deepEqual(red(dst),red(src));
});

test('only partial viewport clears observe a scissor, including a disjoint rectangle',()=>{
    const {call,cmd,execute,image,red}=offscreen();
    const dst=image([4,8,12,16,20,24,28,32],4);
    call(cmd,'SetRenderTarget',dst);
    call(cmd,'SetViewport',{x:1,y:1,width:2,height:1});
    call(cmd,'EnableScissorRect',{x:0,y:0,width:1,height:1});
    call(cmd,'ClearRenderTarget',false,true,{$type:'Color',r:.5,g:0,b:0,a:1});
    execute();
    assert.deepEqual(red(dst),[4,8,12,16,20,24,28,32]);
    call(cmd,'EnableScissorRect',{x:2,y:1,width:2,height:1});
    call(cmd,'ClearRenderTarget',false,true,{$type:'Color',r:.5,g:0,b:0,a:1});
    execute();
    assert.deepEqual(red(dst),[4,8,12,16,20,24,128,32]);
    call(cmd,'SetRenderTarget',dst);
    call(cmd,'ClearRenderTarget',false,true,{$type:'Color',r:1,g:0,b:0,a:1});
    execute();
    assert.deepEqual(red(dst),Array(8).fill(255));
});

test('a built-in fullscreen fill uses the live color, independent of the source and clipped at pixel centres',()=>{
    const {s,call,cmd,execute,image,red}=offscreen();
    const src=image([23,45,67,89]),dst=image([11,12,13,14]);
    s.doc.unlitBlits={7:'Unlit/Color'};
    const mat=s.visual.asset({materialId:7,color:[1,0,0,1]});
    call(cmd,'SetRenderTarget',dst);
    call(cmd,'EnableScissorRect',{x:.501,y:0,width:2,height:1});
    call(cmd,'Blit',src,dst,mat,0);
    execute();
    assert.deepEqual(red(dst),[11,255,255,14]);
    call(mat,'set_color',{$type:'Color',r:.4,g:0,b:0,a:1});
    execute();
    assert.deepEqual(red(dst),[11,102,102,14]);
    const other=call('Material','.ctor',mat);
    call('Graphics','Blit',null,dst,other,-1);
    assert.deepEqual(red(dst),[102,102,102,102]);
    call('Graphics','Blit',src,dst,{$type:'Material',shader:{name:'Unlit/Texture'}},0);
    assert.deepEqual(red(dst),red(src));
});

function blitter(s,buffer,name,keys,...values){
    return s.features.call(R+'Blitter',name,null,[buffer,...values],'','','cmd '+keys);
}
test('Blitter switches explicit targets and samples a deferred destination using recorded UVs',()=>{
    const {s,call,cmd,execute,image,red}=offscreen();
    const a=image([10,30,50,70]),b=image([9,9,9,9,9,9]),c=image([5,5,5,5,5,5]);
    const src={$type:R+'RTHandle',rt:a},dst={$type:R+'RTHandle',rt:b};
    const area={x:1,y:0,width:4,height:1};
    blitter(s,cmd,'BlitCameraTexture','source destination destViewport mipLevel bilinear',src,dst,area,0,0);
    area.x=90;
    call(cmd,'SetRenderTarget',c);
    call(cmd,'SetViewport',{x:1,y:0,width:4,height:1});
    call(cmd,'EnableScissorRect',{x:2,y:0,width:3,height:1});
    const uv={x:-1,y:1,z:1,w:0};
    blitter(s,cmd,'BlitTexture','source scaleBias mipLevel bilinear',src,uv,0,0);
    uv.x=1;uv.z=0;
    assert.deepEqual(red(c),[5,5,5,5,5,5]);
    execute();
    assert.deepEqual(red(b),[9,10,30,50,70,9]);
    assert.deepEqual(red(c),[5,5,50,30,10,5]);
    assert.equal(s.targets.active,null);
    src.released=true;
    assert.throws(execute,/Released RTHandle/);
    assert.equal(s.targets.active,null);
});

test('Blitter point, bilinear and mip selection override the texture state and clamp edge samples',()=>{
    const {s,call,cmd,execute,target,image,red}=offscreen();
    const a=image([0,240]),point=target(4),linear=target(4),flipped=target(4);
    a.filter=1;
    const run=(b,scale,bias,mip,filter)=>blitter(s,cmd,'BlitCameraTexture',
        'source destination scaleBias mipLevel bilinear',a,b,{x:scale,y:1,z:bias,w:0},mip,filter);
    run(point,1,0,0,0);run(linear,1,0,0,1);run(flipped,-2,1.5,0,1);
    execute();
    assert.deepEqual(red(point),[0,0,240,240]);
    assert.deepEqual(red(linear),[0,60,180,240]);
    assert.deepEqual(red(flipped),[240,240,0,0]);
    call(cmd,'Clear');
    run(linear,1,0,1,0);
    execute();
    assert.deepEqual(red(linear),[0,0,240,240]);
    assert.throws(()=>run(point,1,0,NaN,0),/finite/);
    call(cmd,'Clear');
    const t=target(4,2);
    call(t,'set_useMipMap',1);
    s.targets.uploaded(t,Uint8Array.from([0,16,96,112,32,48,128,144].flatMap(x=>[x,0,0,255])));
    call(t,'GenerateMips');
    const sample=(dst,lod,filter)=>blitter(s,cmd,'BlitCameraTexture',
        'source destination mipLevel bilinear',t,dst,lod,filter);
    sample(point,1,0);sample(linear,.75,1);sample(flipped,8,1);
    execute();
    // PointClamp reads the base level on Metal. LinearClamp uses
    // bilinear taps from the nearest mip, clamped to the resident chain.
    assert.deepEqual(red(point),[32,48,128,144]);
    assert.deepEqual(red(linear),[24,48,96,120]);
    assert.deepEqual(red(flipped),[72,72,72,72]);
    call(cmd,'Clear');
    sample(point,.501,1);sample(linear,.55,1);sample(flipped,-1,1);
    execute();
    assert.deepEqual(red(point),[16,32,112,128]);
    assert.deepEqual(red(point),red(flipped));
    assert.deepEqual(red(linear),[24,48,96,120]);
});

test('a material pass reads and updates float and half storage without clipping HDR at the display copy',()=>{
    const {s,call,mat,cmd,execute}=offscreen();
    const wide=id=>call(T,'.ctor',3,1,0,id);
    const floats=t=>Array.from(new Float32Array(Uint8Array.from(s.transfers.download(t,0).data).buffer));
    const a=wide(11),b=wide(2),c=wide(11);
    const clear=(t,r,g,b,a)=>{
        call(cmd,'SetRenderTarget',t);call(cmd,'ClearRenderTarget',0,1,{r,g,b,a});
    };
    clear(a,3.125,-.25,.25,1.75);clear(b,9,-2,.75,.875);
    call(cmd,'EnableScissorRect',{x:1,y:0,width:1,height:1});
    const grade=identity.slice();grade[0]=2;grade[9]=.125;grade[12]=-2;
    call(cmd,'Blit',a,b,mat(grade),0);
    call(cmd,'Blit',b,c,mat(),0);
    execute();
    const edge=[9,-2,.75,.875],middle=[6.25,-.125,-.5,1.75];
    assert.deepEqual(floats(c),[...edge,...middle,...edge]);
    assert.deepEqual(floats(a),Array(3).fill([3.125,-.25,.25,1.75]).flat());
});

test('a Blitter copy material chooses point or bilinear at execution and accepts explicit target identifiers',()=>{
    const {s,call,cmd,execute,target,image,red}=offscreen();
    const material=s.features.call(R+'Blitter','GetBlitMaterial',null,[2,0]);
    const src=image([120,240]),point=target(4),linear=target(4);
    const id=texture=>({$type:R+'RenderTargetIdentifier',texture});
    const blit=(dst,pass)=>blitter(s,cmd,'BlitTexture','source destination material pass',id(src),id(dst),material,pass);
    blit(point,0);blit(linear,1);
    execute();
    assert.deepEqual(red(point),[120,120,240,240]);
    assert.deepEqual(red(linear),[120,150,210,240]);
    call(cmd,'Clear');blit(point,2);
    assert.throws(execute,/pass/i);
});

test('Metal half targets narrow shader colors toward zero without changing CPU half conversion',()=>{
    const {s,call,cmd,execute}=offscreen();
    const float=call(T,'.ctor',2,1,0,11),half=call(T,'.ctor',2,1,0,2);
    call(cmd,'SetRenderTarget',float);
    const v=1+15/16384;
    call(cmd,'ClearRenderTarget',0,1,{r:v,g:-v,b:31.7,a:1});
    blitter(s,cmd,'BlitCameraTexture','source destination mipLevel bilinear',float,half,0,1);
    execute();
    const bytes=Uint8Array.from(s.transfers.download(half,0).data);
    assert.deepEqual(Array.from(new Uint16Array(bytes.buffer)).slice(0,4),[0x3c00,0xbc00,0x4fec,0x3c00]);
});

// Compiled UnityCG vert_img pass. The source sampler belongs to the input
// texture. Both command buffers and immediate draws must keep its filtering.
const imageGrade={"outputs":[[[11],0,0,0,0,0,[12],0,0,0,0,0,[13],0,0,0,0,0,1,0]],"ops":[["u",0,0],["u",0,1],["u",0,2],["u",0,3],["u",1,0],["-",[0],1],["-",[1],1],["-",[2],1],["*",[5],[4]],["*",[6],[4]],["*",[7],[4]],["+",1,[8]],["+",1,[9]],["+",1,[10]]],"parameters":[{"name":"_Tint","width":4,"color":true,"gamma":true,"initial":[1,1,1,1]},{"name":"_Amount","width":1,"initial":0.2}],"input":"_MainTex","blit":true};
for(const deferred of [false,true])test('UnityCG image effect reads live uniforms and source filtering, deferred '+deferred,()=>{
    const {call,cmd,execute,s,target,image}=offscreen();
    s.doc.attachmentPasses={Indigo:[imageGrade]};
    const m=call('Material','.ctor',{$type:'Shader',name:'Indigo'});
    const src=image([0,255]),dst=target(4);
    const draw=()=>{
        if(deferred){
            call(cmd,'Clear');call(cmd,'Blit',src,dst,m,0);execute();
        }else call('Graphics','Blit',src,dst,m);
        const b=s.targets.data(dst);
        return Array.from({length:4},(_,i)=>Array.from(b.slice(4*i,4*i+4)));
    };
    call(m,'SetFloat','_Amount',1);
    call(m,'SetColor','_Tint',{r:.5,g:1,b:.25,a:0});
    s.call('Texture','set_filterMode',src,[0]);
    assert.deepEqual(draw(),[[0,0,0,255],[0,0,0,255],[128,255,64,255],[128,255,64,255]]);
    s.call('Texture','set_filterMode',src,[1]);
    call(m,'SetFloat','_Amount',.5);
    assert.deepEqual(draw(),[[0,0,0,255],[48,64,40,255],[143,191,120,255],[191,255,159,255]]);
    call(m,'SetFloat','_Amount',0);
    assert.deepEqual(draw().map(c=>c[0]),[0,64,191,255]);
});
