import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';
const M=polyMath();
const el='UIElements.VisualElement',focusable='UIElements.Focusable',capture='UIElements.PointerCaptureHelper';

function setup(panelPointers=false){
    const table=[];
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,panelPointers,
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

test('Toolkit down includes the current click, releases keep the count and moves carry no clicks',()=>{
    const {go,hit,on,tick}=setup();
    const clicks=[],moves=[];
    for(const name of ['PointerDown','PointerUp','Click'])on(go,name,e=>clicks.push([name,e.clickCount]));
    on(go,'PointerMove',e=>moves.push(e.clickCount));
    hit(go);hit(go,true);hit(go,false);hit(go,false,3);
    hit(go,true,3);hit(go,false,3);
    tick(21);hit(go,true,3);hit(go,false,3);
    assert.deepEqual(clicks,[1,2,1].flatMap(n=>['PointerDown','PointerUp','Click'].map(name=>[name,n])));
    assert(moves.length>0&&moves.every(n=>n===0));
});

test('managed PointerManipulator attaches callbacks to the current target and releases only the hand that started a drag',()=>{
    const {s,go,stop,hit,fn}=setup(),p='UIElements.PointerManipulator',m='UIElements.MouseManipulator';
    const f='UIElements.ManipulatorActivationFilter',ext='UIElements.VisualElementExtensions';
    const receive=[],owners=[];
    const tracker={$type:'DragProbe'};
    s.call(p,'.ctor',tracker,[]);
    const filter=s.zero(f);
    s.call(f,'set_button',filter,[0]);s.call(f,'set_clickCount',filter,[1]);
    const activators=s.call(m,'get_activators',tracker,[]);
    activators.push(filter);
    const handler=fn(evt=>{
        if(s.call(p,'CanStartManipulation',tracker,[evt])){
            receive.push(evt.pointerId);
            s.call(capture,'CapturePointer',tracker.target,[evt.pointerId]);
        }
    });
    const pair=register=>fn(obj=>{
        const node=s.call('UIElements.Manipulator','get_target',obj,[]);
        owners.push((register?'+':'-')+node.name);
        s.call('UIElements.CallbackEventHandler',register?'RegisterCallback':'UnregisterCallback',
            node,[handler,0],'UIElements.PointerDownEvent','UIElements.EventCallback`1');
    }).id;
    s.doc.types={$manipulators:{DragProbe:{attach:pair(true),detach:pair(false)}}};
    s.call(ext,'AddManipulator',null,[go,tracker]);
    assert.equal(tracker.target===go,true);
    hit(go);hit(go,true);
    assert.deepEqual(receive,[24]);
    assert.equal(s.call(p,'CanStopManipulation',tracker,[{pointerId:23}]),0);
    assert.equal(s.call(p,'CanStopManipulation',tracker,[{pointerId:24}]),1);
    hit(go);
    s.call(ext,'AddManipulator',null,[stop,tracker]);
    hit(go);hit(go,true);hit(go);
    assert.deepEqual(receive,[24]);
    hit(stop,false,0,0,1);hit(stop,true,0,0,1);
    assert.deepEqual(receive,[24,23]);
    hit(stop,false,0,0,1);
    s.call(ext,'RemoveManipulator',null,[go,tracker]);
    assert.equal(tracker.target===stop,true);
    s.call(ext,'RemoveManipulator',null,[stop,tracker]);
    assert.equal(tracker.target,null);
    assert.deepEqual(owners,['+'+go.name,'-'+go.name,'+'+stop.name,'-'+stop.name]);
    hit(stop);hit(stop,true);hit(stop);
    assert.deepEqual(receive,[24,23]);
});

test('activation filters check minimum clicks, all modifier combinations, and the original mouse button',()=>{
    const {s}=setup(),f='UIElements.ManipulatorActivationFilter',m='UIElements.MouseManipulator';
    const filter=s.zero(f),call=(name,...args)=>s.call(f,name,filter,args);
    call('set_button',1);call('set_clickCount',2);
    for(let mask=0;mask<16;mask++){
        call('set_modifiers',mask);
        for(let flags=0;flags<16;flags++){
            const e={button:1,clickCount:3,shiftKey:flags&1,ctrlKey:flags&2,altKey:flags&4,commandKey:flags&8};
            assert.equal(call('Matches',e),+(flags===mask));
            assert.equal(call('Matches',{...e,button:0}),0);
            assert.equal(call('Matches',{...e,clickCount:1}),0);
        }
    }
    const obj={$type:'MouseProbe'};
    s.call(m,'.ctor',obj,[]);
    s.call(m,'get_activators',obj,[]).push(filter);
    assert.equal(s.call(m,'CanStartManipulation',obj,[{button:1,clickCount:2,modifiers:15}]),1);
    assert.equal(s.call(m,'CanStopManipulation',obj,[{button:1}]),1);
    assert.equal(s.call(m,'CanStopManipulation',obj,[{button:0}]),0);
    assert.equal(s.call(m,'CanStopManipulation',obj,[null]),0);
    assert.equal(call('Matches',null),0);
    assert.equal(call('Equals',{...filter}),1);
    assert.equal(call('op_Inequality',filter,{...filter,modifiers:2}),1);
});

const route='UIElements.CallbackEventHandler',pbase='UIElements.PointerEventBase`1',mbase='UIElements.MouseEventBase`1';
function simulated(){
    const scene=setup(true),{s,root}=scene;
    const pointer=(name,...args)=>s.call(pbase,'GetPooled',null,args,'UIElements.Pointer'+name+'Event');
    const mouse=(name,...args)=>s.call(mbase,'GetPooled',null,args,'UIElements.Mouse'+name+'Event');
    const send=(evt,source=root)=>s.call(route,'SendEvent',source,[evt]);
    const pen=(contactType,penStatus,extra={})=>({$type:'PenData',contactType,penStatus,position:M.v2(120,48),...extra});
    const touch=(fingerId,phase,extra={})=>({$type:'Touch',fingerId,phase,position:M.v2(128,61),...extra});
    const event=(type,button=0,extra={})=>({$type:'Event',type,rawType:type,button,mousePosition:M.v2(135,61),...extra});
    return {...scene,pointer,mouse,send,pen,touch,event};
}
test('Touch factories isolate pointer state and copy coordinates, radii and pressure into a new event',()=>{
    const {pointer,touch,s}=simulated();
    const first=pointer('Down',touch(0,0,{deltaPosition:M.v2(2,5),tapCount:2,pressure:.7,maximumPossiblePressure:2,
        radius:10,radiusVariance:.75,altitudeAngle:.4,azimuthAngle:.9,deltaTime:.03}),3);
    const second=pointer('Down',touch(1,0),0);
    assert.deepEqual([first.pointerId,first.pointerType,first.button,first.pressedButtons,!!first.isPrimary],[1,'touch',0,1,true]);
    assert.deepEqual([second.pointerId,second.button,second.pressedButtons,!!second.isPrimary,second.pressure],[2,0,1,false,1]);
    assert.deepEqual([first.pressure,first.deltaTime,first.clickCount,first.altitudeAngle,first.azimuthAngle],[.35,.03,2,.4,.9]);
    assert.deepEqual(s.call(pbase,'get_radius',first,[]),M.v2(10,10));
    assert.deepEqual(s.call('UIElements.IPointerEvent','get_radiusVariance',first,[]),M.v2(.75,.75));
    const clone=pointer('Move',first);
    assert.equal(clone.modifiers,3);
    assert.deepEqual(clone.deltaPosition,M.v(2,5));
    assert.equal(clone.localPosition.x,128);
    first.position.x=7;first.radius.x=9;
    assert.equal(clone.position.x,128);assert.equal(clone.radius.x,10);
    const move=pointer('Move',touch(1,1),0),up=pointer('Up',touch(0,3),0);
    assert.deepEqual([move.button,move.pressedButtons,up.pressedButtons],[-1,1,0]);
    assert.equal(pointer('Move',touch(1,2),0).pressedButtons,1);
    assert.equal(pointer('Cancel',touch(1,4),0).pressedButtons,0);
});
test('Posted pointer drag uses panel picking, tracks capture outside the button and suppresses secondary mouse events',()=>{
    const {root,stop,go,on,pointer,touch,send,s}=simulated(),trace=[];
    const captured=id=>s.call(capture,'HasPointerCapture',null,[go,id]);
    on(go,'PointerDown',e=>{
        trace.push(['down',e.pointerId,e.localPosition.x,e.localPosition.y]);
        s.call(capture,'CapturePointer',null,[go,e.pointerId]);
    });
    on(go,'PointerMove',e=>trace.push(['move',e.pointerId,e.localPosition.x]));
    on(go,'PointerUp',e=>trace.push(['up',e.pointerId,!!captured(e.pointerId)]));
    on(go,'PointerCaptureOut',e=>trace.push(['out',e.pointerId]));
    on(stop,'PointerDown',e=>trace.push(['other',e.pointerId]));
    on(root,'MouseDown',e=>trace.push(['mouse',e.mousePosition.x]));
    const down=pointer('Down',touch(0,0),0);
    send(down);
    assert.equal(down.target,go);assert.equal(down.currentTarget,null);
    assert(captured(1));
    const other={position:M.v2(254,62)};
    send(pointer('Down',touch(1,0,other),0));
    send(pointer('Move',touch(0,1,other),0));
    send(pointer('Up',touch(0,3,other),0));
    assert(!captured(1));
    assert.deepEqual(trace,[['down',1,38,26],['mouse',128],['other',2],['move',1,164],['up',1,true],['out',1]]);
});
test('IMGUI, explicit and copied mouse events use local panel coordinates, independent modifiers and wheel deltas',()=>{
    const {pointer,event,mouse,send,s,on,go,inner}=simulated();
    const evt=event(0,1,{clickCount:2,delta:M.v2(5,2),modifiers:5});
    const down=pointer('Down',evt);
    assert.deepEqual([down.pointerType,down.button,down.pressedButtons,down.pressure],['mouse',1,2,.5]);
    assert.equal(pointer('Down',event(0)).pressedButtons,3);
    assert.equal(pointer('Up',event(1,1)).pressedButtons,1);
    assert.equal(pointer('Move',event(2)).button,-1);
    assert.equal(pointer('Up',event(1)).pressure,0);
    const explicit=mouse('Move',M.v2(130,64),1,2,M.v2(-3,2),4);
    const clone=mouse('Move',explicit);
    const seen=[];
    for(const e of [go,inner])on(e,'MouseMove',x=>seen.push([x.localMousePosition.x,x.localMousePosition.y,x.clickCount,x.button,x.modifiers]));
    explicit.mousePosition.y=25;
    send(clone);
    assert.deepEqual(seen,[[40,29,2,1,4],[60,39,2,1,4]]);
    const wheel=s.call('UIElements.WheelEvent','GetPooled',null,[event(6,0,{delta:M.v2(3,-4)})]);
    assert.deepEqual(s.call('UIElements.WheelEvent','get_delta',wheel,[]),M.v(3,-4));
    send(wheel);
    assert.equal(wheel.target,go);
});
test('Pen input carries pressure, twist, barrel and eraser flags without changing touch or mouse state',()=>{
    const {pointer,pen,touch,mouse,s}=simulated();
    const down=pointer('Down',pen(1,2,{pressure:.8,tilt:M.v2(.25,.75),twist:.3}),0);
    assert.deepEqual([down.pointerId,down.pointerType,down.button,down.pressedButtons,down.pressure,down.twist],[21,'pen',0,3,.8,.3]);
    assert.deepEqual(s.call(pbase,'get_tilt',down,[]),M.v2(.25,.75));
    assert.equal(mouse('Down',M.v2(5,6),0,1,M.v2(),0).pressedButtons,0);
    assert.equal(pointer('Move',touch(0,1),0).pressedButtons,0);
    assert.equal(pointer('Move',pen(0,8),0).pressedButtons,33);
    assert.equal(pointer('Up',pen(2,0),0).pressedButtons,0);
});
test('Button click fires once after a synthetic tap and cancellation clears the pending activation',()=>{
    const {pointer,touch,s,go,on,send,fn}=simulated();
    let count=0,clicked=0;
    s.call('UIElements.Button','add_clicked',go,[fn(()=>count++)]);
    on(go,'Click',()=>clicked++);
    for(const phase of [3,4]){
        send(pointer('Down',touch(0,0),0));
        send(pointer(phase===3?'Up':'Cancel',touch(0,phase),0));
    }
    assert.equal(count,1);assert.equal(clicked,1);
});

test('Tracked hands switch between siblings with one bubbling over/out pair and no common-parent leave',()=>{
    const {s,go,stop,inner,root,hit,on}=setup();
    const events=[];
    for(const e of [go,stop,inner]){
        for(const name of ['PointerEnter','PointerLeave','PointerOver','PointerOut'])
            on(e,name,evt=>events.push([name,e.name,evt.target.name,evt.pointerId]));
    }
    hit(go,false,0,0,1);
    assert.deepEqual(events.map(x=>x.slice(0,2)),[
        ['PointerOver','Go'],['PointerOver','Inner'],['PointerEnter','Inner'],['PointerEnter','Go']]);
    events.length=0;
    hit(stop,false,0,0,1);
    assert.deepEqual(events,[
        ['PointerOut','Go','Go',23],['PointerOut','Inner','Go',23],
        ['PointerOver','Stop','Stop',23],['PointerOver','Inner','Stop',23],
        ['PointerLeave','Go','Go',23],['PointerEnter','Stop','Stop',23]]);
    events.length=0;
    hit(stop,false,0,0,1);
    assert.deepEqual(events,[]);
    hit(go,false,0,0,2);
    assert(events.length>=4&&events.every(x=>x[3]===24));
    assert(!events.some(x=>x[0]==='PointerLeave'));
});
test('Wheel normalizes module scroll units and delivery is cancellable before the parent scroll view moves',()=>{
    const {s,go,inner,on}=setup();
    const path=[];
    on(go,'Wheel',evt=>{
        path.push([evt.delta.x,evt.delta.y]);
        s.call('UIElements.EventBase','StopPropagation',evt,[]);
    });
    on(inner,'Wheel',()=>path.push('parent'));
    const data={$panelId:0,$last:M.v(121,56),scrollDelta:M.v2(3,-6)};
    assert(s.toolkit.input.wheel(go,data,6));
    assert.equal(s.toolkit.input.wheel(go,data,0),false);
    assert.deepEqual(path,[[1.5,3]]);
});
test('Touch hover drains at contact end and a new touch can enter the same target',()=>{
    const {go,on,pointer,send,touch}=simulated(),events=[];
    for(const name of ['PointerOver','PointerEnter','PointerOut','PointerLeave']){
        on(go,name,e=>events.push([name,e.$type,e.pointerId,e.currentTarget===go]));
    }
    for(let k=0;k<2;k++){
        send(pointer('Down',touch(0,0),0));send(pointer('Up',touch(0,3),0));
    }
    const once=['PointerOver','PointerEnter','PointerOut','PointerLeave'].map(x=>[x,'UIElements.'+x+'Event',1,true]);
    assert.deepEqual(events,[...once,...once]);
});

function lobby(){
    const table=[];
    const controls=[['Play','Button',10,10,0],['Co-op','Toggle',150,10,1],['Back','Button',290,10,2],
        ['Speed','SliderInt',10,90,0],['Alpha','Slider',150,90,0],['Skip','Button',290,90,-1]];
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,panelNavigation:true,panelRanges:true,
        toolkit:{graphic:{mesh:'unit'}},aspect:1.6,ortho:1,
        nodes:[{id:1,name:'HUD',document:{enabled:true,layout:{width:480,height:300,
            root:{rect:[0,0,480,300],children:controls.map(([name,kind,x,y,tabIndex])=>({
                type:'UIElements.'+kind,rect:[x,y,120,50],tabIndex,name,low:0,
                high:kind==='Slider'?1:100,value:kind==='Slider' ? .5 :kind==='SliderInt'?10:0
            }))}}}}]},table);
    const tick=()=>s.tick(1/60);
    tick();
    const panel=s.map[1].document.panel,root=panel.root;
    const [play,toggle,back,speed,alpha,skip]=root.children;
    const input=s.toolkit.input;
    const focus=e=>s.call(el,'Focus',e,[]);
    const focused=()=>input.controller(panel).focusedElement;
    const handle=f=>({id:table.push((r,args)=>f(...args))-1,args:1});
    const on=(e,name,f)=>s.call('UIElements.CallbackEventHandler','RegisterCallback',e,[handle(f),0],
        'UIElements.'+name+'Event','UIElements.EventCallback`1');
    const action=(name,...args)=>{
        const evt=s.call('UIElements.Navigation'+name+'Event','GetPooled',null,args);
        s.call('UIElements.CallbackEventHandler','SendEvent',root,[evt]);return evt;
    };
    return {s,panel,root,play,toggle,back,speed,alpha,skip,focus,focused,tick,on,handle,input,action,
        move:(dir,m=0)=>action('Move',dir,m),submit:()=>action('Submit')};
}
test('Sequential focus honors explicit tab order, skips disabled and negative entries and wraps',()=>{
    const {s,play,toggle,back,speed,alpha,skip,move,focus,focused}=lobby();
    focus(toggle);
    for(const next of [back,play,speed,alpha,toggle]){
        move(5);assert.equal(focused()?.name,next.name);
    }
    s.call(el,'SetEnabled',back,[0]);
    move(5);assert.equal(focused()?.name,'Play');
    move(6);assert.equal(focused()?.name,'Co-op');
    assert(s.call(focusable,'get_canGrabFocus',skip,[]));
    focus(skip);assert(focused()===skip);
    move(5);assert(focused()===toggle);
});
test('Spatial navigation stays in the current lane, wraps, respects dead zones and can be declined',()=>{
    const {s,play,toggle,back,speed,alpha,focus,focused,move,input,panel,on}=lobby();
    focus(play);
    for(const [dir,next] of [[M.v2(.2,0),play],[3,toggle],[3,back],[3,play],[4,speed],[3,alpha],[2,toggle]]){
        if(focused()===speed)input.navigation.moduleEvent(null,{event:'OnSubmit'});
        move(dir);assert.equal(focused()?.name,next.name);
    }
    on(toggle,'NavigationMove',event=>s.call('UIElements.FocusController','IgnoreEvent',input.controller(panel),[event]));
    move(3);assert(focused()===toggle);
});
test('Submit toggles values and edits a focused slider until a direction crosses its limit',()=>{
    const {play,toggle,back,speed,alpha,focus,focused,move,submit}=lobby();
    focus(toggle);submit();assert.equal(+toggle.value,1);submit();assert.equal(+toggle.value,0);
    focus(speed);move(3);assert.equal(speed.value,11);
    move(1,1);assert.equal(speed.value,10);
    move(1,1);assert.equal(speed.value,0);assert(focused()===speed);
    move(1);assert(focused()===alpha);
    move(3);assert(Math.abs(alpha.value-.51)<1e-6);
    submit();move(1);assert(focused()===speed);
    move(2);assert(focused()===play);
});
test('Input module routes actions to the focused panel only and avoids a second uGUI activation',()=>{
    const {s,play,toggle,back,input,focus,focused,handle}=lobby();
    let n=0;
    s.call('UIElements.Button','add_clicked',play,[handle(()=>n++)]);
    focus(play);
    const action={event:'OnSubmit',used:0};
    assert(input.navigation.moduleEvent(null,action));assert.equal(n,1);assert.equal(action.used,1);
    assert(!input.navigation.moduleEvent({name:'Canvas'},action));assert.equal(n,1);
    assert(input.navigation.moduleEvent(play.node,{event:'OnMove',moveVector:M.v2(1,0)}));
    assert(focused()===toggle);
    input.navigation.moduleEvent(play.node,{event:'OnSubmit'});
    assert.equal(+toggle.value,1);assert.equal(n,1);
});

test('A picked leaf without its own manipulator retains its identity when bubbling to a late parent listener',()=>{
    const {s,root,inner,hit,on,tick}=setup(),seen=[];
    assert.equal(inner.node.control,undefined);
    on(root,'PointerDown',e=>seen.push([e.target.name,e.currentTarget===root]));
    tick();hit(inner,true);hit(inner,false);
    assert.deepEqual(seen,[['Inner',true]]);
    assert(!inner.node.control);
    s.call(el,'set_pickingMode',inner,[1]);
    tick();hit(inner,true);hit(inner,false);
    assert(!seen.slice(1).some(([name])=>name==='Inner'));
});

test('Pending touch capture answers queries before a transfer is delivered on the next pointer event',()=>{
    const {s,panel,go,stop,on,hit,tick}=setup(),log=[];
    const claim=(node,id)=>s.call(capture,'CapturePointer',null,[node,id]);
    on(go,'PointerDown',e=>claim(go,e.pointerId));
    for(const node of [go,stop])for(const name of ['PointerCapture','PointerCaptureOut'])
        on(node,name,e=>log.push([node.name,name,e.relatedTarget?.name]));
    hit(go,true);
    assert.deepEqual(log,[['Go','PointerCapture',undefined]]);
    claim(stop,24);claim(go,24);claim(stop,24);
    assert.equal(s.call(capture,'GetCapturingElement',null,[panel,24]),stop);
    tick(2);assert.equal(log.length,1);
    hit(stop,true);
    assert.deepEqual(log.slice(1),[['Go','PointerCaptureOut','Stop'],['Stop','PointerCapture','Go']]);
    hit(stop,false);
    assert.deepEqual(log[3],['Stop','PointerCaptureOut',undefined]);
});

test('Style scalars separate an inline keyword from its backing value, including zero and unset',()=>{
    const {s,go}=setup();
    const keyword='UIElements.StyleKeyword';
    for(const [kind,value,zero] of [['StyleEnum`1',1,0],['StyleFloat',.25,0],['StyleInt',3,0],
        ['StyleColor',M.color(.1,.2,.3,.4),M.color(0,0,0,0)]]){
        const type='UIElements.'+kind;
        const wrap=(v,p)=>s.call(type,'op_Implicit',null,[v],null,p);
        const eq=(x,y)=>s.call(type,'op_Equality',null,[x,y]);
        const none=wrap(1,keyword);
        const holder=[wrap(value)],ref=s.ref(holder,0);
        const get=()=>s.call(type,'get_value',ref,[]);
        assert.equal(eq(holder[0],none),0);
        assert.equal(eq(holder[0],wrap(typeof value==='object'?{...value}:value)),1);
        s.call(type,'set_keyword',ref,[1]);
        assert.deepEqual(get(),zero);
        assert.equal(eq(holder[0],none),0);
        s.call(type,'set_value',ref,[zero]);
        assert.equal(s.call(type,'get_keyword',ref,[]),0);
        s.call(type,'set_keyword',ref,[1]);
        assert.equal(eq(holder[0],none),1);
    }
    const style=s.call(el,'get_style',go,[]);
    const shown=s.call('UIElements.IStyle','get_visibility',style,[]);
    const type='UIElements.StyleEnum`1';
    const none=s.call(type,'op_Implicit',null,[1],null,keyword);
    assert.equal(s.call(type,'op_Inequality',null,[shown,none]),0);
});

test('nested SendEvent retains pooled pointers and drains after the current propagation path',()=>{
    const {s,go,on,pointer,send,touch}=simulated(),order=[];
    let cancel;
    on(go,'PointerMove',e=>{
        order.push('first');
        cancel=pointer('Cancel',e);cancel.target=go;
        send(cancel);
        s.call('UIElements.EventBase','Dispose',cancel,[]);
    },true);
    on(go,'PointerMove',e=>{
        order.push('last');
        s.call('UIElements.EventBase','StopPropagation',e,[]);
    },true);
    on(go,'PointerMove',()=>order.push('same target bubble'));
    on(go,'PointerCancel',e=>{
        assert.equal(e,cancel);
        assert(!e.released);
        order.push('cancel');
    },true);
    send(pointer('Move',touch(0,1),0));
    assert.deepEqual(order,['first','last','cancel']);
    assert(cancel.released);
});
test('screen contacts preserve pixel coordinates and release at the current uncaptured pick',()=>{
    const {s,go,stop,on,inner}=setup(),seen=[];
    const d={$panelId:1,$viewport:M.v2(118/480,1-53/300),$world:M.v(10,10,10),button:0};
    on(go,'PointerDown',e=>seen.push(['down',e.position.x,e.position.y]));
    on(go,'PointerUp',()=>seen.push(['old']));
    on(stop,'PointerUp',e=>seen.push(['up',e.position.x,e.position.y]));
    s.toolkit.input.pointer(go,'OnPointerDown',d);
    d.$viewport=M.v2(251/480,1-42/300);
    d.pointerEnter={$node:stop.node};
    s.toolkit.input.pointer(go,'OnPointerUp',d);
    assert.deepEqual(seen,[['down',118,53],['up',251,42]]);
    s.call(capture,'CapturePointer',null,[inner,1]);
    on(inner,'PointerUp',e=>seen.push(['captured',e.target===inner]));
    s.toolkit.input.pointer(go,'OnPointerUp',d);
    assert.deepEqual(seen.at(-1),['captured',true]);
});
