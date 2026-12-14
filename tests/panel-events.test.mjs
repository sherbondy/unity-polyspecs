import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';
const M=polyMath();
const el='UIElements.VisualElement',focusable='UIElements.Focusable',capture='UIElements.PointerCaptureHelper';

function setup(){
    const table=[];
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,
        toolkit:{graphic:{mesh:'unit'}},xr:{hands:true},aspect:1.6,ortho:1,
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:480,height:300,
            root:{rect:[0,0,480,300],children:[
                {name:'Inner',type:'UIElements.VisualElement',rect:[70,25,300,230],children:[
                    {name:'Go',type:'UIElements.Button',rect:[20,10,80,60]},
                    {name:'Stop',type:'UIElements.Button',rect:[160,10,80,60]}
                ]}
            ]}}}}]},table);
    const panel=s.map[1].document.panel,root=panel.root,inner=root.children[0],[go,stop]=inner.children;
    const tick=(n=1)=>{for(let i=0;i<n;i++)s.tick(1/60)};
    const fn=f=>({id:table.push((r,args)=>f(...args))-1,args:1});
    const on=(e,name,callback,trickle=false,once=false)=>{
        const handler=fn(callback);
        s.call('UIElements.CallbackEventHandler',once?'RegisterCallbackOnce':'RegisterCallback',e,[handler,+trickle],
            'UIElements.'+name+'Event','UIElements.EventCallback`1');
        return handler;
    };
    const hit=(node,held=false,dx=0,dy=0,slot=2)=>{
        const w=s.world(node.node);
        const p=s.project(node.node,M.v(dx,-dy),false);
        const normal=M.rotate(w.q,M.v(0,0,1));
        const origin=M.sub(p,M.scale(normal,.4));
        s.spatial.update({slot,mode:1,x:.5,y:.5,held,strength:+held,ray:[...M.ar(origin),...M.ar(normal)]});
        tick();
    };
    tick();
    return {s,root,inner,go,stop,panel,tick,hit,fn,on};
}

test('Trickle, target and bubble handlers receive the same panel position and distinct local coordinates',()=>{
    const {s,root,inner,go,hit,on}=setup();
    const seen=[];
    function receive(prefix){
        return evt=>{
            const local=s.call('UIElements.PointerEventBase`1','get_localPosition',evt,[]);
            const xy=s.call('UIElements.IPointerEvent','get_position',evt,[]);
            assert.equal(evt.pointerType,'tracked');
            assert.equal(evt.pointerId,24);
            assert.equal(evt.target,go);
            assert.equal(evt.pressedButtons,1);
            assert.equal(evt.button,0);
            seen.push([prefix,Math.round(local.x),Math.round(local.y),Math.round(xy.x),Math.round(xy.y)]);
        };
    }
    on(root,'PointerDown',receive('trickle'),true);
    on(go,'PointerDown',receive('button'));
    on(inner,'PointerDown',receive('parent'));
    on(root,'PointerDown',receive('root'));
    hit(go,true,11,-8);
    assert.deepEqual(seen,[['trickle',141,57,141,57],['button',51,22,141,57],
        ['parent',71,32,141,57],['root',141,57,141,57]]);
});

test('Once callbacks, inspection of capture owners and release when disabled',()=>{
    const {s,root,go,stop,panel,hit,on,tick}=setup();
    let once=0,outs=0,local;
    const cap=(name,...args)=>s.call(capture,name,null,args);
    on(go,'PointerDown',evt=>{once++;cap('CapturePointer',go,evt.pointerId)},false,true);
    on(go,'PointerCaptureOut',evt=>{outs++;assert.equal(evt.pointerId,24)});
    on(go,'PointerMove',evt=>local=evt.localPosition.x);
    hit(go,true);
    assert.equal(cap('GetCapturingElement',panel,24),go);
    assert(cap('HasPointerCapture',go,24));
    hit(stop,true);
    assert.equal(Math.round(local),180);
    s.call(el,'SetEnabled',root,[false]);tick();
    assert.equal(outs,1);
    assert.equal(cap('GetCapturingElement',panel,24),null);
    hit(go,false);
    s.call(el,'SetEnabled',root,[true]);tick();
    hit(go,true);
    assert.equal(once,1);
    assert(!cap('HasPointerCapture',go,24));
});

test('Focus can be explicitly moved, blocked by a handler, and released with Blur',()=>{
    const {s,root,go,stop,on,hit}=setup();
    const changes=[];
    const controller=s.call(el,'get_focusController',root,[]);
    const current=()=>s.call('UIElements.FocusController','get_focusedElement',controller,[]);
    on(root,'FocusIn',e=>changes.push(e.target.name));
    on(go,'Blur',e=>changes.push('left '+e.relatedTarget.name));
    on(stop,'PointerDown',e=>s.call('UIElements.FocusController','IgnoreEvent',controller,[e]));
    hit(go,true);hit(go,false);
    assert.equal(current(),go);
    hit(stop,true);hit(stop,false);
    assert.equal(current(),go);
    s.call(el,'Focus',stop,[]);
    assert.deepEqual(changes,['Go','Stop','left Stop']);
    s.call(focusable,'Blur',stop,[]);
    assert.equal(current(),null);
    s.call(focusable,'set_focusable',go,[0]);
    s.call(el,'Focus',go,[]);
    assert.equal(current(),null);
});

test('Button Clickable replacement, event information, default cancellation and removal',()=>{
    const {s,go,on,hit,fn}=setup();
    const received=[],button='UIElements.Button',type='UIElements.Clickable';
    const old=s.call(button,'get_clickable',go,[]);
    const handler=fn(e=>received.push([e.target.name,e.pointerId]));
    const model=s.call(type,'.ctor',null,[handler],null,'System.Action`1');
    s.call(button,'set_clickable',go,[model]);
    assert.equal(old.target,null);assert.equal(model.target,go);
    const action=fn(()=>received.push('Action'));
    s.call(button,'add_clicked',go,[action]);
    hit(go,true);hit(go,false);
    assert.deepEqual(received,['Action',['Go',24]]);
    s.call(button,'remove_clicked',go,[action]);
    on(go,'Click',e=>s.call('UIElements.EventBase','PreventDefault',e,[]),false,true);
    hit(go,true);hit(go,false);
    assert.equal(received.length,2);
    hit(go,true);hit(go,false);
    assert.equal(received.length,3);
    s.call(button,'set_clickable',go,[null]);
    hit(go,true);hit(go,false);assert.equal(received.length,3);
});
