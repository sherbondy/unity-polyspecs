import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const sys='InputSystem.InputSystem',screen='InputSystem.Touchscreen',low='InputSystem.LowLevel.';
const touch=low+'TouchState',trace=low+'InputEventTrace',et='InputSystem.EnhancedTouch.';
function lab(paths=[],extra={}){
    const row=(parent,name,layout,type,at,bits,format,button=false)=>
        [parent,name,layout,name,null,[],[],type,4,button?8:0,'Default','System.Single',[at,0,bits,format]];
    const tree=[row(-1,'Touchscreen','Touchscreen',screen,0,4928,'TSCR')];
    for(let i=0;i<=10;i++){
        const at=i*56,ix=tree.length;
        tree.push(row(0,i===0?'primaryTouch':'touch'+(i-1),'Touch','InputSystem.Controls.TouchControl',at,448,'TOUC'));
        tree.push(row(ix,'touchId','Integer','InputSystem.Controls.IntegerControl',at,32,'INT '));
        tree.push(row(ix,'position','Vector2','InputSystem.Controls.Vector2Control',at+4,64,'VEC2'));
        tree.push(row(ix,'delta','Delta','InputSystem.Controls.DeltaControl',at+12,64,'VEC2'));
        tree.push(row(ix,'startTime','Double','InputSystem.Controls.DoubleControl',at+40,64,'DBL '));
        tree.push(row(ix,'phase','TouchPhase','InputSystem.Controls.TouchPhaseControl',at+32,8,'BYTE'));
        tree.push(row(ix,'tap','Button','InputSystem.Controls.ButtonControl',at+35,1,'BIT ',true));
        tree.push(row(ix,'press','TouchPress','InputSystem.Controls.TouchPressControl',at+32,8,'BYTE',true));
    }
    const input=paths.map(path=>({type:'action',kind:1,bindings:[{path}]}));
    const s=polyScene({v:1,nodes:[{id:1,enableActions:input.map((_,i)=>i)}],aspect:2,touches:true,input,inputPaths:{Touchscreen:tree,$items:{}},
        inputLayouts:[['Touchscreen','Pointer'],['Pointer',''],['TouchPress','Button'],['Button','Axis']],
        inputEvents:{platform:11},int64:true,bindingDetails:true,types:{},buffers:true,...extra},[],{});
    const call=(kind,m,x,...args)=>s.actions.call(kind,m,x,args);
    const system=(m,...args)=>call(sys,m,null,...args);
    const add=()=>s.actions.call(sys,'AddDevice',null,[null],screen);
    const event=(d,id,phase,x,y,time=0,more={})=>{
        const packet={...s.actions.events.zero(touch),touchId:id,phaseId:phase,position:{x,y},...more};
        s.actions.call(sys,'QueueStateEvent',null,[d,packet,time],touch);
        return packet;
    };
    const read=(d,i=-1)=>{
        const c=i<0?call(screen,'get_primaryTouch',d):call(screen,'get_touches',d)[i];
        return call('InputSystem.InputControl','ReadUnprocessedValue',c);
    };
    const step=()=>system('Update');
    return {s,system,add,event,read,step,call};
}

test('one screen tap performs once even when several state changes share the same input update',()=>{
    const {s,call,step}=lab(['<Touchscreen>/primaryTouch/tap','<Touchscreen>/touch0/tap','<Touchscreen>/primaryTouch/press']);
    const counts=[0,0,0],ends=[0,0,0];
    for(let i=0;i<3;i++){
        const action=s.actions.at(i);
        call(action.$type,'add_performed',action,{$nativeDelegate:()=>counts[i]++});
        call(action.$type,'add_canceled',action,{$nativeDelegate:()=>ends[i]++});
    }
    s.tick(.02);
    const sample=(id,on)=>s.contacts.sample(id,.25,.25,on,+on);
    sample(2,true);s.tick(.02);
    assert.deepEqual(counts,[0,0,1]);
    sample(2,false);sample(1,true);sample(1,false);s.tick(.02);
    assert.deepEqual(counts,[2,2,2]);
    assert.deepEqual(ends,[2,2,2]);
    for(let i=0;i<3;i++){
        const action=s.actions.at(i);
        assert.equal(call(action.$type,'WasPressedThisFrame',action),1);
        assert.equal(call(action.$type,'WasReleasedThisFrame',action),1);
        assert.equal(action.pressed,false);
    }
    step();
    assert.deepEqual(counts,[2,2,2]);
    sample(2,true);s.tick(.02);
    s.contacts.end(2);s.tick(.02);
    assert.deepEqual(counts,[2,2,3]);
    assert.deepEqual(ends,[2,2,3]);
});

test('an instantaneous compatibility click survives a queue drain once per bound action',()=>{
    const {s,call,step,event,add}=lab(['<Mouse>/leftButton','<Mouse>/leftButton']);
    const counts=[0,0],d=add();
    for(let i=0;i<2;i++){
        const action=s.actions.at(i);
        call(action.$type,'add_performed',action,{$nativeDelegate:()=>counts[i]++});
    }
    s.tick(.02);
    for(let n=1;n<3;n++){
        s.pointer(.25,.25,true);s.pointer(.25,.25,false);
        event(d,n,1,100,100);event(d,n,3,100,100);
        s.tick(.02);
        assert.deepEqual(counts,[n,n]);
        step();assert.deepEqual(counts,[n,n]);
        s.tick(.02);
    }
});

test('TOUC packets allocate per-screen slots and preserve pressure, radius, time and display index',()=>{
    const {add,event,read,step,call,system}=lab(),d=add(),other=add();
    event(d,13,1,11,23,1.5,{pressure:.625,radius:{x:2,y:3},displayIndex:2,flags:1});
    event(d,17,1,80,79,1.51);
    event(other,13,1,33,50,1.51);
    step();
    const first=read(d,0);
    assert.equal(first.position.x,11);assert.equal(first.position.y,23);
    assert.equal(first.startTime,1.5);assert.equal(first.startPosition.x,11);
    assert.equal(first.flags,9);assert.equal(first.pressure,.625);
    assert.equal(first.displayIndex,2);assert.equal(first.radius.y,3);
    assert.equal(read(d,1).touchId,17);assert.equal(read(d).touchId,13);
    assert.equal(read(other).position.x,33);
    event(d,13,2,17,29,1.56);
    event(d,13,2,27,34,1.58,{delta:{x:4,y:3}});
    step();
    assert.equal(read(d).delta.x,10);assert.equal(read(d,0).delta.y,9);
    assert.equal(read(other).delta.x,0);
    assert.equal(call(screen,'get_current',null),d);
    step();assert.equal(read(d).delta.x,0);
    event(d,13,3,80,79,1.8);step();
    assert.equal(read(d,0).phaseId,3);
    assert.equal(read(d).phaseId,2);assert.equal(read(d).flags&64,64);
    event(d,17,3,80,79,1.81);step();
    assert.equal(read(d).phaseId,3);
    assert.equal(read(other).phaseId,1);
    system('ResetDevice',other,true);assert.equal(read(other).phaseId,4);
});

test('A trace saves single-contact state, remaps to a new touchscreen and feeds Enhanced Touch',()=>{
    const {s,add,event,read,step,call,system}=lab(),d=add();
    const code=(m,...args)=>call(trace,m,tr,...args);
    const tr=call(trace,'.ctor',null,d,2048,false,0,-1);
    call(et+'EnhancedTouchSupport','Enable',null);
    code('Enable');
    event(d,61,1,201,91,.1);step();
    event(d,61,2,240,101,.12);step();
    event(d,61,3,250,123,.13);step();
    code('Disable');
    assert.equal(code('get_eventCount'),3);
    const events=[],hold={},ref=s.ref(hold,'value');
    while(code('GetNextEvent',ref))events.push(hold.value);
    assert.equal(events.length,3);
    for(const [i,ptr] of events.entries()){
        assert.equal(call(low+'InputEventPtr','get_sizeInBytes',ptr),80);
        const state=s.actions.call(low+'StateEvent','GetState',null,[ptr],touch);
        assert.equal(state.phaseId,i+1);
        assert.equal(state.touchId,61);
    }
    const replay=code('Replay');
    const invoke=(name,...args)=>call(trace+'+ReplayController',name,replay,...args);
    invoke('WithAllDevicesMappedToNewInstances');
    invoke('PlayOneEvent');step();
    const virtual=invoke('get_createdDevices')[0];
    assert.notEqual(d,virtual);assert.equal(virtual.layout,'Touchscreen');
    assert.equal(read(virtual).position.x,201);assert.equal(read(d).position.x,250);
    let touches=call(et+'Touch','get_activeTouches',null);
    assert.equal(touches.length,1);
    assert.equal(call(et+'Touch','get_screen',touches[0]),virtual);
    invoke('PlayOneEvent');step();assert.equal(read(virtual,0).phaseId,2);
    invoke('PlayOneEvent');step();assert.equal(read(virtual,0).phaseId,3);
    invoke('Dispose');code('Dispose');
    assert(!system('get_devices').includes(virtual));
    call(et+'EnhancedTouchSupport','Disable',null);
});

test('A panel contact records the same TOUC packet shape as queued input',()=>{
    const {s,system,call,read}=lab(),d=call(screen,'get_current',null);
    const tr=call(trace,'.ctor',null,d,4096,false,0,-1);
    call(trace,'Enable',tr);
    const x=s.screen.width/4,y=Math.round(s.screen.width/2)/2;
    s.contacts.sample(1,.25,.5,true,.75);s.tick(.02);
    const ix=read(d,0);
    assert.equal(ix.position.x,x);assert.equal(ix.position.y,y);
    assert.equal(ix.phaseId,1);assert.equal(ix.flags,8);
    s.contacts.sample(1,.5,.5,true,.75);s.tick(.02);
    assert.equal(read(d,0).delta.x,x);
    s.contacts.end(1);s.tick(.02);
    assert.equal(read(d).phaseId,4);
    assert.equal(read(d,0).phaseId,4);
    call(trace,'Disable',tr);
    const h={},ref=s.ref(h,'value'),seen=[];
    while(call(trace,'GetNextEvent',tr,ref)){
        const state=s.actions.call(low+'StateEvent','GetState',null,[h.value],touch);
        seen.push([state.touchId,state.phaseId,state.position.x,state.pressure]);
    }
    assert.deepEqual(seen,[[1,1,x,.75],[1,2,x*2,.75],[1,4,x*2,0]]);
    call(trace,'Dispose',tr);
});

test('Control writes use a device state block. Touchscreen ignores queued deltas and resets accumulated movement on update',()=>{
    const {s,system,call,event,read,add,step}=lab(),d=add(),control=call(screen,'get_touches',d)[1];
    const measure=call('InputSystem.Controls.TouchControl','get_position',control);
    const item={...s.actions.events.zero(touch),touchId:129,position:{x:120,y:77},phaseId:1,startTime:1.25,flags:1};
    s.actions.call(low+'InputState','Change',null,[control,item,0,null],touch);
    assert.equal(read(d,1).touchId,129);
    assert.equal(read(d,0).phaseId,0);
    s.actions.call(sys,'QueueDeltaStateEvent',null,[measure,{x:318,y:444},2],'Vector2');
    step();
    assert.equal(read(d,1).position.x,120);
    event(d,129,2,125,98,2.01);step();
    assert.equal(read(d,1).delta.x,5);
    assert.equal(read(d,1).delta.y,21);
    step();
    assert.equal(read(d,1).delta.x,0);assert.equal(read(d,1).position.x,125);
});

test('Ten contacts cannot steal an occupied slot. An ended slot is reused even while a different primary is held',()=>{
    const {add,event,read,step}=lab(),d=add();
    for(let i=0;i<11;i++)event(d,i+1,1,i*10,i*3,.25);
    step();
    assert.equal(read(d).touchId,1);
    for(let i=0;i<10;i++)assert.equal(read(d,i).touchId,i+1);
    event(d,4,3,31,10,.34);event(d,25,1,32,9,.35);step();
    assert.equal(read(d,3).touchId,25);
    assert.equal(read(d,3).startPosition.x,32);
    assert.equal(read(d).touchId,1);
    assert.equal(read(d,3).tapCount,1);
    assert.equal(read(d,3).flags,0);
});

function interactive(){
    const paths=['position','press'];
    const input=[{type:'asset',name:'Input',maps:[1]},{type:'map',name:'UI',actions:[2,3]},
        ...paths.map((path,i)=>({type:'action',map:1,name:['Point','Click'][i],kind:2,
            bindings:[{path:'<Touchscreen>/touch*/'+path}]})),
        {type:'reference',action:2},{type:'reference',action:3}];
    const kit=lab([],{ui:true,camera:1,moduleInput:true,defaultUIAsset:0,input,
        nodes:[{id:1,camera:true,p:[0,0,-1]},
            {id:2,events:{module:'InputSystem.UI.InputSystemUIInputModule'},
                moduleInput:{asset:0,bindings:{point:4,leftClick:5}}},
            {id:3,name:'Target',p:[0,0,0],rect:[-.2,-.2,.4,.4],ui:{ray:true,size:[.4,.4],
                control:{type:'UI.Toggle',enabled:true,value:0,interactable:true,events:{onValueChanged:[]}}}}]});
    const {s,event}=kit;
    const calls=[],hook=s.hook;
    s.hook=(n,name,args=[])=>{
        if(n.id===3&&name.startsWith('OnPointer')){
            const e=args[0];
            calls.push([name,e.device?.deviceId,e.touchId,e.pointerId]);
        }
        return hook(n,name,args);
    };
    return {...kit,calls,frame:()=>s.tick(1/30),
        press:(d,phase,id=7)=>event(d,id,phase,s.screen.width*.5,s.screen.width*.25,s.time.unscaledTime)};
}

test('Two added touchscreens can press the same button with identical touch IDs',()=>{
    const {calls,frame,press,add}=interactive();
    const a=add(),b=add();
    frame();
    press(a,1);press(b,1);frame();
    const received=kind=>calls.filter(v=>v[0]==='OnPointer'+kind);
    assert.deepEqual(received('Down'),[a,b].map(d=>['OnPointerDown',d.deviceId,7,(d.deviceId<<24)+7]));
    press(b,4);frame();
    assert.deepEqual(received('Up').map(v=>v[1]),[b.deviceId]);
    assert.equal(received('Click').length,0);
    press(a,3);frame();
    assert.deepEqual(received('Click').map(v=>v[1]),[a.deviceId]);
    frame();
    assert.equal(received('Exit').length,2);
});

test('A removed touchscreen cancels its own presses and frees slots for the replacement',()=>{
    const {calls,frame,press,add,system,s}=interactive();
    const a=add();
    frame();press(a,1);frame();
    system('RemoveDevice',a);frame();
    assert.equal(calls.filter(v=>v[0]==='OnPointerUp').length,1);
    assert.equal(calls.filter(v=>v[0]==='OnPointerClick').length,0);
    const previous=s.ui.slots.length,b=add();
    frame();press(b,1);frame();press(b,3);frame();
    assert.deepEqual(calls.filter(v=>v[0]==='OnPointerClick').map(v=>v[1]),[b.deviceId]);
    assert.equal(s.ui.slots.length,previous);
});

test('queued touch packets reach a document without a uGUI module and do not duplicate the compatibility screen',()=>{
    const root={name:'Root',rect:[0,0,400,200],children:[{
        type:'UIElements.Button',name:'target',rect:[50,20,300,160],background:[1,0,0,1]}]};
    const {s,add,event,system,read}=lab([],{
        scale:100,origin:[0,0,0],rotation:[0,0,0,1],camera:1,display:true,ortho:1,viewportWidth:400,
        ui:true,panelPointers:true,toolkit:{graphic:{mesh:'unit'}},touches:false,
        nodes:[{id:1,camera:{},p:[0,0,-1]},{id:2,document:{enabled:true,layout:{width:400,height:200,root}}}]});
    const tick=()=>s.tick(1/30);
    tick();
    const d=add(),el=s.map[2].document.root.children[0],seen=[];
    for(const name of ['PointerDown','PointerUp','PointerCancel','Click']){
        s.call('UIElements.CallbackEventHandler','RegisterCallback',el,[{$nativeDelegate:e=>seen.push([name,e.pointerId])},0],
            'UIElements.'+name+'Event');
    }
    const change=(id,phase,x=200)=>{event(d,id,phase,x,100);tick()};
    change(4,1);change(4,3);
    assert.deepEqual(seen,[['PointerDown',1],['PointerUp',1],['Click',1]]);
    seen.length=0;
    change(5,1);change(5,4);
    assert.equal(read(d).phaseId,4);
    assert.deepEqual(seen,[['PointerDown',1],['PointerUp',1],['Click',1]]);
    seen.length=0;
    change(6,1);
    system('ResetDevice',d,true);tick();
    assert.deepEqual(seen,[['PointerDown',1],['PointerCancel',1]]);
    seen.length=0;
    change(7,1);
    system('RemoveDevice',d);tick();
    assert.deepEqual(seen,[['PointerDown',1],['PointerCancel',1]]);
});
