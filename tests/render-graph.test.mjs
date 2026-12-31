import test from 'node:test';
import assert from 'node:assert/strict';
import {loadExample,play,polyMath} from '../tools/runtime.mjs';

const M=polyMath(),R='Rendering.',G=R+'RenderGraphModule.',U=R+'Universal.';
const graphType=G+'RenderGraph',desc=G+'TextureDesc',texture=G+'TextureHandle';
const frameData=R+'ContextContainer',resourceType=U+'UniversalResourceData';
function graphTrial(setup,options={}){
    const {doc}=loadExample('../Validation/Fixtures/survey');
    doc.init={};doc.symbols={};
    doc.types={
        TestFeature:{$AddRenderPasses:0},
        CheckPass:{$RecordRenderGraph:1},
        $data:{FrameItem:{ctor:2,$reset:3},Payload:{ctor:4},MoreData:{$reset:6}}
    };
    doc.assets=[{name:'TestFeature',type:'TestFeature',fields:{m_Active:1}}];
    const program=[
        (s,[owner,r])=>s.call(U+'ScriptableRenderer','EnqueuePass',r,[{$type:'CheckPass',renderPassEvent:400}]),
        (s,[p,graph,frame])=>{
            const call=(type,name,x,args=[],generic='',extra)=>s.features.call(type,name,x,args,generic,'',extra);
            const context=(name,type)=>call(frameData,name,frame,[],type);
            const graphCall=(name,...a)=>call(graphType,name,graph,a);
            const resource=context('Get',resourceType);
            const color=call(resourceType,'get_activeColorTexture',resource);
            const builder=()=>{
                const item={},b=call(graphType,'AddRasterRenderPass',graph,['Test',s.ref(item,'data')],'Payload');
                return {data:item.data,b,command:(op,...args)=>call(G+'IRasterRenderGraphBuilder',op,b,args)};
            };
            setup({s,graph,frame,call,context,graphCall,resource,color,builder});
        },
        (s,[x])=>{x.initializations=(x.initializations||0)+1;x.value=0},
        (s,[x])=>{x.value=0;options.reset?.(x)},
        (s,[x])=>{x.seed=103},
        (s,args)=>options.render?.(s,...args),
        (s,[x])=>{x.reset=true}
    ];
    return play(null,new Map(),{}, {doc,program});
}
test('camera-owned handles have value semantics and expire before another frame',()=>{
    let previous;
    const g=graphTrial(({s,graph,frame,call,graphCall,color,resource})=>{
        if(previous){
            assert.equal(call(texture,'IsValid',previous.color),0);
            assert.throws(()=>graphCall('GetTextureDesc',previous.color),/expired/);
            assert.throws(()=>call(resourceType,'get_cameraColor',previous.resource),/Expired/);
            assert.throws(()=>call(frameData,'Get',previous.frame,[],resourceType),/Expired/);
            assert.throws(()=>call(graphType,'GetTextureDesc',previous.graph,[color]),/Expired/);
        }
        assert.equal(call(texture,'IsValid',M.copy(color)),1);
        const d=graphCall('GetTextureDesc',color);
        d.width=3;
        assert.equal(graphCall('GetTextureDesc',color).width,96);
        const h=graphCall('CreateTexture',color,'Recolor',true);
        const d2=graphCall('GetTextureDesc',h);
        assert.equal(d2.name,'Recolor');assert.equal(d2.clearBuffer,true);
        const old=M.copy(h);
        h.index=9999;
        assert.equal(call(texture,'IsValid',h),0);
        assert.equal(call(texture,'IsValid',old),1);
        previous={frame,graph,color,resource};
    });
    g.tick(3);
    assert.equal(g.state.call(texture,'IsValid',previous.color,[]),0);
    assert.equal(g.state.call(texture,'IsValid',g.state.call(texture,'get_nullHandle',null,[]),[]),0);
    assert.equal(g.state.features.call(texture,'op_Implicit',null,[previous.color],R+'RTHandle'),null);
});
test('per-camera ContextItems are constructed once, reset on every frame and reject duplicate creation',()=>{
    let pooled,resets=0;
    const g=graphTrial(({context})=>{
        assert.equal(context('Contains','FrameItem'),0);
        assert.throws(()=>context('Get','FrameItem'),/No frame data/);
        const x=context('GetOrCreate','FrameItem');
        assert.equal(context('Contains','FrameItem'),1);
        assert.equal(context('Get','FrameItem'),x);
        assert.equal(context('GetOrCreate','FrameItem'),x);
        assert.throws(()=>context('Create','FrameItem'),/Duplicate/);
        assert.equal(x.initializations,1);
        assert.equal(x.value,0);x.value=81;
        if(pooled)assert.equal(pooled,x);pooled=x;
    },{reset:()=>resets++});
    g.tick(90);
    assert.equal(resets,90);assert.equal(pooled.value,0);
});
test('exceptions in ContextItem.Reset restore the camera and all remaining pooled objects',()=>{
    let other,first=true;
    const g=graphTrial(({context})=>{
        context('Create','FrameItem');
        other=context('GetOrCreate','MoreData');other.reset=false;
    },{reset:()=>{if(first){first=false;throw Error('reset failed')}}});
    assert.throws(()=>g.tick(),/reset failed/);
    assert.equal(other.reset,true);
    assert.equal(g.state.targets.active,null);
    assert.equal(g.state.call('Camera','get_current',null,[]),null);
    g.tick(2);
    assert.deepEqual(g.logs,[]);
});
test('graph dimensions and fixed RTHandles reflect the active camera',()=>{
    const g=graphTrial(({s,graph,call,graphCall,color})=>{
        const spec=call(desc,'.ctor',null,[M.v2(.5,.25),false,false]);
        call(desc,'set_colorFormat',spec,[4]);
        const t=graphCall('CreateTexture',spec);
        const info=graphCall('GetRenderTargetInfo',t);
        assert.deepEqual([info.width,info.height,info.format,info.msaaSamples],[48,16,4,1]);
        call(desc,'set_depthBufferBits',spec,[24]);
        assert.equal(call(desc,'get_colorFormat',spec),0);
        const depth=graphCall('CreateTexture',spec);
        const ds=graphCall('GetTextureDesc',depth);
        assert.equal(call(desc,'get_depthBufferBits',ds),call(desc,'get_depthBufferBits',spec));
        assert.ok(call(desc,'get_depthBufferBits',ds)>=24);
        const shape=graphCall('GetRenderTargetInfo',depth);
        assert.deepEqual([shape.width,shape.height,shape.format],[48,16,ds.format]);
        const a=s.targets.descriptor([96,64,0,0]);
        const out=call(U+'UniversalRenderer','CreateRenderGraphTexture',null,[graph,a,'Temporary',false,1,1]);
        const fromHandle=graphCall('GetTextureDesc',out);
        assert.equal(fromHandle.filterMode,1);
        assert.equal(fromHandle.name,'Temporary');
        const owner={},slot=s.ref(owner,'h');
        const alloc=()=>call(U+'RenderingUtils','ReAllocateHandleIfNeeded',null,[slot,a,1,1,'Preview'],'','handle descriptor filterMode wrapMode name');
        assert.equal(alloc(),1);
        const h=owner.h;
        assert.equal(alloc(),0);
        assert.equal(owner.h,h);
        const size=call(R+'RTHandle','GetScaledSize',h);
        assert.deepEqual([size.x,size.y],[96,64]);
        const imported=graphCall('ImportTexture',h);
        assert.equal(imported.index,graphCall('ImportTexture',h).index);
        a.width=42;assert.equal(alloc(),1);
        // The old fixed descriptor remains reusable until the pool purges it.
        assert.ok(h.rt.created);
        a.width=96;assert.equal(alloc(),1);
        assert.equal(owner.h,h);
        call(R+'RTHandle','Release',owner.h);
        call(R+'RTHandle','Release',owner.h);
        assert.equal(call(texture,'IsValid',graphCall('ImportTexture',owner.h)),0);
    });
    g.tick(10);
    assert.equal(g.state.targets.allocated,96*64+42*64);
    g.state.features.call('Rendering.Universal.RenderingUtils','SetMaxRTHandlePoolCapacity',null,[0]);
    assert.equal(g.state.targets.allocated,96*64);
});
test('raster passes record data before execution and enforce builder lifetime',()=>{
    const order=[];
    const g=graphTrial(({s,builder,color})=>{
        const {data,b,command}=builder();
        assert.equal(data.seed,103);
        data.tint=M.color(.25,.5,.75,.6);
        command('SetRenderAttachment',color,0);
        command('SetRenderFunc',{id:5});
        s.features.dispose(b);
        assert.throws(()=>command('UseTexture',color),/builder is closed/);
        order.push('recorded');
    },{render:(s,data,context)=>{
        order.push('executed');
        s.call(R+'RasterCommandBuffer','ClearRenderTarget',context.cmd,[1,data.tint,1,0]);
    }});
    g.tick(2);
    assert.deepEqual(order,['recorded','executed','recorded','executed']);
    const c=g.state.features.output(g.state.find('Scope'),{}).clear;
    assert.deepEqual(Array.from(c,x=>Math.round(255*x)),[137,188,225,153]);
});
test('incomplete, oversized, depth or non-2D submissions fail explicitly',()=>{
    for(const [fn,re] of [
        [({builder})=>builder(),/Close every raster pass/],
        [({builder})=>builder().b.close(),/no render function/],
        [({builder,color})=>builder().command('SetRenderAttachment',color,1),/first color/],
        [({graphCall,color})=>{for(let i=0;i<63;i++)graphCall('CreateTexture',color)},/64 texture/],
        [({graphCall,color})=>graphCall('CreateTexture',{...graphCall('GetTextureDesc',color),slices:2}),/single-sample/],
        [({graphCall,color})=>graphCall('CreateTexture',{...graphCall('GetTextureDesc',color),msaaSamples:4}),/single-sample/],
        [({graphCall,color})=>graphCall('CreateTexture',{...graphCall('GetTextureDesc',color),width:0}),/single-sample/],
        [({s,call})=>call(R+'Blitter','BlitCameraTexture',null,[{},null,null,null,0],'','cmd source destination material pass'),/was not assigned/],
        [({graph,call,color,graphCall})=>call(G+'Util.RenderGraphUtils','AddCopyPass',null,[graph,color,graphCall('CreateTexture',{...graphCall('GetTextureDesc',color),height:32})],'','graph source destination'),/equal dimensions/]
    ]){
        const g=graphTrial(fn);
        assert.throws(()=>g.tick(),re);
        assert.equal(g.state.targets.active,null);
    }
});

test('graph depth handles preserve shape and bind only to compatible colors',()=>{
    function trial(mode){
        const g=graphTrial(({s,graphCall,call,builder,color})=>{
            const spec=graphCall('GetTextureDesc',color);
            call(desc,'set_depthBufferBits',spec,[24]);
            if(mode==='small')spec.width--;
            const depth=graphCall('CreateTexture',spec);
            for(let i=0;i<2;i++){
                const {b,command}=builder();
                command('SetRenderAttachment',mode==='badColor'?depth:i&&mode==='reuse'?graphCall('CreateTexture',color):color,0);
                command('SetRenderAttachmentDepth',mode==='badDepth'?color:depth,2);
                command('SetRenderFunc',{id:5});
                s.features.dispose(b);
            }
        });
        g.tick(2);
        assert.equal(g.state.targets.active,null);
    }
    trial('ok');
    assert.throws(()=>trial('small'),/sizes differ/);
    assert.throws(()=>trial('reuse'),/dedicated depth/);
    assert.throws(()=>trial('badDepth'),/depth attachment/);
    assert.throws(()=>trial('badColor'),/first color/);
});
test('recorded texture filters retain order and scalar values across ping-pong copies',()=>{
    let step=1;
    const g=graphTrial(({s,graphCall,call,graph,color})=>{
        s.doc.materialSchemas={Prism:{},Unmapped:{}};
        s.doc.blitKernels={Prism:{initial:1,property:'_Step',passes:[[[1,0,1]],[[0,2,1]]]}};
        const lookup=n=>s.call('Shader','Find',null,[n]);
        const shader=lookup('Prism');
        assert.equal(lookup('Prism'),shader);
        assert.equal(s.call('Shader','get_isSupported',shader,[]),1);
        assert.equal(s.call('Shader','get_isSupported',lookup('Unmapped'),[]),0);
        assert.equal(lookup('Absent'),null);
        const temp=graphCall('CreateTexture',color);
        const mat={$type:'Material',shader,values:{'@_Step':step}};
        const blit=(source,destination,shaderPass)=>call(G+'Util.RenderGraphUtils','AddBlitPass',null,[graph,
            {source,destination,material:mat,shaderPass}]);
        blit(color,temp,0);blit(temp,color,1);
    });
    const get=()=>g.state.features.output(g.state.find('Scope'),{}).kernels;
    g.tick();
    const before=get();
    assert.deepEqual(Array.from(before,x=>[x.step,...x.taps[0]]),[[1,1,0,1],[1,0,2,1]]);
    step=1.5;
    g.tick();
    assert.deepEqual(Array.from(get(),x=>x.step),[1.5,1.5]);
    assert.equal(before[0].step,1);
    step=Infinity;
    assert.throws(()=>g.tick(),/finite sample/);
});
test('only captured texture filter passes on compatible graph targets execute',()=>{
    const run=(index,width=96,count=1)=>{
        const g=graphTrial(({s,graphCall,call,graph,color})=>{
            s.doc.blitKernels={Ray:{passes:[[[0,0,1]]]}};
            const target=graphCall('CreateTexture',{...graphCall('GetTextureDesc',color),width});
            const material={shader:{name:'Ray'}};
            for(let i=0;i<count;i++)call(G+'Util.RenderGraphUtils','AddBlitPass',null,[graph,
                {source:i%2?target:color,destination:i%2?color:target,material,shaderPass:index}]);
        });
        g.tick();
    };
    run(0);run(-1);
    assert.throws(()=>run(1),/Invalid shader pass/);
    assert.throws(()=>run(0,48),/matching texture dimensions/);
    assert.throws(()=>run(0,96,9),/eight consecutive/);
});

test('temporary color views isolate far-plane draws, viewports and skinned submeshes',()=>{
    let counter=0;
    const g=graphTrial(({s,call,builder,graphCall,graph,color})=>{
        const tex=graphCall('CreateTexture',color);
        const {b,command}=builder();
        command('SetRenderAttachment',tex,0);command('SetRenderFunc',{id:5});
        s.features.dispose(b);
        call(G+'Util.RenderGraphUtils','AddCopyPass',null,[graph,tex,color],'','graph source destination');
    },{render:(s,data,{cmd})=>{
        const issue=(op,...args)=>s.call(R+'RasterCommandBuffer',op,cmd,args);
        const camera=s.find('Scope'),item=s.find('Lemon');
        const view=s.cameras.view(camera),projection=s.cameras.projection(camera.projection);
        const far={...projection,m20:projection.m30,m21:projection.m31,m22:projection.m32,m23:projection.m33};
        const renderer=s.component(item,'Renderer'),mat=s.visual.getMaterial(item.parts[0],false);
        const kind=item.kind;
        if(++counter===1){
            item.kind='SkinnedMeshRenderer';item.skin={bones:[3]};item.morph={weights:[15]};item.cloth={};
        }
        issue('SetViewProjectionMatrices',view,far);
        for(let i=0;i<2;i++)issue('DrawRenderer',renderer,mat,0,0);
        issue('SetViewProjectionMatrices',view,projection);
        issue('SetViewport',{x:24,y:8,width:48,height:16});
        issue('DrawRenderer',renderer,mat,0,0);
        item.kind=kind;item.skin=item.morph=item.cloth=null;
    }});
    const s=g.state;
    for(let tick=0;tick<2;tick++){
        g.tick();
        const rows=s.features.output(s.find('Scope'),{}).graphViews;
        assert.equal(rows.length,2);
        assert.equal(rows[0].background,true);
        assert.equal(rows[0].graphDraws.size,2);
        assert.equal(rows[1].background,false);
        assert.deepEqual(Array.from(rows[1].drawViewport),[.25,.125,.5,.25]);
        const item=Array.from(rows[1].graphDraws)[0];
        assert.equal(item.graphDraw,true);
        assert.equal(item.selectedSubmesh,0);
        assert.equal(!!item.skin,!tick);assert.equal(!!item.cloth,!tick);assert.equal(!!item.morph,!tick);
        assert.equal(s.targets.active,null);
    }
});

test('BlitMaterialParameters preserves independent property blocks, texture slots and color multipliers',()=>{
    const type=G+'Util.RenderGraphUtils',descriptor=type+'+BlitMaterialParameters';
    let invalid=false;
    const g=graphTrial(({s,graphCall,call,graph,color})=>{
        s.doc.blitKernels={Diffuse:{initial:.5,property:'_Spread',input:'_MainTex',tint:'_Gain',
            multiplier:[.75,1,1,1],passes:[[[0,0,1]],[[1,0,1]]],alpha:['scaled','opaque']}};
        const material={$type:'Material',shader:{name:'Diffuse'},values:{'@_Spread':2}};
        const target=graphCall('CreateTexture',color);
        for(let i=0;i<2;i++){
            const block=s.call('MaterialPropertyBlock','.ctor',null,[]);
            if(!i){
                s.call('MaterialPropertyBlock','SetFloat',block,['_Spread',3.25]);
                s.call('MaterialPropertyBlock','SetColor',block,['_Gain',M.color(.5,.25,.35,.8)]);
            }
            const sourceId=s.call('Shader','PropertyToID',null,[invalid?'_Wrong':'_MainTex']);
            const request=call(descriptor,'.ctor',null,
                [i?target:color,i?color:target,material,i,block,0,sourceId],
                '','source destination material shaderPass mpb geometry sourceTexturePropertyID');
            call(type,'AddBlitPass',null,[graph,request]);
        }
    });
    g.tick();
    const kernels=g.state.features.output(g.state.find('Scope'),{}).kernels;
    assert.deepEqual(Array.from(kernels,k=>[k.step,...k.multiplier,...k.alpha]),[
        [3.25,.5,.25,.35,.8,.8,0],[2,.75,1,1,1,0,1]
    ]);
    invalid=true;
    assert.throws(()=>g.tick(),/source texture/);
});

test('RenderGraph blit scales and offsets compose across passes without retaining mutable vectors',()=>{
    let outside=false;
    const g=graphTrial(({graphCall,call,graph,color})=>{
        const tmp=graphCall('CreateTexture',color);
        const scale={x:.5,y:-1},offset={x:.25,y:outside?1.5:1};
        const blit=(source,destination,s,o,mode)=>call(G+'Util.RenderGraphUtils','AddBlitPass',null,
            [graph,source,destination,s,o,mode],'','graph source destination scale offset filterMode');
        blit(color,tmp,scale,offset,1);
        scale.x=1;offset.y=0;
        blit(tmp,color,{x:-.5,y:.25},{x:.75,y:.125},0);
    });
    g.tick();
    const {drawCrop,drawViewport,drawPoint}=g.state.features.output(g.state.find('Scope'),{});
    assert.deepEqual(Array.from(drawCrop),[.625,.875,-.25,-.25]);
    assert.equal(drawViewport,null);
    assert.equal(drawPoint,true);
    outside=true;
    assert.throws(()=>g.tick(),/recorded image/);
});

test('recorded camera scissor and viewport jointly clip a flipped source inside a raster pass',()=>{
    let width,height;
    const g=graphTrial(({s,graphCall,call,builder,color,resource})=>{
        const tmp=graphCall('CreateTexture',color);
        const desc=graphCall('GetTextureDesc',color);
        width=desc.width;height=desc.height;
        const {data,b,command}=builder();
        data.color=color;
        command('UseTexture',color);
        command('SetRenderAttachment',tmp,0);
        command('SetRenderFunc',{id:5});
        s.features.dispose(b);
        call(resourceType,'set_cameraColor',resource,[tmp]);
    },{render:(s,data,{cmd})=>{
        const op=(n,x)=>s.call(R+'RasterCommandBuffer',n,cmd,[x]);
        op('SetViewport',{x:.25*width,y:0,width:.5*width,height});
        op('EnableScissorRect',{x:.5*width,y:.25*height,width:.5*width,height:.5*height});
        s.features.call(R+'Blitter','BlitTexture',null,
            [cmd,data.color,{x:-1,y:1,z:1,w:0},0,false],'','','cmd source scaleBias mipLevel bilinear');
    }});
    g.tick();
    const view=g.state.features.output(g.state.find('Scope'),{});
    assert.deepEqual(Array.from(view.drawViewport),[.5,.25,.25,.5]);
    assert.deepEqual(Array.from(view.drawCrop),[.5,.25,-.5,.5]);
    assert.equal(view.drawPoint,true);
});
