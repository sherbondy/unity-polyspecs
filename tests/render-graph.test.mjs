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
        assert.throws(()=>graphCall('CreateTexture',spec),/single-sample/);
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
        assert.equal(h.released,true);
        call(R+'RTHandle','Release',owner.h);
        call(R+'RTHandle','Release',owner.h);
        assert.equal(call(texture,'IsValid',graphCall('ImportTexture',owner.h)),0);
    });
    g.tick(10);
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
