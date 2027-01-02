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
    Object.assign(doc,options.doc||{});
    return play(null,new Map(),options.adapter||{}, {doc,program});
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
        [({builder,color})=>builder().command('SetRenderAttachment',color,8),/attachment index/],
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
    assert.throws(()=>trial('badColor'),/color attachment/);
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
    const run=(index,width=96,count=1,visible=true)=>{
        const g=graphTrial(({s,graphCall,call,graph,color,resource})=>{
            s.doc.blitKernels={Ray:{passes:[[[0,0,1]]]}};
            const target=graphCall('CreateTexture',{...graphCall('GetTextureDesc',color),width});
            const material={shader:{name:'Ray'}};
            for(let i=0;i<count;i++)call(G+'Util.RenderGraphUtils','AddBlitPass',null,[graph,
                {source:i%2?target:color,destination:i%2?color:target,material,shaderPass:index}]);
            if(visible&&count%2)call(resourceType,'set_cameraColor',resource,[target]);
        });
        g.tick();
    };
    run(0);run(-1);
    run(1,96,1,false); // Unused pass, no invalid filter execution.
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

// A render callback leaves a marker even if it emits no geometry. This
// makes a culled pass distinguishable from a live pass with empty output.
function passMarker(t,label,config){
    const {b,command,data}=t.builder();
    data.label=label;
    config(command,data);
    command('SetRenderFunc',{id:5});
    t.s.features.dispose(b);
}
test('Graph liveness follows consumers through copies and the final camera color',()=>{
    for(const flags of [2,3,6]){
        const events=[];
        const g=graphTrial(t=>{
            const {graph,call,graphCall,color,resource}=t;
            const a=graphCall('CreateTexture',color),b=graphCall('CreateTexture',color),dead=graphCall('CreateTexture',color);
            passMarker(t,'dead',cmd=>cmd('SetRenderAttachment',dead,0));
            passMarker(t,'original',cmd=>cmd('SetRenderAttachment',a,0,2));
            passMarker(t,'edit',cmd=>cmd('SetRenderAttachment',a,0,flags));
            call(G+'Util.RenderGraphUtils','AddCopyPass',null,[graph,a,b],'','graph source destination');
            passMarker(t,'consumer',cmd=>{cmd('UseTexture',b);cmd('SetRenderAttachment',dead,0,6)});
            call(resourceType,'set_cameraColor',resource,[dead]);
        },{render:(s,data,{cmd})=>{
            events.push(data.label);
            s.call(R+'RasterCommandBuffer','ClearRenderTarget',cmd,[1,M.color(.5,.2,.3,1),1,0]);
        }});
        g.tick(2);
        const live=flags===6?['edit','consumer']:['original','edit','consumer'];
        assert.deepEqual(events,[...live,...live]);
    }
});
test('Pass culling preserves imported writes, explicit side effects and their inputs',()=>{
    const events=[];
    const g=graphTrial(t=>{
        const {graphCall,color}=t;
        const tmp=graphCall('CreateTexture',color),unread=graphCall('CreateTexture',color);
        passMarker(t,'source',cmd=>cmd('SetRenderAttachment',tmp,0));
        passMarker(t,'readOnly',cmd=>cmd('UseTexture',color));
        passMarker(t,'discarded',cmd=>cmd('UseTexture',unread,6));
        passMarker(t,'export',cmd=>{cmd('UseTexture',tmp);cmd('AllowPassCulling',0)});
        passMarker(t,'forced',cmd=>{cmd('AllowGlobalStateModification',1);cmd('AllowPassCulling',1)});
        passMarker(t,'sticky',cmd=>{cmd('AllowGlobalStateModification',1);cmd('AllowGlobalStateModification',0)});
        passMarker(t,'cancel',cmd=>{cmd('AllowGlobalStateModification',1);cmd('AllowGlobalStateModification',0);cmd('AllowPassCulling',1)});
        passMarker(t,'camera',cmd=>cmd('SetRenderAttachment',color,0,6));
        passMarker(t,'again',cmd=>cmd('SetRenderAttachment',color,0,6));
    },{render:(_,data)=>events.push(data.label)});
    g.tick();
    assert.deepEqual(events,['source','export','forced','sticky','camera','again']);
});
test('Global texture declarations preserve the selected producer, its lifetime and explicit clears',()=>{
    for(const all of [false,true]){
        const events=[];
        const g=graphTrial(t=>{
            const {graphCall,color,call}=t;
            const id=t.s.call('Shader','PropertyToID',null,['_GraphA']);
            const id2=t.s.call('Shader','PropertyToID',null,['_GraphB']);
            const publish=(label,k)=>{
                const h=graphCall('CreateTexture',color);
                passMarker(t,label,cmd=>{cmd('SetRenderAttachment',h,0);cmd('SetGlobalTextureAfterPass',h,k)});
            };
            publish('stale',id);publish('red',id);publish('blue',id2);
            passMarker(t,'apply',(cmd,data)=>{
                cmd('SetRenderAttachment',color,0);
                if(all)cmd('UseAllGlobalTextures',1);
                else {cmd('UseAllGlobalTextures',1);cmd('UseAllGlobalTextures',0);cmd('UseGlobalTexture',id,1)}
                data.id=id;data.id2=id2;
            });
            passMarker(t,'reset',cmd=>{
                cmd('AllowPassCulling',0);cmd('SetGlobalTextureAfterPass',call(texture,'get_nullHandle',null),id);
            });
            passMarker(t,'check',(cmd,data)=>{
                assert.throws(()=>cmd('UseGlobalTexture',id),/No global texture/);
                cmd('AllowPassCulling',0);data.id=id;
            });
        },{render:(s,data,{cmd})=>{
            events.push(data.label);
            const get=k=>s.call('Shader','GetGlobalTexture',null,[k]);
            if(data.label==='apply'){
                assert.ok(get(data.id));assert.equal(!!get(data.id2),all);
            }else if(data.label==='check')assert.equal(get(data.id),null);
            else if(data.label!=='reset')s.call(R+'RasterCommandBuffer','ClearRenderTarget',cmd,[1,M.color(.25,0,.75,1),1,0]);
        }});
        g.tick();
        assert.deepEqual(events,all?['red','blue','apply','reset','check']:['red','apply','reset','check']);
    }
});
test('Graph recordings validate attachment conflicts even in dead branches',()=>{
    for(const order of [0,1]){
        const g=graphTrial(t=>{
            const h=t.graphCall('CreateTexture',t.color);
            passMarker(t,'never',cmd=>{
                if(order===0)cmd('UseTexture',h);
                cmd('SetRenderAttachment',h,0);
                if(order===1)cmd('UseTexture',h);
            });
        });
        assert.throws(()=>g.tick(),/attachment.*sampled|sampled.*attachment/i);
    }
});

test('URP copy and blit utility builders preserve extra dependencies and expire on dispose',()=>{
    for(const kind of ['AddCopyPass','AddBlitPass']){
        const events=[];
        const g=graphTrial(t=>{
            const {graph,call,graphCall,color,s}=t;
            const a=graphCall('CreateTexture',color),b=graphCall('CreateTexture',color);
            const small=graphCall('CreateTexture',{...graphCall('GetTextureDesc',color),height:6});
            const util=(op,slots,...args)=>call(G+'Util.RenderGraphUtils',op,null,[graph,...args],'','graph '+slots);
            assert.equal(util('CanAddCopyPass','source destination',color,a),1);
            assert.equal(util('CanAddCopyPass','source destination',color,small),0);
            assert.equal(util('CanAddCopyPass','source destination',color,call(texture,'get_nullHandle',null)),0);
            assert.equal(call(G+'Util.RenderGraphUtils','CanAddCopyPassMSAA',null),0);
            passMarker(t,'dependency',cmd=>cmd('SetRenderAttachment',a,0));
            const h=kind==='AddCopyPass'?util(kind,'source destination passName returnBuilder',color,b,'Copy',1):
                util(kind,'blitParameters passName returnBuilder',{source:color,destination:b},'Blit',1);
            const change=(name,...args)=>call(G+'IBaseRenderGraphBuilder',name,h,args);
            assert.ok(h);
            change('UseTexture',a);change('AllowPassCulling',0);
            s.features.dispose(h);
            assert.throws(()=>change('UseTexture',a),/closed/);
        },{render:(s,data,{cmd})=>{
            events.push(data.label);
            s.call(R+'RasterCommandBuffer','ClearRenderTarget',cmd,[1,M.color(.5,.2,.3,1),1,0]);
        }});
        g.tick(2);
        assert.deepEqual(events,['dependency','dependency']);
    }
});

const bufferType=G+'BufferHandle',bufferDesc=G+'BufferDesc';
const computeDoc=()=>({
    compute:{shaders:{test:{name:'Map',keywords:[],enabled:[],kernels:{0:{name:'Map',variants:{'':{vulkan:{
        entry:'Map',threads:[4,1,1],binary:new Uint8Array(4),
        slots:[{kind:'b',name:'source',stride:4},{kind:'b',name:'result',stride:4,write:true}]}}}}}}}},
    buffers:true,readback:true,scheduling:true,awaitables:true
});
function addCommandPass(t,name,kind,config){
    const ref={},b=t.call(graphType,'Add'+kind+(kind==='Raster'?'RenderPass':'Pass'),t.graph,[name,t.s.ref(ref,'data')],'Payload');
    const data=ref.data;
    const command=(op,...args)=>t.call(G+'IBaseRenderGraphBuilder',op,b,args);
    data.label=name;
    config(command,data,b);
    t.call(G+'I'+kind+'RenderGraphBuilder','SetRenderFunc',b,[{id:5}]);
    t.s.features.dispose(b);
    return data;
}
function asBuffer(s,handle){
    return s.call(bufferType,'op_Implicit',null,[handle],'GraphicsBuffer');
}
test('Graph compute and unsafe readback execute in dependency order and preserve the dispatched bytes after close',()=>{
    const order=[],reads=[];
    const adapter={compute:{run(header,shader,input,output){
        if(!header)return null;
        const words=new Uint32Array(header.buffer);
        assert.equal(words[4],1);
        assert.equal(words[7],4);
        const dst=new Int32Array(output.buffer);
        dst.set(new Int32Array(input.buffer).map(v=>v*3+1));
        order.push('dispatch');return null;
    }}};
    let previous,borrowed;
    const g=graphTrial(t=>{
        const {call,graphCall,s}=t;
        if(previous){
            assert.equal(call(bufferType,'IsValid',previous),0);
            assert.equal(asBuffer(s,previous),null);
            assert.throws(()=>graphCall('GetBufferDesc',previous),/expired/);
        }
        const spec=call(bufferDesc,'.ctor',null,[4,4]);
        spec.name='Data';
        assert.equal(spec.target,16);
        const src=graphCall('CreateBuffer',spec),dst=graphCall('CreateBuffer',src);
        assert.equal(call(bufferType,'IsValid',M.copy(src)),1);
        assert.equal(call(texture,'IsValid',src),0);
        const ref=graphCall('GetBufferDesc',src);
        assert.equal(ref.name,'Data');ref.count=3;
        assert.equal(graphCall('GetBufferDesc',src).count,4);
        assert.equal(call(bufferDesc,'GetHashCode',spec),call(bufferDesc,'GetHashCode',graphCall('GetBufferDesc',dst)));
        previous=dst;
        addCommandPass(t,'unused','Compute',(cmd,data)=>{data.dead=graphCall('CreateBuffer',spec);cmd('UseBuffer',data.dead,2)});
        addCommandPass(t,'kernel','Compute',(cmd,data)=>{
            cmd('EnableAsyncCompute',true);
            data.src=cmd('UseBuffer',s.ref({src},'src'),1);
            data.dst=cmd('UseBuffer',dst,2);
        });
        addCommandPass(t,'read','Unsafe',(cmd,data)=>{
            cmd('AllowPassCulling',false);
            data.dst=cmd('UseBuffer',dst,1);
        });
    },{doc:computeDoc(),adapter,render:(s,data,{cmd,$type})=>{
        order.push(data.label);
        const run=(key,args,layout)=>s.call(cmd.$type,key,cmd,args,'','',layout);
        const dst=asBuffer(s,data.dst);
        borrowed=dst;
        if(data.label==='kernel'){
            assert.equal($type,G+'ComputeGraphContext');
            const src=asBuffer(s,data.src),shader=s.compute.asset('test');
            run('SetBufferData',[src,[2,6,-5,17]],'Int32');
            run('SetComputeBufferParam',[shader,0,'source',src]);
            run('SetComputeBufferParam',[shader,0,'result',dst]);
            run('DispatchCompute',[shader,0,1,1,1]);
        }else{
            assert.equal($type,G+'UnsafeGraphContext');
            run('RequestAsyncReadback',[dst,{$nativeDelegate:r=>{
                const v=s.call(R+'AsyncGPUReadbackRequest','GetData',r,[0],'','',{layout:'Int32'});
                reads.push(Array.from({length:4},(_,i)=>s.buffers.get(v,i)));
            }}],{});
        }
    }});
    g.tick(2);
    assert.deepEqual(order,['kernel','dispatch','read','kernel','dispatch','read']);
    assert.deepEqual(reads,[[7,19,-14,52]]);
    assert.equal(borrowed.$dead,true);
    assert.equal(g.state.compute.storage.allocated,0);
});

test('Imports stay live across cameras. Transient buffers and released commands cannot escape a pass',()=>{
    let dest,handle,temporary,transient,released;
    const g=graphTrial(t=>{
        const {s,graphCall,call}=t;
        if(!dest)dest=s.call('GraphicsBuffer','.ctor',null,[16,3,4]);
        else assert.equal(call(bufferType,'IsValid',handle),0);
        handle=graphCall('ImportBuffer',dest);
        const other=graphCall('ImportBuffer',dest);
        assert.equal(handle.index,other.index);
        assert.equal(graphCall('GetBufferDesc',handle).stride,4);
        assert.equal(call(bufferType,'IsValid',graphCall('ImportBuffer',null)),0);
        addCommandPass(t,'owned','Compute',(cmd,data)=>{
            data.dst=cmd('UseBuffer',handle,2);
            data.tmp=temporary=cmd('CreateTransientBuffer',handle);
            assert.throws(()=>cmd('UseBuffer',temporary,2),/transient/i);
        });
        addCommandPass(t,'later','Unsafe',cmd=>{
            cmd('AllowPassCulling',false);
            assert.throws(()=>cmd('UseBuffer',temporary),/transient/i);
        });
    },{doc:computeDoc(),render:(s,data,{cmd})=>{
        if(data.label==='owned'){
            const buf=asBuffer(s,data.dst);
            assert.equal(buf,dest);released=cmd;
            transient=asBuffer(s,data.tmp);
            assert.notEqual(transient,buf);
            s.call(cmd.$type,'SetBufferData',cmd,[buf,[4,5,6]],'','','Int32');
        }else{
            assert.equal(transient.$dead,true);
            assert.throws(()=>asBuffer(s,temporary),/UseBuffer/);
            assert.throws(()=>asBuffer(s,handle),/UseBuffer/);
            assert.throws(()=>s.call(released.$type,'SetBufferData',released,[dest,[3]],'','','Int32'),/Expired/);
        }
    }});
    g.tick(2);
    assert.equal(g.state.compute.storage.allocated,12);
    assert.deepEqual(Array.from(new Int32Array(dest.data.buffer)),[4,5,6]);
    g.state.compute.storage.release(dest);
    assert.equal(g.state.compute.storage.allocated,0);
});

function imageKernel(){
    const doc=computeDoc(),kernel=doc.compute.shaders.test.kernels[0].variants[''].vulkan;
    kernel.slots=[{kind:'w',name:'surface',dim:2,format:4,scalar:'f'}];
    kernel.threads=[8,8,1];
    return doc;
}

test('Storage images survive graph cleanup until display, preserve reads and recycle after the final use',()=>{
    let calls=0,id,first,disabled=false;
    const adapter={compute:{run(header,shader,bytes){
        if(!header)return null;
        const words=new Uint32Array(header.buffer);
        assert.equal(words[74],4);
        assert.equal(words[77],1);
        assert.equal(words[78]*words[79]*4,bytes.byteLength);
        const firstPass=!(calls++%2);
        // Every frame starts with the descriptor clear, even after reusing
        // the allocation. Read-modify-write then consumes the earlier data.
        assert.equal(bytes[0],firstPass?0:144);
        assert.equal(bytes[1],255);
        bytes[0]+=firstPass?144:50;
    }}};
    const g=graphTrial(t=>{
        if(disabled)return;
        const d=t.graphCall('GetTextureDesc',t.color);
        Object.assign(d,{name:'Output',width:96,height:64,format:8,enableRandomWrite:true,clearBuffer:true,clearColor:M.color(0,1,0,1)});
        const out=t.graphCall('CreateTexture',d);
        d.width=1200;
        const unused=t.graphCall('CreateTexture',d);
        addCommandPass(t,'dead','Compute',(cmd,data)=>{data.tex=unused;cmd('UseTexture',unused,2)});
        for(const [i,n]of ['paint','lift'].entries())addCommandPass(t,n,'Compute',(cmd,data)=>{
            data.tex=out;
            cmd('UseTexture',out,i?3:2);
        });
        t.call(resourceType,'set_cameraColor',t.resource,[out]);
    },{doc:{...imageKernel(),display:true},adapter,render:(s,data,{cmd})=>{
        assert.notEqual(data.label,'dead');
        const c=s.compute.asset('test'),type=R+'IComputeCommandBuffer';
        s.call(type,'SetComputeTextureParam',cmd,[c,0,'surface',data.tex]);
        s.call(type,'DispatchCompute',cmd,[c,0,12,8,1]);
    }});
    g.state.find('Scope').projection.target=null;
    for(let i=0;i<4;i++){
        g.tick(1);
        const t=g.state.targets.finalImage.base;
        assert.equal(t.enableRandomWrite,true);
        assert.equal(t.cpu[0],194);
        if(first)assert.equal(t.id,id);
        first=t;id=t.id;
    }
    assert.equal(calls,8);
    g.state.find('Scope').projection.target='rt0';
    g.tick(1);
    const dst=g.state.visual.texture('rt0');
    assert.equal(calls,10);
    assert.equal(g.state.targets.finalImage,null);
    assert.equal(g.state.targets.passes().some(p=>p.info.target==='rt0'),false);
    assert.equal(dst.cpu[0],194);
    disabled=true;
    g.tick(2);
    assert.equal(g.state.targets.finalImage,null);
    assert.equal(first.$dead,true);
    assert.equal(g.state.targets.pool[id],undefined);
});

test('Transient textures belong to one render pass, including copies and implicit handles',()=>{
    let local,alias,seen=0;
    const g=graphTrial(t=>{
        const d=t.graphCall('GetTextureDesc',t.color);
        addCommandPass(t,'paint','Raster',(cmd,data)=>{
            data.tmp=local=cmd('CreateTransientTexture',d);
            data.clone=cmd('CreateTransientTexture',local);
            assert.notEqual(data.tmp.index,data.clone.index);
            assert.equal(t.call(texture,'GetDescriptor',data.clone,[t.graph]).width,96);
            d.width=3;
            assert.equal(t.graphCall('GetRenderTargetInfo',data.tmp).width,96);
            assert.throws(()=>cmd('UseTexture',local,1),/transient/i);
            assert.throws(()=>cmd('SetGlobalTextureAfterPass',local,12),/transient/i);
            assert.throws(()=>t.call(resourceType,'set_cameraColor',t.resource,[local]),/transient/i);
            cmd('SetRenderAttachment',data.tmp,0,2);
            cmd('AllowPassCulling',false);
        });
        addCommandPass(t,'reject','Unsafe',(cmd,data)=>{
            assert.throws(()=>cmd('UseTexture',local,1),/transient/i);
            assert.throws(()=>cmd('SetRenderAttachment',local,0,2),/transient/i);
            cmd('AllowPassCulling',false);
        });
        addCommandPass(t,'unused','Unsafe',(cmd,data)=>{
            cmd('CreateTransientTexture',t.color);
        });
    },{render:(s,data,{cmd})=>{
        seen++;
        const rt=x=>s.call(texture,'op_Implicit',null,[x],R+'RTHandle');
        if(data.label==='paint'){
            alias=rt(local);
            assert.equal(alias.rt.width,96);
            assert.notEqual(alias.rt,rt(data.clone).rt);
        }else{
            assert.equal(data.label,'reject');
            assert.throws(()=>rt(local),/transient/i);
            assert.throws(()=>s.features.texture(alias,cmd.frame),/transient/i);
        }
    }});
    g.tick(2);
    assert.equal(seen,4);
    assert.equal(g.state.call(texture,'IsValid',local,[]),0);
});

test('TextureDesc copies render texture sampling settings and RenderGraph import options by value',()=>{
    const g=graphTrial(t=>{
        const rt=t.s.visual.texture('rt0');
        const x={...rt,filter:0,wrap:2,anisoLevel:6,mipMapBias:-0.75,useDynamicScale:true,depth:0,depthStencilFormat:0};
        const params={clearOnFirstUse:true,clearColor:M.color(1,.5,.5,1),discardOnLastUse:true};
        const h=t.graphCall('ImportTexture',{$type:R+'RTHandle',rt:x},params);
        const first=t.graphCall('GetTextureDesc',h);
        x.filter=2;params.clearColor.r=0;
        assert.equal(first.filterMode,0);
        assert.equal(first.wrapMode,2);
        assert.equal(first.anisoLevel,6);
        assert.equal(first.mipMapBias,-.75);
        assert.equal(first.useDynamicScale,true);
        assert.equal(first.clearBuffer,true);
        assert.equal(first.discardBuffer,true);
        assert.equal(first.clearColor.r,1);
        first.clearColor.r=.25;
        const second=t.graphCall('GetTextureDesc',h);
        assert.equal(second.clearColor.r,1);
        assert.equal(second.filterMode,0);
        assert.equal(t.graphCall('GetRenderTargetInfo',h).format,second.format);
        const inherited=t.graphCall('CreateTexture',h,'copy',false);
        assert.equal(t.graphCall('GetTextureDesc',inherited).name,'copy');
        assert.equal(t.graphCall('GetTextureDesc',inherited).clearBuffer,false);
    });
    g.tick(1);
});

test('Transient storage images receive their clear before dispatch even without an explicit UseTexture',()=>{
    let calls=0;
    const adapter={compute:{run(header,shader,bytes){
        if(!header)return null;
        assert.deepEqual([...bytes.slice(0,4)],[255,0,0,255]);
        bytes.fill(0);calls++;
    }}};
    const g=graphTrial(t=>{
        const x=t.graphCall('GetTextureDesc',t.color);
        Object.assign(x,{format:8,enableRandomWrite:true,clearBuffer:true,clearColor:M.color(1,0,0,1)});
        addCommandPass(t,'draw','Compute',(cmd,data)=>{
            data.image=cmd('CreateTransientTexture',x);
            cmd('AllowPassCulling',false);
        });
        addCommandPass(t,'culled','Compute',(cmd,data)=>{data.image=cmd('CreateTransientTexture',x)});
    },{doc:imageKernel(),adapter,render:(s,data,{cmd})=>{
        assert.equal(data.label,'draw');
        const c=s.compute.asset('test');
        s.call(cmd.$type,'SetComputeTextureParam',cmd,[c,0,'surface',data.image]);
        s.call(cmd.$type,'DispatchCompute',cmd,[c,0,12,8,1]);
    }});
    g.tick(3);assert.equal(calls,3);
});

function isolate(channel){
    const row=Array(20).fill(0);
    row[channel*6]=1;row[19]=1;
    return row;
}
const drawPass=(s,cmd,mat,pass=0)=>s.call(cmd.$type,'DrawProcedural',cmd,[
    s.call('Matrix4x4','get_identity',null,[]),mat,pass,0,3,1,null
]);

test('Framebuffer reads follow their attachment indices and the selected procedural pass',()=>{
    const expected=isolate(2);
    const g=graphTrial(t=>{
        const tmp=t.graphCall('CreateTexture',t.color);
        addCommandPass(t,'fetch','Raster',cmd=>{
            cmd('SetInputAttachment',t.color,2,1,0,-1);
            cmd('SetRenderAttachment',tmp,0,2);
        });
        t.call(G+'Util.RenderGraphUtils','AddCopyPass',null,[t.graph,tmp,t.color],'','graph source destination');
    },{doc:{commands:true,attachmentPasses:{Glowing:[null,{fetch:2,outputs:[expected]}]}},
        render:(s,_,{cmd})=>drawPass(s,cmd,{$type:'Material',shader:{name:'Glowing'},values:{}},1)});
    g.tick(2);
    assert.deepEqual([...g.state.features.output(g.state.find('Scope'),{}).grade],expected);
});

test('texture-only passes select the shader by material ID without material reflection',()=>{
    for(const fetch of [true,false]){
        const expected=isolate(fetch?1:2);
        const g=graphTrial(t=>{
            const temp=t.graphCall('CreateTexture',t.color);
            addCommandPass(t,'compiled','Raster',(cmd,d)=>{
                d.source=t.color;
                if(fetch)cmd('SetInputAttachment',t.color,0,1,0,-1);
                else cmd('UseTexture',t.color,1);
                cmd('SetRenderAttachment',temp,0,2);
            });
            t.call(G+'Util.RenderGraphUtils','AddCopyPass',null,[t.graph,temp,t.color],'','graph source destination');
        },{doc:{commands:true,passMaterials:{0:{shader:'FromCamera',inputs:{}},1:{shader:'FromTexture',inputs:{}}},
                attachmentPasses:{FromCamera:[{fetch:0,outputs:[isolate(1)]}],
                    FromTexture:[{input:'_Scene',outputs:[isolate(2)]}]}},
            render:(s,d,{cmd})=>{
                const mat=s.visual.asset({name:'Display',materialId:fetch?0:1});
                assert.equal(mat.shader,undefined);
                if(!fetch)s.call('Material','SetTexture',mat,['_Scene',s.call(texture,'op_Implicit',null,[d.source],'Texture')]);
                drawPass(s,cmd,mat);
            }});
        g.tick(2);
        assert.deepEqual([...g.state.features.output(g.state.find('Scope'),{}).grade],expected);
    }
});

test('A single full-screen draw produces independent channel transforms on three imported color surfaces',()=>{
    const surfaces=[],outputs=[isolate(2),isolate(0),isolate(1)];
    const g=graphTrial(t=>{
        if(!surfaces.length)for(let i=0;i<3;i++)surfaces.push(t.s.call('RenderTexture','.ctor',null,[96,64,0,0]));
        const handles=surfaces.map(rt=>t.graphCall('ImportTexture',{$type:R+'RTHandle',rt},
            {$type:G+'RenderTargetInfo',$struct:true,format:rt.graphicsFormat,width:96,height:64,volumeDepth:1,msaaSamples:1}));
        for(const h of handles){
            assert.equal(t.graphCall('GetRenderTargetInfo',h).height,64);
            assert.throws(()=>t.graphCall('GetTextureDesc',h),/RenderTargetInfo/);
        }
        addCommandPass(t,'split','Raster',(cmd,data)=>{
            data.src=t.color;
            cmd('UseTexture',t.color,1);
            for(const i of [1,0,2])cmd('SetRenderAttachment',handles[i],i,6);
        });
    },{doc:{materialOps:true,commands:true,attachmentPasses:{Bands:[{input:'_Image',outputs}]}},
        render:(s,data,{cmd})=>{
            const mat=s.call('Material','.ctor',null,[{$type:'Shader',name:'Bands'}]);
            const t=s.call(texture,'op_Implicit',null,[data.src],'Texture');
            s.call('Material','SetTexture',mat,['_Image',t]);
            drawPass(s,cmd,mat);
        }});
    g.tick(2);
    const passes=g.state.targets.passes().filter(p=>p.featureCopy);
    assert.equal(passes.length,3);
    for(const [i,t]of surfaces.entries())assert.deepEqual([...passes.find(p=>p.info.target===t.id).info.grade],outputs[i]);
    assert.equal(g.state.features.output(g.state.find('Scope'),{}).grade,undefined);
});

test('Color and input attachments validate slot, shape, duplicate and sampled access at record time',()=>{
    const g=graphTrial(t=>{
        const a=t.graphCall('CreateTexture',t.color),small=t.graphCall('CreateTexture',{...t.graphCall('GetTextureDesc',t.color),width:88});
        addCommandPass(t,'invalid','Raster',cmd=>{
            cmd('SetRenderAttachment',t.color,0,2);
            assert.throws(()=>cmd('SetRenderAttachment',a,0),/duplicate|one color/i);
            assert.throws(()=>cmd('SetRenderAttachment',a,-1),/attachment index/);
            assert.throws(()=>cmd('SetInputAttachment',small,0),/sizes differ/);
            assert.throws(()=>cmd('SetInputAttachment',t.color,0),/attachment/);
            assert.throws(()=>cmd('SetInputAttachment',a,0,2),/read/i);
            cmd('SetInputAttachment',a,0,1);
            assert.throws(()=>cmd('UseTexture',a,1),/attachment/);
            assert.throws(()=>cmd('SetInputAttachment',a,1),/attachment/);
        });
    });
    g.tick(1);
});

test('A color clear can address an array of outputs and leaves no previous image bound',()=>{
    const g=graphTrial(t=>{
        const tmp=t.graphCall('CreateTexture',t.color);
        addCommandPass(t,'clear','Raster',cmd=>{
            cmd('SetRenderAttachment',tmp,0);
            cmd('SetRenderAttachment',t.color,1);
        });
    },{render:(s,data,{cmd})=>{
        const values=[M.color(1,0,0,1),M.color(0,1,0,1)];
        assert.throws(()=>s.call(cmd.$type,'ClearRenderTarget',cmd,[1,values.concat(values),1,0]),/clear color/);
        s.call(cmd.$type,'ClearRenderTarget',cmd,[1,values,1,0]);
    }});
    g.tick(2);
    const c=g.state.features.output(g.state.find('Scope'),{}).clear;
    assert.deepEqual(Array.from(c,x=>Math.round(x*255)),[0,255,0,255]);
});

// Single-sample program emitted from the ColorStudy shader. The graph
// evaluates each material and property block when recording its pass.
const gradeProgram={"outputs":[[[24],0,0,0,[19],0,[25],0,0,[21],0,0,[26],0,[23],0,0,0,[3],0]],"ops":[["u",0,0],["u",0,1],["u",0,2],["u",0,3],["u",1,0],["*",[0],[4]],["*",[1],[4]],["*",[2],[4]],["u",2,0],["u",2,1],["u",2,2],["u",2,3],["u",3,0],["max",[12],0],["min",[13],1],["-",[5],1],["-",[6],1],["-",[7],1],["*",[15],[14]],["*",[8],[14]],["*",[16],[14]],["*",[9],[14]],["*",[17],[14]],["*",[10],[14]],["+",1,[18]],["+",1,[20]],["+",1,[22]]],"parameters":[{"name":"_Tone","width":4,"color":true,"gamma":true,"initial":[1,1,1,1]},{"name":"_Exposure","width":1,"initial":1},{"name":"_Lift","width":4,"initial":[0,0,0,0]},{"name":"_Mix","width":1,"initial":0.5}],"input":"_BlitTexture","bilinear":true,"blit":true};
function colorStudy(config,prepare,entry=gradeProgram){
    let mat,block;
    const g=graphTrial(t=>{
        const tmp=t.graphCall('CreateTexture',t.color);
        addCommandPass(t,'tint','Raster',(cmd,data)=>{
            data.src=t.color;
            cmd('UseTexture',t.color,1);
            cmd('SetRenderAttachment',tmp,0,2);
        });
        t.call(G+'Util.RenderGraphUtils','AddCopyPass',null,[t.graph,tmp,t.color],'','graph source destination');
    },{doc:{materialOps:true,commands:true,attachmentPasses:{ColorStudy:[entry]},...config},
        render:(s,data,{cmd})=>{
            mat??=s.call('Material','.ctor',null,[{$type:'Shader',name:'ColorStudy'}]);
            block??=s.call('MaterialPropertyBlock','.ctor',null,[]);
            const src=s.call(texture,'op_Implicit',null,[data.src],'Texture');
            const change=(object,method,...args)=>s.call(object.$type,method,object,args);
            change(block,'SetTexture','_BlitTexture',src);
            prepare(s,mat,block,change);
            s.call(cmd.$type,'DrawProcedural',cmd,[
                s.call('Matrix4x4','get_identity',null,[]),mat,0,0,3,1,block
            ]);
        }});
    return ()=>{
        g.tick(1);
        return [...g.state.features.output(g.state.find('Scope'),{}).grade];
    };
}
test('An affine pass resolves four properties, snapshots edits and honors a per-draw override',()=>{
    let phase=0;
    const run=colorStudy({linearPasses:false},(s,mat,block,change)=>{
        change(mat,'SetColor','_Tone',M.color(.5,1,.25,.5));
        change(mat,'SetFloat','_Mix',phase===0?.5:2);
        change(mat,'SetFloat','_Exposure',.25);
        change(mat,'SetVector','_Lift',M.q(.2,.3,.4,.5));
        change(block,'SetFloat','_Exposure',phase===0?2:1);
        phase++;
    });
    const first=run(),next=run(),again=run();
    const lanes=row=>[0,6,12,18,4,9,14,19].map(i=>+row[i].toFixed(4));
    assert.deepEqual(lanes(first),[1,1.5,.75,.5,.1,.15,.2,0]);
    assert.deepEqual(lanes(next),[.5,1,.25,.5,.2,.3,.4,0]);
    assert.deepEqual(again,next);
    assert.deepEqual(lanes(first),[1,1.5,.75,.5,.1,.15,.2,0]);
});
test('Linear color properties convert RGB once and distinguish a raw block vector',()=>{
    let phase=0;
    const run=colorStudy({linearPasses:true,blockLinear:true},(s,m,b,set)=>{
        set(m,'SetFloat','_Mix',1);
        set(m,'SetFloat','_Exposure',1);
        set(m,'SetColor','_Tone',M.color(.5,.5,.5,.5));
        if(phase===1)set(b,'SetVector','_Tone',M.q(.5,.5,.5,.5));
        if(phase===2)set(b,'SetColor','_Tone',M.color(.5,.5,.5,.5));
        phase++;
    });
    const material=run(),vector=run(),tint=run();
    for(const row of [material,tint]){
        for(const lane of [0,6,12])assert.ok(Math.abs(row[lane]-.21404114)<1e-5);
        assert.equal(row[18],.5);
    }
    assert.equal(vector[0],.5);
});
test('Uniform programs fail on a zero divisor or a forward reference before drawing',()=>{
    for(const [command,message]of [[['/',1,0],/Zero divisor/],[['+',[0],3],/reference/]]){
        const pass={...gradeProgram,ops:[command]};
        assert.throws(colorStudy({},()=>{},pass),message);
    }
});

for(const compatibility of [false,true])test('Camera grades use the shared animated material in compatibility mode '+compatibility,()=>{
    const {doc}=loadExample('../Validation/Fixtures/survey');
    const material={name:'Ink',materialId:8,shader:'ColorStudy'};
    const inputs={_Exposure:.75,_Mix:1,_Tone:[.5,.75,1,1],_Lift:[.125,0,.25,0]};
    const config={screenPass:'Palette',event:600,pass:0,material,uniformPass:'ColorStudy'};
    Object.assign(doc,{assets:[],init:{},types:{},symbols:{},featureSets:[[config]],linearPasses:false,
        renderCompatibility:compatibility,graphPasses:!compatibility,materialOps:true,
        attachmentPasses:{ColorStudy:[gradeProgram],Hue:[{...gradeProgram,parameters:gradeProgram.parameters.map(p=>p.name==='_Exposure'?{...p,name:'_Power',initial:2}:p)}],Other:[{...gradeProgram,input:'_MainTex'}]},passMaterials:{8:{shader:'ColorStudy',inputs}},
        materialDefaults:{8:{shader:'ColorStudy'}}});
    const game=play('',new Map(),{},{doc,program:[]}),s=game.state,scope=s.find('Scope');
    const m=s.visual.asset(material);
    const render=()=>{
        game.tick(1,.02);
        return s.features.output(scope,scope.projection).grade;
    };
    const first=render();
    assert.equal(first[0],.375);assert.equal(first[4],.125);assert.equal(first[14],.25);
    s.call('Material','SetFloat',m,['_Exposure',.5]);
    s.call('Material','SetColor',m,['_Tone',M.color(.5,.75,.25,1)]);
    s.call('Material','SetVector',m,['_Lift',M.q(0,.1,0,1)]);
    const second=render();
    assert.equal(second[0],.25);assert.equal(second[12],.125);
    assert.ok(Math.abs(second[9]-.1)<1e-6);
    assert.equal(first[0],.375);
    s.call('Material','SetFloat',m,['_Mix',-.1]);
    const third=render();
    assert.equal(third[0],1);assert.equal(third[14],0);
    const replace=name=>s.call('Material','set_shader',m,[{$type:'Shader',name}]);
    assert.throws(()=>replace('Other'),/_BlitTexture/);
    assert.throws(()=>replace('Noise'),/_BlitTexture/);
    s.call('Material','SetFloat',m,['_Mix',1]);
    replace('Hue');assert.equal(render()[0],1);
    s.call('Material','SetFloat',m,['_Power',1]);assert.equal(render()[0],.5);
    replace('ColorStudy');assert.equal(render()[0],.25);
});
