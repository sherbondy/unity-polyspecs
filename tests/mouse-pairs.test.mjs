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

test('A primary hand delivers compatible mouse input on the frozen pointer path in propagation order',()=>{
    const {s,root,inner,go,on,hit}=setup();
    const seen=[];
    for(const node of [root,inner,go]){
        const key=node===root?'R':node===go?'G':'I';
        for(const capture of [true,false])for(const kind of ['PointerDown','MouseDown']){
            on(node,kind,e=>{
                assert.equal(e.currentTarget,node);
                assert.equal(e.target,go);
                assert.equal(e.pressedButtons,1);
                if(kind==='MouseDown'){
                    const xy=s.call('UIElements.IMouseEvent','get_mousePosition',e,[]);
                    assert(Math.abs(xy.x-133)<.001&&Math.abs(xy.y-64)<.001);
                    if(node===go)assert(Math.abs(e.localMousePosition.y-29)<.001);
                }
                seen.push([key,capture,kind]);
            },capture);
        }
    }
    hit(go,true,3,-1);
    assert.deepEqual(seen,['R','I','G','G','I','R'].flatMap((key,i)=>
        ['PointerDown','MouseDown'].map(kind=>[key,i<3,kind])));
});

test('A simultaneous second hand has its own pointer events without taking over a mouse drag',()=>{
    const {s,go,stop,hit,on,tick}=setup();
    const mice=[],pointers=[];
    for(const n of [go,stop])for(const name of ['Down','Up','Move']){
        on(n,'Mouse'+name,e=>{
            assert.equal(e.button,0);
            mice.push([n.name,name,e.pressedButtons]);
        });
        on(n,'Pointer'+name,e=>pointers.push([n.name,name,e.pointerId,+e.isPrimary]));
    }
    hit(go,true,0,0,2);
    hit(stop,true,0,0,1);
    hit(go,true,4,1,2);
    hit(stop,true,-1,1,1);
    hit(go,false,4,1,2);
    hit(stop,false,-1,1,1);
    s.spatial.update({slot:2,cancel:true});tick();
    hit(stop,true,-1,1,1);hit(stop,false,-1,1,1);
    assert.deepEqual(mice,[['Go','Down',1],['Go','Move',1],['Go','Up',0],
        ['Stop','Down',1],['Stop','Up',0]]);
    assert.deepEqual(pointers.filter(x=>x[0]==='Stop'&&x[1]!=='Move'),[
        ['Stop','Down',23,0],['Stop','Up',23,0],['Stop','Down',23,1],['Stop','Up',23,1]]);
});

test('Removing a control inside MouseUp cannot deliver a second release or cancellation',()=>{
    const {s,go,on,hit,tick}=setup();
    const log=[];
    on(go,'PointerCancel',()=>log.push('cancel'));
    on(go,'MouseUp',()=>{
        log.push('up');
        s.call(el,'RemoveFromHierarchy',go,[]);
    });
    hit(go,true);hit(go,false);tick(3);
    assert.deepEqual(log,['up']);
    assert.equal(go.parent,null);
});

test('Losing a tracked drag releases once and a second hand can start a new gesture',()=>{
    const {s,go,stop,on,hit,tick}=setup();
    const observed=[];
    on(go,'PointerDown',e=>s.call(capture,'CapturePointer',null,[go,e.pointerId]));
    for(const node of [go,stop])for(const event of ['PointerCancel','PointerUp','PointerCaptureOut','Click','MouseUp','MouseDown'])
        on(node,event,()=>observed.push(node.name+' '+event));
    hit(go,true);hit(stop,true);
    s.spatial.update({slot:2,cancel:true});tick(2);
    s.spatial.update({slot:2,cancel:true});tick();
    hit(stop,true,0,0,1);hit(stop,false,0,0,1);
    assert.deepEqual(observed,['Go MouseDown','Go PointerCancel','Go MouseUp','Go PointerCaptureOut',
        'Stop MouseDown','Stop PointerUp','Stop MouseUp','Stop Click']);
});

test('Stopping one event stops the pair before the next element and immediate stop skips its partner',()=>{
    for(const immediate of [false,true]){
        const {s,root,go,on,hit}=setup(),seen=[];
        on(root,'PointerDown',e=>{
            seen.push('pointer');s.call('UIElements.EventBase',immediate?'StopImmediatePropagation':'StopPropagation',e,[]);
        },true);
        on(root,'MouseDown',()=>seen.push('mouse'),true);
        on(go,'PointerDown',()=>seen.push('target'));
        on(go,'MouseDown',()=>seen.push('target'));
        hit(go,true);
        assert.deepEqual(seen,immediate?['pointer']:['pointer','mouse']);
    }
});

test('Mouse capture shares pointer zero and reports both sides of a transfer',()=>{
    const {s,go,stop,on,panel}=setup(),log=[];
    const mouse=(name,...args)=>s.call('UIElements.MouseCaptureController',name,null,args);
    for(const node of [go,stop])for(const name of ['MouseCapture','MouseCaptureOut'])
        on(node,name,e=>log.push([name,node.name,e.relatedTarget?.name]));
    mouse('CaptureMouse',go);
    assert.equal(mouse('IsMouseCaptured'),1);assert.equal(mouse('HasMouseCapture',go),1);
    assert.equal(s.call(capture,'GetCapturingElement',null,[panel,0]),go);
    mouse('CaptureMouse',stop);
    mouse('ReleaseMouse',go);
    assert.equal(mouse('HasMouseCapture',stop),1);
    mouse('ReleaseMouse');
    assert.equal(mouse('IsMouseCaptured'),0);
    assert.deepEqual(log,[['MouseCapture','Go',undefined],['MouseCaptureOut','Go','Stop'],
        ['MouseCapture','Stop','Go'],['MouseCaptureOut','Stop',undefined]]);
});

test('moving a subtree starts a fresh panel layout without losing the last measured rectangle',()=>{
    const {s,root,inner,go,tick,on}=setup();
    const seen=[];
    const read=(evt,k)=>s.call('UIElements.GeometryChangedEvent',k,evt,[]);
    on(go,'GeometryChanged',evt=>{
        seen.push([read(evt,'get_oldRect').width,read(evt,'get_newRect').width]);
    });
    const remove=()=>s.call(el,'RemoveFromHierarchy',inner,[]);
    const attach=()=>s.call(el,'Add',root,[inner]);
    remove();
    assert.equal(s.call(el,'get_layout',go,[]).width,80);
    tick(2);
    assert.deepEqual(seen,[]);
    attach();tick(3);
    assert.deepEqual(seen,[[0,80]]);
    remove();attach();tick();
    assert.deepEqual(seen,[[0,80],[0,80]]);
});
