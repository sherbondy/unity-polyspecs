import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const M=polyMath(),R='Rendering.',P=R+'RTHandleSystem',H=R+'RTHandle',G=R+'RTHandles',U=R+'Universal.RenderingUtils';
function harness(){
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],nodes:[],
        aspect:1.25,features:true,targets:{},commands:true,pipelineHooks:true,host:{}},[]);
    const f=s.features,invoke=(type,name,x,args=[],names='',param='',result='')=>f.call(type,name,x,args,result,param,names);
    const pool=invoke(P,'.ctor',null);
    const p=(name,args,names,param)=>invoke(P,name,pool,args,names,param);
    const g=(name,args,names,param)=>invoke(G,name,null,args,names,param);
    const h=(x,name,...args)=>invoke(H,name,x,args);
    const alloc=(x,y)=>p('Alloc',[x,y],'width height');
    const scale=(a,b)=>p('Alloc',[M.v2(a,b)],'scaleFactor');
    return {s,p,g,h,scale,alloc,invoke};
}
test('independent camera histories survive changes in size and retain their previous viewport',()=>{
    const {s,p,h,scale,alloc}=harness();
    p('Initialize',[100,60]);
    const half=scale(.5,.25),fixed=alloc(24,14),texture=half.rt;
    assert.deepEqual(h(half,'get_referenceSize'),M.v2(50,15));
    assert.deepEqual(h(half,'GetScaledSize'),M.v2(25,4));
    assert.deepEqual(h(half,'GetScaledSize',M.v2(15,10)),M.v2(8,2));
    p('SetReferenceSize',[50,48]);
    const first=h(half,'get_rtHandleProperties');
    assert.deepEqual(first.previousViewportSize,M.v2(50,48));
    assert.deepEqual(first.rtHandleScale,M.q(.5,.8,.5,.8));
    h(fixed,'SetCustomHandleProperties',first);
    first.currentViewportSize.x=0;
    p('SetReferenceSize',[128,30]);
    const next=p('get_rtHandleProperties');
    assert.deepEqual(next.currentRenderTargetSize,M.v2(128,60));
    assert.deepEqual(next.previousRenderTargetSize,M.v2(100,60));
    assert.deepEqual(next.rtHandleScale,M.q(1,.5,.5,.8));
    assert.deepEqual(h(fixed,'get_rtHandleProperties').currentViewportSize,M.v2(50,48));
    h(fixed,'ClearCustomHandleProperties');
    assert.deepEqual(h(fixed,'get_rtHandleProperties').currentViewportSize,M.v2(128,30));
    assert.equal(half.rt,texture);
    assert.equal(half.rt.width,64);
    p('ResetReferenceSize',[12,12]);
    assert.equal(half.rt,texture);
    assert.deepEqual(h(half,'GetScaledSize'),M.v2(6,3));
    assert.equal(s.targets.allocated,6*3+24*14);
    p('Dispose');p('Dispose');
    assert.equal(half.rt,null);
    assert.equal(s.targets.allocated,24*14);
    h(fixed,'Release');h(fixed,'Release');
    assert.equal(s.targets.allocated,0);
});
test('resize rejects an over-budget group or invalid dimension without losing the previous images',()=>{
    const {s,p,h,scale}=harness();
    p('Initialize',[64,64]);
    const list=Array.from({length:5},()=>scale(1,1));
    const refs=list.map(h=>h.rt);
    p('SetReferenceSize',[48,48]);
    for(const dim of [1024,65536]){
        assert.throws(()=>p('SetReferenceSize',[dim,dim]),e=>/megapixel|dimensions/.test(e.message));
        assert.deepEqual(p('get_rtHandleProperties').currentViewportSize,M.v2(48,48));
        assert.equal(p('GetMaxWidth'),64);
        assert.equal(s.targets.allocated,5*64*64);
        for(const [i,x] of list.entries()){
            assert.equal(x.rt,refs[i]);assert.ok(x.rt.created);
            assert.equal(x.rt.width,64);assert.deepEqual(h(x,'get_referenceSize'),M.v2(64,64));
        }
    }
    h(list.pop(),'Release');
    p('SetReferenceSize',[1024,1024]);
    assert.equal(s.targets.allocated,4194304);
    p('Dispose');assert.equal(s.targets.allocated,0);
});
test('wrappers distinguish render texture ownership, external texture access and by-value sizes',()=>{
    const {s,g,h,invoke}=harness();
    const rt=s.targets.make([24,16,0],false);
    s.targets.create(rt);
    const external=g('Alloc',[rt],'tex','Texture');
    assert.equal(h(external,'get_rt'),null);
    assert.equal(h(external,'get_externalTexture'),rt);
    assert.equal(invoke(H,'op_Implicit',null,[external],'','','Texture'),rt);
    assert.equal(h(external,'op_Implicit',external),null);
    g('Release',[external]);
    const view=g('Alloc',[rt,false],'tex transferOwnership','RenderTexture');
    assert.equal(h(view,'get_rt'),rt);
    assert.deepEqual(h(view,'GetScaledSize'),M.v2());
    const size=M.v2(50,20);
    h(view,'GetScaledSize',size).x=0;
    assert.equal(size.x,50);
    h(view,'Release');
    assert.equal(s.targets.allocated,384);
    const owner=g('Alloc',[rt,true],'tex transferOwnership','RenderTexture');
    g('Release',[owner]);assert.equal(s.targets.allocated,0);
});
test('shared scaled descriptors resize in place and reallocate on policy changes',()=>{
    const {s,g,h,invoke}=harness();
    g('Initialize',[140,96]);g('SetReferenceSize',[70,64]);
    assert.deepEqual(g('CalculateRatioAgainstMaxSize',[70,24]),M.v2(.5,.25));
    const d=s.targets.descriptor([64,64,0,0]),state={h:null},slot=s.ref(state,'h');
    const update=factor=>invoke(U,'ReAllocateHandleIfNeeded',null,[slot,factor,d,1,1,'Map'],'handle scaleFactor descriptor filterMode wrapMode name');
    assert.equal(update(M.v2(.5,.25)),1);
    const old=state.h;
    assert.equal(old.rt.width,70);
    assert.equal(d.width,64);
    assert.equal(update(M.v2(.5,.25)),0);
    g('SetReferenceSize',[190,35]);
    assert.equal(state.h,old);assert.equal(old.rt.width,95);
    assert.equal(update(M.v2(.5,.25)),0);
    assert.equal(update(M.v2(.25,.5)),1);
    assert.equal(old.rt,null);assert.equal(state.h.rt.width,48);
    h(state.h,'Release');assert.equal(s.targets.allocated,0);
});
