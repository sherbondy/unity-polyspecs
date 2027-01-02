import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath,runtimeSource} from '../tools/runtime.mjs';
import {runInNewContext} from 'node:vm';

const U='UIElements.',PS=U+'PanelSettings',IP=U+'IPanel',VE=U+'VisualElement';
const M=polyMath();
function fixture(count=1,settings={},adapter={},viewportDpi=0){
    const methods=[],nodes=[];
    for(let i=0;i<count;i++){
        const root={name:'page'+i,rect:[0,0,360,240],children:[{
            type:'UIElements.Button',name:'title',text:'Hello',rect:[5,7,60,31],background:[1,0,0,1]
        }]};
        nodes.push({id:i+1,name:'Billboard'+i,document:{enabled:true,settings:{$type:PS,...settings},layout:{width:360,height:240,root}}});
    }
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],aspect:1.5,ortho:1,ui:true,
        toolkit:{graphic:{mesh:'unit'}},panelViews:true,targets:{},nodes,viewportDpi},methods,adapter);
    const doc=(n=1)=>s.map[n].document;
    const tick=()=>s.tick(1/60);
    const rt=(width,height)=>s.call('RenderTexture','.ctor',null,[width,height,16,0]);
    const prop=(name,...a)=>s.call(PS,(a.length?'set_':'get_')+name,doc().settings,a);
    const map=(panel,x,y)=>s.call(U+'RuntimePanelUtils','ScreenToPanel',null,[panel,M.v2(x,y)]);
    const fn=f=>({id:methods.push((r,args)=>f(...args))-1,args:1});
    return {s,doc,tick,rt,prop,map,fn};
}

const rect=(s,p)=>s.call(VE,'get_layout',p.root,[]);
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-4,x+' vs '+y);
test('a retained panel moves between displays, resizes with its attachment and falls back after destruction',()=>{
    const {s,doc,tick,rt,prop,map}=fixture(1,{scale:2}),p=doc().panel,t=rt(192,96);
    tick();
    const w=s.call('Screen','get_width',null,[]),h=s.call('Screen','get_height',null,[]);
    assert.equal(p.width,w/2);assert.equal(p.height,h/2);
    const label=p.root.children[0];
    prop('targetTexture',t);tick();
    assert.equal(prop('targetTexture'),t);
    assert.equal(s.call(IP,'get_scaledPixelsPerPoint',p,[]),2);
    assert.deepEqual({...rect(s,p)},{x:0,y:0,width:96,height:48});
    assert.deepEqual({...map(p,26,44)},{x:13,y:22});
    const pass=s.targets.passes()[0];
    assert.equal(pass.info.target,t.id);assert.equal(pass.info.aspect,2);
    assert.equal(pass.info.size,.5);near(p.draw.s.x,1/48);near(p.draw.s.y,1/48);
    assert.equal(s.toolkit.views.owner(label.node),doc().settings);
    s.call('RenderTexture','Release',t,[]);
    s.call('RenderTexture','set_width',t,[240]);s.call('RenderTexture','Create',t,[]);tick();
    assert.equal(rect(s,p).width,120);assert.equal(s.targets.passes()[0].info.aspect,2.5);
    const second=rt(96,96);
    prop('targetTexture',second);tick();
    assert.equal(s.targets.passes()[0].info.target,second.id);assert.equal(rect(s,p).width,48);
    s.call('Object','DestroyImmediate',null,[second]);tick();
    assert.equal(prop('targetTexture'),null);assert.equal(rect(s,p).width,w/2);
    assert.equal(label,p.root.children[0]);assert.equal(s.targets.passes().length,0);
    assert.equal(s.toolkit.views.owner(label.node),null);
    prop('targetDisplay',1);tick();assert.equal(p.shown,false);
    prop('targetDisplay',0);tick();assert.equal(p.shown,true);
});
test('physical UI panels snap edges on their own display grid and recover on a DPI change',()=>{
    const {s,doc,tick,rt,prop,map}=fixture(1,{scaleMode:1,referenceDpi:255,fallbackDpi:96});
    const p=doc().panel;
    prop('targetTexture',rt(800,640));
    tick();
    const card=p.root.children[0];
    const style=s.call(VE,'get_style',card,[]);
    const width=()=>s.call(VE,'get_layout',card,[]).width;
    s.call(U+'IStyle','set_width',style,[s.call(U+'StyleLength','op_Implicit',null,[210])]);
    tick();
    assert.equal(s.call('Screen','get_dpi',null,[]),0);
    near(p.density,96/255);
    near(map(p,96,0).x,255);
    near(width(),79*255/96);
    prop('fallbackDpi',prop('referenceDpi'));tick();
    near(p.density,1);
    near(map(p,96,0).x,96);
    near(width(),210);
    s.adapter.dpi=510;tick();
    near(p.density,2);
    near(map(p,96,0).x,48);
    near(width(),210);
});
test('panel scale uses the physical DPI, fallback or matching axis, and routes callbacks in pixels',()=>{
    const {s,doc,tick,rt,prop,map,fn}=fixture(1,{scaleMode:1,referenceDpi:100,fallbackDpi:180},{dpi:220}),p=doc().panel;
    prop('targetTexture',rt(600,360));tick();
    near(p.density,2.2);near(rect(s,p).width,600/2.2);
    s.adapter.dpi=0;tick();near(p.height,200);
    prop('fallbackDpi',-1);prop('referenceDpi',0);tick();
    assert.equal(prop('referenceDpi'),96);assert.equal(prop('fallbackDpi'),96);near(p.height,360);
    prop('referenceResolution',M.v2(300,120));prop('scaleMode',2);
    assert.deepEqual({...prop('referenceResolution')},{x:300,y:120});
    for(const [mode,match,axis] of [[0,.25,2.25],[0,.75,2.75],[1,.5,3],[2,.5,2],[0,0,2],[0,1,3]]){
        prop('match',match);prop('screenMatchMode',mode);tick();
        near(p.density,axis);near(rect(s,p).height,360/axis);
    }
    prop('scale',.5);tick();near(p.density,1.5);
    s.call(PS,'SetScreenToPanelSpaceFunction',doc().settings,[fn(a=>M.v2(a.x-30,a.y+6))]);
    assert.deepEqual({...map(p,48,6)},{x:12,y:8});
    s.call(PS,'SetScreenToPanelSpaceFunction3D',doc().settings,[fn(a=>M.v(a.x*2,a.y*3,60))]);
    assert.deepEqual({...map(p,12,3)},{x:16,y:6});
    s.call(PS,'SetScreenToPanelSpaceFunction3D',doc().settings,[null]);
    assert.deepEqual({...map(p,12,3)},{x:8,y:2});
});
test('shared settings collect one pass, sorting, clear ownership and independent camera culling',()=>{
    const {s,doc,tick,rt,prop}=fixture(4),t=rt(192,96),a=doc(),b=doc(2),c=doc(3),other=doc(4);
    prop('targetTexture',t);prop('sortingOrder',4);prop('clearDepthStencil',false);
    b.settings=a.settings;
    c.settings.targetTexture=t;c.settings.sortingOrder=-2;c.settings.clearColor=true;
    s.call(PS,'set_colorClearValue',c.settings,[M.color(.5,.75,1,1)]);
    tick();
    const passes=s.targets.passes();
    assert.equal(passes.length,2);
    const [first,second]=passes;
    assert.equal(first.info.panelSettings,c.settings);
    assert.equal(second.info.panelSettings,a.settings);
    assert.deepEqual([...first.info.clear],[.5,.75,1,1]);
    assert.equal(first.info.clearFlags,2);
    assert.equal(second.info.clearFlags,4);
    assert.throws(()=>s.targets.passes(1),/combined game camera/);
    const start=runtimeSource.indexOf('function exclusions(n,elements)'),end=runtimeSource.indexOf('function layer(index,behind',start);
    assert.ok(start>0&&end>start);
    const views=[...passes,{info:{}}].map(x=>({used:true,mask:-1,info:x.info}));
    const excludes=runInNewContext('('+runtimeSource.slice(start,end).trim()+')',
        {runtime:s,filters:true,views,substitute:null,splitHUD:false});
    const check=(d,mask)=>assert.equal(excludes(d.panel.root.children[0].node,{}),mask);
    check(a,512|1|4);check(b,512|1|4);check(c,512|2|4);check(other,1|2);
    assert.equal(excludes({layer:0},{}),3);
    a.$enabled=false;tick();assert.equal(s.targets.passes().length,2);
    b.$enabled=false;tick();assert.equal(s.targets.passes().length,1);
    c.$enabled=false;tick();assert.equal(s.targets.passes().length,0);
});
test('texture projection is opt-in and accepts a 3D hit for the same hand or mouse event route',()=>{
    const {s,doc,tick,rt,prop,fn}=fixture(1,{scale:2});
    prop('targetTexture',rt(240,128));tick();
    const p=doc().panel,label=p.root.children[0];
    const ray={origin:M.v(),direction:M.v(0,0,1),panelViewport:M.v2(.5,.75)};
    const w=s.call('Screen','get_width',null,[]),h=s.call('Screen','get_height',null,[]);
    assert.equal(s.ui.hit(ray,null,12,-1),null);
    let sample=null;
    s.call(PS,'SetScreenToPanelSpaceFunction3D',doc().settings,[fn(a=>{
        sample=a;
        return M.v(a.x-w/2+40,a.y-h/4+24,5);
    })]);
    const hit=s.ui.hit(ray,null,12,-1);
    assert.equal(sample.x,w/2);assert.equal(sample.y,h/4);
    assert.equal(hit.n,label.node);
    assert.equal(hit.point.z,.55);
    assert.equal(s.ui.hit(ray,null,.13,-1),null);
    assert.equal(s.ui.hit(ray,null,12,0),null);
    assert.equal(s.ui.hit(ray,M.v(0,0,1),.1,-1),null);
    const log=[];
    for(const name of ['PointerDown','PointerUp','Click']){
        s.call(U+'CallbackEventHandler','RegisterCallback',label,
            [fn(e=>log.push([name,e.position.x,e.position.y,e.position.z,e.localPosition.x,e.localPosition.y])),0],
            U+name+'Event','UIElements.EventCallback`1');
    }
    const move=(x,down)=>{
        s.input.point=M.v2(x,.75);s.input.held=down;s.input.down=down;s.ui.ray(ray);s.ui.tick();
    };
    move(.5,true);move(.5,false);move(.3,false);
    assert.deepEqual(log,['PointerDown','PointerUp','Click'].map(n=>[n,20,12,2.5,15,5]));
    assert.equal(s.ui.slots[0].hit,null);
    s.call(PS,'SetScreenToPanelSpaceFunction',doc().settings,[fn(()=>M.v2(NaN,10))]);
    assert.equal(s.ui.hit(ray,null,12,-1),null);
    s.call(PS,'SetScreenToPanelSpaceFunction',doc().settings,[null]);
    assert.equal(s.ui.hit(ray,null,12,-1),null);
});

test('a calibrated viewport supplies one DPI to Screen, DisplayInfo and physical panels',()=>{
    for(const viewportDpi of [96,221.75,255]){
        const {s,doc,tick,prop,rt,map}=fixture(1,{scaleMode:1,referenceDpi:100,fallbackDpi:180},{dpi:310},viewportDpi);
        prop('targetTexture',rt(600,360));
        for(const reported of [310,0,NaN]){
            s.adapter.dpi=reported;tick();
            assert.equal(s.call('Screen','get_dpi',null,[]),viewportDpi);
            near(s.call('Screen','get_mainWindowDisplayInfo',null,[]).physicalDpi,viewportDpi);
            const panel=doc().panel;
            near(panel.density,viewportDpi/100);
            near(map(panel,viewportDpi,0).x,100);
            near(rect(s,panel).width,60000/viewportDpi);
        }
    }
});

test('missing or invalid physical densities use Unity component fallbacks',()=>{
    const {s,doc,tick,prop,rt}=fixture(1,{scaleMode:1,referenceDpi:100,fallbackDpi:180});
    prop('targetTexture',rt(600,360));
    for(const reported of [0,undefined,-10,Infinity,NaN]){
        s.adapter.dpi=reported;tick();
        assert.equal(s.call('Screen','get_dpi',null,[]),0);
        near(doc().panel.density,1.8);
    }
});
