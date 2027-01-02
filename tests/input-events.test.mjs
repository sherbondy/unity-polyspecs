import test from 'node:test';
import {readFileSync as readClock} from 'node:fs';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';
const key='InputSystem.Keyboard',low='InputSystem.LowLevel.',sys='InputSystem.InputSystem',inp='InputSystem.InputControl',tt=low+'InputEventTrace';
function lab(payloads=null,methods=[],inputSettings,pointers=false){
    function row(kind,name,bits,type,cls){
        return [kind,name,type,name,null,[],[],cls,4,kind>=0?8:0,'Default','System.Single',bits];
    }
    const kc='InputSystem.Controls.KeyControl';
    const inputPaths={Keyboard:[
        row(-1,'keyboard',[0,0,128,'KEYS'],'Keyboard','InputSystem.FastKeyboard'),
        row(0,'a',[0,15,1,'BIT '],'Key',kc),
        row(0,'b',[0,16,1,'BIT '],'Key',kc),
        row(0,'space',[0,1,1,'BIT '],'Key',kc)
    ],$items:{}};
    const s=polyScene({v:1,pointers:pointers?{}:null,inputLayouts:[['Keyboard',''],['Key','Button'],['Button','Axis']],inputPaths,
        input:[{type:'action',name:'run',kind:1,bindings:[{path:'<Keyboard>{Player}/a'}]}],inputSettings,dt:.02,nodes:inputSettings?[{id:1,scripts:[{type:'Clock',enabled:true,fields:{}}]}]:[],
        types:{Clock:{FixedUpdate:3,Update:4},$dispatch:[{Watcher:0},{Watcher:1},{Watcher:2}]},buffers:true,inputEvents:{payloads,platform:11,observer:0,monitors:[1,2]},int64:true,keyNames:{1:'Space',15:'A',16:'B'},valueContracts:true,bindingDetails:true},[
        (s,[w,e])=>w.event(e),(s,[w,...args])=>w.change(...args),(s,[w,...args])=>w.timer(...args),...methods
    ],{});
    const call=(type,name,x,...args)=>s.actions.call(type,name,x,args);
    const system=(name,...args)=>call(sys,name,null,...args);
    const keys=()=>s.actions.call(sys,'AddDevice',null,[null],key);
    const sample=(...values)=>call(low+'KeyboardState','.ctor',null,values);
    const queue=(d,...values)=>system('QueueStateEvent',d,sample(...values));
    const step=()=>system('Update');
    const code=(m,x,...args)=>call(tt,m,x,...args);
    const ctl=(x,k)=>call(key,'get_'+k+'Key',x);
    const down=(x,k)=>call('InputSystem.Controls.ButtonControl','get_isPressed',ctl(x,k));
    return {s,system,call,keys,sample,queue,step,code,ctl,down};
}

test("Device usage, frame playback, fast taps and independent keyboards",()=>{
    {
        const {s,system,call,keys,sample,queue,step,code,ctl,down}=lab();
        const first=keys(),second=keys();
        assert.equal(first.$type,key);
        assert.equal(system('GetDeviceById',first.deviceId),first);
        system('SetDeviceUsage',first,'Player');
        assert.equal(call('InputSystem.InputControlPath','MatchesPrefix',null,'<Keyboard>{Player}',first),1);
        assert.equal(call('InputSystem.InputControlPath','MatchesPrefix',null,'<Keyboard>{Player}',second),0);
        assert.equal(call(inp,'get_device',ctl(first,'a')),first);
        assert.equal(call(inp,'get_device',ctl(second,'a')),second);
        const action=s.actions.at(0),events=[];
        action.performed={$nativeDelegate:ctx=>events.push(ctx.value)};
        action.canceled={$nativeDelegate:ctx=>events.push(ctx.value)};
        call('InputSystem.InputAction','Enable',action);
        const capture=code('.ctor',null,first,160,false,-1,-1);
        code('set_recordFrameMarkers',capture,1);
        code('Enable',capture);
        queue(first,15);queue(second,16);step();
        assert.equal(down(first,'a'),1);
        assert.equal(down(first,'b'),0);
        assert.equal(down(second,'a'),0);
        assert.equal(down(second,'b'),1);
        step();queue(first);step();
        assert.equal(down(first,'a'),0);
        assert.equal(capture.count,5);assert.equal(capture.bytes,140);
        assert.deepEqual(events,[1,0]);
        const r=code('Replay',capture),ops=(op,...a)=>call(tt+'+ReplayController',op,r,...a);
        ops('WithDeviceMappedFromTo',first,second);ops('PlayAllFramesOneByOne');step();
        assert.equal(down(first,'a'),0);
        assert.equal(down(second,'a'),1);
        assert.equal(down(second,'b'),0);
        step();assert.equal(down(second,'a'),1);
        step();assert.equal(down(second,'a'),0);
        assert.equal(r.finished,true);
        assert.deepEqual(events,[1,0]);
        queue(first,15);queue(first);step();
        assert.deepEqual(events,[1,0,1,0]);
        code('Dispose',capture);ops('Dispose');
        system('RemoveDevice',first);
        assert.equal(call(key,'get_current',null),second);
        assert.equal(system('GetDeviceById',first.deviceId),null);
        system('RemoveDevice',second);
        assert.equal(call(key,'get_current',null),null);
    }
});

test("Handled events preserve control state and suppress action signals",()=>{
    {
        const {s,system,call,keys,queue,step,code,ctl,down}=lab();
        const first=keys(),second=keys(),mask={$nativeDelegate:(e,d)=>{
            if(d===first&&call('InputSystem.InputControlExtensions','ReadValueFromEvent',null,ctl(first,'a'),e)>0)
                call(low+'InputEventPtr','set_handled',e,1);
        }};
        system('SetDeviceUsage',first,'Player');
        const action=s.actions.at(0),events=[];
        const poll=(k)=>call('InputSystem.InputAction',k,action);
        action.performed={$nativeDelegate:ctx=>events.push(ctx.value)};
        action.canceled={$nativeDelegate:ctx=>events.push(ctx.value)};
        poll('Enable');
        const listen=(op)=>system('set_onEvent',call(low+'InputEventListener','op_'+op,null,system('get_onEvent'),mask));
        listen('Addition');
        const capture=code('.ctor',null,first,160,false,-1,-1);
        code('Enable',capture);
        queue(first,15);queue(second,16);step();
        assert.equal(down(first,'a'),1);
        assert.equal(down(second,'b'),1);
        assert.equal(capture.count,0);
        assert.equal(poll('IsPressed'),1);
        assert.equal(poll('WasPressedThisFrame'),0);
        assert.equal(poll('WasPerformedThisFrame'),0);
        assert.equal(poll('get_triggered'),0);
        assert.deepEqual(events,[]);
        queue(first);step();
        assert.equal(poll('IsPressed'),0);
        assert.equal(poll('WasReleasedThisFrame'),1);
        assert.equal(poll('WasCompletedThisFrame'),1);
        assert.deepEqual(events,[0]);
        listen('Subtraction');
        queue(first,15);step();
        assert.equal(poll('WasPressedThisFrame'),1);
        assert.equal(poll('WasPerformedThisFrame'),1);
        assert.equal(poll('get_triggered'),1);
        assert.equal(capture.count,2);
        assert.deepEqual(events,[0,1]);
        code('Dispose',capture);
        system('RemoveDevice',first);system('RemoveDevice',second);
    }
});

test("Subscriptions, button filters, independent monitor timers and disposal",()=>{
    {
        const {s,system,call,keys,queue,step,ctl,down}=lab();
        const d=keys(),changes=[],events=[],timers=[],changed=[];
        const state=(name,...args)=>call(low+'InputState',name,null,...args);
        const x='InputSystem.InputControlExtensions';
        const seen={$type:'Watcher',event(e){
            const a=call(x,'EnumerateChangedControls',null,e,null,0);
            const walk=call(x+'+InputEventControlCollection','GetEnumerator',a);
            const names=[];
            while(call(walk.$type,'MoveNext',walk))names.push(call(walk.$type,'get_Current',walk).name);
            s.release(walk);changed.push(names.join(','));
            const first=call(x,'GetFirstButtonPressOrNull',null,e,-1,1);
            events.push(first?.name||null);
        },change(c,t,e,i){changes.push([c.name,!!e.event?.valid,i])},timer(c,t,i,n){timers.push(n)}};
        const token=call(low+'InputEventListener','Subscribe',system('get_onEvent'),seen);
        const a=ctl(d,'a');
        state('AddChangeMonitor',a,seen,37,0);
        state('AddChangeMonitorTimeout',a,seen,0,37,2);
        state('AddChangeMonitorTimeout',a,seen,0,37,9);
        state('RemoveChangeMonitorTimeout',seen,37,2);
        queue(d,15);queue(d,15,16);queue(d,16);queue(d);step();
        assert.deepEqual(changed,['a','b','a','b']);
        assert.deepEqual(events,['a','b',null,null]);
        assert.deepEqual(changes,[['a',true,37],['a',true,37]]);
        assert.deepEqual(timers,[9]);
        assert.equal(down(d,'a'),0);
        assert.equal(down(d,'b'),0);
        state('AddChangeMonitorTimeout',a,seen,10,37,3);
        state('RemoveChangeMonitor',a,seen,37);
        s.release(token);s.release(token);
        s.time.unscaledTime=12;queue(d,15);step();
        assert.equal(down(d,'a'),1);assert.equal(events.length,4);assert.equal(changes.length,2);
        assert.deepEqual(timers,[9]);
        assert.throws(()=>state('Change',a,1));
        system('RemoveDevice',d);
        const action=s.actions.at(0);
        call('InputSystem.InputAction','Enable',action);s.release(action);
        assert.equal(call('InputSystem.InputAction','get_enabled',action),0);
    }
});

test("Native byte aliasing, custom layouts, UTF-32, composition and device events",()=>{
    {
        const lowKey=low+'KeyboardState',holder={},state=low+'StateEvent',ptr=low+'InputEventPtr';
        const layout={Packed:{size:4,format:3,shape:[4,'Packed',[['bits',0,'UInt32']]]},
            Change:{size:24,event:4,header:'baseEvent',fields:[['code',0,'Int32']]}};
        const {s,system,call,step,keys,queue,down,ctl}=lab(layout,[
            ()=>({code:0x4b455953}),()=>({code:0x54455854})
        ]);
        const d=keys(),a=ctl(d,'a'),b=ctl(d,'b');
        const make=(type,name,c)=>call(type,name,null,c,s.ref(holder,'pointer'),2);
        const ext=(op,c,...args)=>call('InputSystem.InputControlExtensions',op,null,c,...args);
        const capture=make(state,'From',d);
        const p=holder.pointer;
        assert.equal(s.buffers.count(capture),40);
        assert.deepEqual(s.buffers.toArray(capture).slice(0,8).join(','),[84,65,84,83,40,0,d.deviceId&255,d.deviceId>>>8].join(","));
        ext('WriteValueIntoEvent',a,1,p);
        assert.equal(s.buffers.get(capture,25),128);
        s.buffers.put(capture,26,1);
        assert.equal(ext('ReadValueFromEvent',b,p),1);
        call(ptr,'set_id',p,1234);call(ptr,'set_handled',p,true);
        assert.equal(s.buffers.get(capture,16),210);
        assert.equal(s.buffers.get(capture,19),128);
        assert.equal(call(ptr,'get_id',p),1234);
        assert.equal(call(ptr,'get_handled',p),1);
        const raw=s.actions.call(state,'GetState',null,[p],lowKey);
        assert.equal(raw.k0,0x18000);
        assert.equal(s.actions.call(state,'GetState',null,[p],'Packed').bits,0x18000);
        assert.throws(()=>s.actions.call(state,'GetState',null,[p],low+'GamepadState'));
        system('QueueEvent',p);
        ext('ResetToDefaultStateInEvent',b,p);
        assert.equal(s.buffers.get(capture,26),0);
        s.release(capture);
        assert.equal(call(ptr,'get_valid',p),0);
        assert.throws(()=>system('QueueEvent',p));
        step();
        assert.equal(down(d,'a'),1);assert.equal(down(d,'b'),1);
        const delta=make(low+'DeltaStateEvent','From',b);
        const q=holder.pointer;
        assert.equal(call(ptr,'get_sizeInBytes',q),31);
        assert.equal(s.buffers.count(delta),32);
        assert.equal(ext('ReadValueFromEvent',b,q),1);
        ext('WriteValueIntoEvent',b,0,q);
        call(low+'InputState','Change',null,d,q);
        assert.equal(down(d,'b'),0);assert.equal(down(d,'a'),1);
        s.release(delta);
        const def=make(state,'FromDefaultStateFor',d);
        assert.equal(ext('ReadValueFromEvent',a,holder.pointer),0);
        s.release(def);
        const id=d.deviceId,txt=[],composition=[],kind=low+'TextEvent';
        call(key,'add_onTextInput',d,{$nativeDelegate:v=>txt.push(v)});
        call(key,'add_onIMECompositionChange',d,{$nativeDelegate:v=>composition.push(v.text)});
        const e=call(kind,'Create',null,id,0x1f331,-1);
        assert.equal(e.baseEvent.size,24);
        system('QueueEvent',s.ref({e},'e'));
        system('QueueEvent',call(low+'IMECompositionEvent','Create',null,id,'éöあ',-1));
        system('QueueEvent',{...e,$type:'Change',code:65});
        step();
        assert.equal(String.fromCharCode(...txt),'🌱A');
        assert.deepEqual(composition,['éöあ']);
        s.actions.call(sys,'QueueStateEvent',null,[d,{$type:'Packed',bits:1<<16},-1],'Packed');
        step();assert.equal(down(d,'a'),0);assert.equal(down(d,'b'),1);
        const config=low+'DeviceConfigurationEvent';
        const message=call(config,'Create',null,id,-1);
        const cp=call(config,'ToEventPtr',message);
        call(ptr,'set_id',cp,215);
        assert.equal(call(low+'InputEvent','get_eventId',message.baseEvent),215);
        system('QueueEvent',cp);step();
        system('QueueEvent',call(low+'DeviceResetEvent','Create',null,id,true,-1));step();
        assert.equal(down(d,'b'),0);
        system('QueueEvent',call(low+'DeviceRemoveEvent','Create',null,id,-1));step();
        assert.equal(call(key,'get_current',null),null);
    }
});

test("Tracked hand snapshots, pose deltas, remapped action, tracking loss and independent state",()=>{
    {
        const tag='XR.Hands.XRHandDevice',cls='InputSystem.Controls.';
        function row(name,kind,type,offset,bits,format){
            return [kind?0:-1,name,kind||name,name,null,[],[],kind?cls+kind+'Control':tag,bits/8,0,'Default',type,[offset,0,bits,format]];
        }
        const inputPaths={XRHandDevice:[
            row('XRHandDevice',null,'System.Byte[]',0,216*8,'XRHD'),
            row('pinchPosition','Vector3','Vector3',79,96,'VEC3'),
            row('pinchRotation','Quaternion','Quaternion',91,128,'QUAT'),
            row('pinchValue','Axis','System.Single',107,32,'FLT ')
        ],$items:{}};
        const s=polyScene({v:1,inputLayouts:[['XRHandDevice','TrackedDevice'],['Vector3',''],['Quaternion',''],['Axis','']],inputPaths,
            input:[{type:'action',name:'squeeze',kind:0,bindings:[{path:'<XRHandDevice>{Capture}/pinchValue'}]}],nodes:[],
            types:{$dispatch:[]},buffers:true,inputEvents:{platform:11},int64:true,valueContracts:true,bindingDetails:true},[],{});
        const call=(type,name,x,...args)=>s.actions.call(type,name,x,args);
        const system=(name,...args)=>call(sys,name,null,...args);
        const code=(m,x,...a)=>call(tt,m,x,...a);
        const local=s.actions.call(sys,'AddDevice',null,[null],tag);
        system('SetDeviceUsage',local,'Capture');
        const action=s.actions.at(0);
        call('InputSystem.InputAction','Enable',action);
        const read=(d,k)=>call(inp,'ReadUnprocessedValue',call(tag,'get_'+k,d));
        const p={x:.125,y:-.375,z:.5},q={x:.5,y:.5,z:-.5,w:.5};
        const slots=[null,{Tracked:true,Strength:.625},{Tracked:false}];
        let position=p,rotation=q;
        s.spatial={slots,tracked:i=>slots[i].Tracked,subsystem:{},
            common(i,method,out){
                if(!slots[i].Tracked||method!=='TryGetPinchPose')return 0;
                s.write(out,{position,rotation});return 1;
            }};
        s.actions.tick();
        const hand=call(tag,'get_leftHand',null);
        assert.ok(hand&&local!==hand);
        const trace=code('.ctor',null,hand,1024,false,-1,-1);
        code('Enable',trace);
        s.actions.tick();
        assert.equal(trace.count,1);
        assert.equal(trace.bytes,240);
        assert.equal(read(hand,'pinchPosition').z,.5);
        assert.equal(read(hand,'pinchRotation').z,-.5);
        assert.equal(read(hand,'pinchValue'),.625);
        s.actions.tick();
        assert.equal(trace.count,1);
        position={...p,z:.375};rotation={...q,z:.5,w:-.5};slots[1].Strength=.875;
        s.actions.tick();
        assert.equal(trace.count,2);
        code('Disable',trace);
        const game=code('Replay',trace),play=(key,...a)=>call(tt+'+ReplayController',key,game,...a);
        play('WithDeviceMappedFromTo',hand,local);
        play('PlayOneEvent');system('Update');
        assert.equal(read(local,'pinchPosition').z,.5);
        assert.equal(read(local,'pinchRotation').w,.5);
        assert.equal(read(local,'pinchValue'),.625);
        assert.equal(read(hand,'pinchValue'),.875);
        assert.equal(action.value,.625);
        play('PlayAllEvents');system('Update');
        assert.equal(read(local,'pinchPosition').z,.375);
        assert.equal(read(local,'pinchRotation').w,-.5);
        assert.equal(action.value,.875);
        slots[1].Tracked=false;
        s.actions.tick();
        assert.equal(read(hand,'pinchValue'),0);
        assert.equal(read(hand,'pinchRotation').w,0);
        assert.equal(read(local,'pinchValue'),.875);
        play('Dispose');code('Dispose',trace);
        system('RemoveDevice',local);

    }
});

function cadence(updateMode){
    const observations=[];
    function record(phase){
        observations.push([phase,state('currentUpdateType'),state('updateCount'),down(d,'a'),
            button('WasPressedThisFrame'),button('WasPressedThisDynamicUpdate')]);
    }
    const labState=lab(null,[()=>record('fixed'),()=>record('update')],{updateMode});
    const {s,call,keys,system,queue,sample,down}=labState;
    const settings=system('get_settings'),d=keys();
    system('SetDeviceUsage',d,'Player');
    const action=s.actions.at(0);
    const button=name=>call('InputSystem.InputAction',name,action);
    const state=k=>call(low+'InputState','get_'+k,null);
    const mode=(...args)=>call('InputSystem.InputSettings',args.length?'set_updateMode':'get_updateMode',settings,...args);
    const at=(time,...keys)=>system('QueueStateEvent',d,sample(...keys),time);
    for(const p of ['Before','After'])system('add_on'+p+'Update',{$nativeDelegate:()=>record(p.toLowerCase())});
    button('Enable');
    return {...labState,d,at,mode,observations,button,state};
}
test('Dynamic input belongs after catch-up physics, before Update, including a paused game',()=>{
    const {s,d,queue,observations:log,mode,button}=cadence(1);
    assert.equal(mode(),1);
    queue(d,15);
    s.tick(.05);
    assert.deepEqual(log,[
        ['fixed',0,0,0,0,0],['fixed',0,0,0,0,0],['fixed',0,0,0,0,0],
        ['before',1,1,0,0,0],['after',1,1,1,1,1],['update',1,1,1,1,1]]);
    queue(d);log.length=0;
    s.tick(.015);
    assert.deepEqual(log,[['fixed',1,1,1,1,0],['before',1,2,1,0,0],['after',1,2,0,0,0],['update',1,2,0,0,0]]);
    assert.equal(button('WasReleasedThisDynamicUpdate'),1);
    assert.equal(button('WasCompletedThisDynamicUpdate'),1);
    s.time.timeScale=0;queue(d,15);log.length=0;
    s.tick(.05);
    assert.deepEqual(log,[['before',1,3,0,0,0],['after',1,3,1,1,1],['update',1,3,1,1,1]]);
});
test('Fixed processing retains future events, honors exact boundaries and separates action step and render latches',()=>{
    const {s,d,at,mode,observations:log,button,down}=cadence(2);
    assert.equal(mode(),2);
    at(.019,15);at(.04);at(.061,15);
    s.tick(.05);
    assert.deepEqual(log,[
        ['before',2,1,0,0,0],['after',2,1,0,0,0],['fixed',2,1,0,0,0],
        ['before',2,2,0,0,0],['after',2,2,1,1,1],['fixed',2,2,1,1,1],
        ['before',2,3,1,0,1],['after',2,3,1,0,1],['fixed',2,3,1,0,1],['update',2,3,1,0,1]]);
    assert.equal(button('WasPerformedThisDynamicUpdate'),1);
    assert.equal(button('get_triggered'),0);
    log.length=0;s.tick(.004);
    assert.deepEqual(log,[['update',2,3,1,0,0]]);
    log.length=0;s.tick(.01);
    assert.equal(down(d,'a'),0);
    assert.equal(button('WasReleasedThisFrame'),1);
    assert.equal(button('WasCompletedThisDynamicUpdate'),1);
    s.time.timeScale=0;
    log.length=0;s.tick(.1);
    assert.deepEqual(log,[['update',2,4,0,0,0]]);
    mode(1);
    s.tick(.1);
    assert.equal(mode(),1);
    assert.equal(down(d,'a'),1);
    assert.equal(button('WasPressedThisFrame'),1);
});
test('Manual processing drains input only on Update(), including multiple calls, and can switch cadence',()=>{
    const {s,d,queue,mode,step,observations:log,button,state}=cadence(3);
    queue(d,15);
    s.tick(.05);
    assert.deepEqual(log.map(v=>v[0]),['fixed','fixed','fixed','update']);
    assert.equal(state('updateCount'),0);log.length=0;
    step();
    assert.deepEqual(log,[['before',16,1,0,0,0],['after',16,1,1,1,0]]);
    assert.equal(button('WasPerformedThisFrame'),1);
    assert.equal(button('WasPerformedThisDynamicUpdate'),0);
    step();
    assert.equal(button('WasPressedThisFrame'),0);
    s.tick(.1);
    assert.equal(button('WasPerformedThisDynamicUpdate'),1);
    queue(d);
    s.tick(.1);
    assert.equal(button('WasPerformedThisDynamicUpdate'),0);
    assert.equal(state('updateCount'),2);
    assert.throws(()=>mode(0));
    mode(2);s.tick(.1);
    assert.equal(state('currentUpdateType'),2);
    assert.equal(button('WasReleasedThisDynamicUpdate'),1);
    assert.equal(button('WasReleasedThisFrame'),0);
});

function physicalKeyboard(mode){
    const phases=[];
    const capture=phase=>phases.push([phase,down(keyboard,'a'),change('wasPressedThisFrame'),change('wasReleasedThisFrame')]);
    const {s,call,system,ctl,down,step}=lab(null,[()=>capture('fixed'),()=>capture('update')],{updateMode:mode});
    s.actions.setKeys([]);
    const keyboard=call(key,'get_current',null);
    const change=k=>call('InputSystem.Controls.ButtonControl','get_'+k,ctl(keyboard,'a'));
    system('add_onBeforeUpdate',{$nativeDelegate:()=>capture('before')});
    system('add_onAfterUpdate',{$nativeDelegate:()=>capture('after')});
    return {s,step,phases,capture,keyboard,system,call,down};
}
test('A raw key pressed and released between two fixed updates preserves both edges in the same step',()=>{
    const {s,phases}=physicalKeyboard(2);
    s.tick(.021);phases.length=0;
    s.actions.setKeys(['a']);s.tick(.004);
    s.actions.setKeys([]);s.tick(.006);
    s.tick(.010);
    assert.deepEqual(phases,[
        ['update',0,0,0],['update',0,0,0],
        ['before',0,0,0],['after',0,1,1],['fixed',0,1,1],['update',0,1,1]]);
    phases.length=0;s.tick(.02);
    assert.deepEqual(phases.map(p=>p.slice(1)),Array(4).fill([0,0,0]));
});
test('Polling through manual mode keeps live hardware pending until the next InputSystem.Update',()=>{
    const {s,step,phases,capture,keyboard,down}=physicalKeyboard(3);
    s.actions.setKeys(['a']);s.tick(.031);
    assert.equal(down(keyboard,'a'),0);
    s.actions.setKeys([]);s.tick(.011);phases.length=0;
    step();capture('result');
    assert.deepEqual(phases,[['before',0,0,0],['after',0,1,1],['result',0,1,1]]);
    phases.length=0;
    s.actions.setKeys(['a']);step();step();
    assert.deepEqual(phases,[['before',0,0,0],['after',1,1,0],['before',1,0,0],['after',1,0,0]]);
});
test('A newly read physical key has the previous state inside the dynamic before-update callback',()=>{
    const {s,phases}=physicalKeyboard(1);
    s.actions.setKeys(['a']);s.tick(.033);
    assert.deepEqual(phases,[['fixed',0,0,0],['fixed',0,0,0],['before',0,0,0],['after',1,1,0],['update',1,1,0]]);
});

test('InputSettings reports real changes and applies the byte budget only to consumed state events',()=>{
    const {s,call,keys,queue,step,down,system}=lab();
    const d=keys(),log=[],changes=[];
    s.adapter.log=text=>log.push(text);
    const settings=system('get_settings');
    const budget=(...args)=>call('InputSystem.InputSettings',(args.length?'set_':'get_')+'maxEventBytesPerUpdate',settings,...args);
    const changed={$nativeDelegate:()=>changes.push(budget())};
    system('add_onSettingsChange',changed);
    assert.equal(budget(),5242880);
    budget(40);budget(40);
    assert.deepEqual(changes,[40]);
    system('QueueTextEvent',d,65,-1);queue(d,15);queue(d);
    step();
    assert.equal(down(d,'a'),1);
    assert.equal(log.length,1);
    assert.match(log[0],/maxEventBytesPerUpdate/);
    step();assert.equal(down(d,'a'),1);
    system('remove_onSettingsChange',changed);
    budget(0);queue(d);queue(d,15);queue(d);step();
    assert.equal(down(d,'a'),0);
    assert.deepEqual(changes,[40]);
    assert.equal(log.length,1);
});
test('Callback budget prevents runaway appends without limiting events already waiting for the update',()=>{
    const {s,system,call,keys,queue,step,down}=lab(),d=keys();
    const log=[];
    s.adapter.log=text=>log.push(text);
    const settings=system('get_settings');
    const limit=(...args)=>call('InputSystem.InputSettings',(args.length?'set_':'get_')+'maxQueuedEventsPerUpdate',settings,...args);
    assert.equal(limit(),1000);limit(1);
    let count=0;
    const append={$nativeDelegate:()=>{if(++count<8)queue(d,16)}};
    system('set_onEvent',call(low+'InputEventListener','op_Addition',null,system('get_onEvent'),append));
    queue(d);queue(d,15);queue(d);step();
    assert.equal(count,4);assert.equal(down(d,'b'),1);
    assert.equal(log.length,1);
    assert.match(log[0],/maxQueuedEventsPerUpdate/);
    system('set_onEvent',call(low+'InputEventListener','op_Subtraction',null,system('get_onEvent'),append));
    queue(d);step();
    assert.equal(down(d,'b'),0);
});
test('Only the mobile keyboard profile accepts a late release and preserves the newest timestamp',()=>{
    for(const platform of [11,38]){
        const {s,system,call,keys,step,down,sample}=lab(),d=keys();
        s.doc.inputEvents.platform=platform;
        system('QueueStateEvent',d,sample(15),1.2);
        system('QueueStateEvent',d,sample(),1.1);
        step();
        assert.equal(down(d,'a'),+(platform!==11));
        assert.equal(call('InputSystem.InputDevice','get_lastUpdateTime',d),1.2);
    }
});
test('Suspension drops an unprocessed hardware press and keeps programmatic devices independent',()=>{
    const {s,step,phases,system,down,keyboard,call}=physicalKeyboard(3);
    const d=s.actions.call(sys,'AddDevice',null,[null],key);
    const a=call(low+'KeyboardState','.ctor',null,[15]);
    system('QueueStateEvent',d,a);
    s.actions.setKeys(['a']);s.tick(.013);
    s.pause(true);s.pause(false);s.actions.setKeys([]);
    phases.length=0;step();
    assert.equal(down(d,'a'),1);
    assert.equal(down(keyboard,'a'),0);
    assert.deepEqual(phases,[['before',0,0,0],['after',0,0,0]]);
});

test('Fixed unscaled time follows the remaining accumulator through pause, rate changes and clamping',()=>{
    const readings=[];
    const {s}=lab(null,[r=>{
        const read=prop=>r.call('Time','get_'+prop,null,[]);
        const stamp=read('fixedUnscaledTimeAsDouble');
        assert.equal(read('unscaledTimeAsDouble'),stamp);
        assert.equal(read('unscaledTime'),Math.fround(stamp));
        readings.push(stamp);
    },()=>{}],{updateMode:2});
    s.tick(.035);
    s.time.timeScale=0;s.tick(1);
    s.time.timeScale=.5;s.tick(.03);
    s.time.timeScale=2;s.tick(.035);
    assert.equal(readings.length,7);
    for(const [i,expected] of [0,.02,1.045,1.07,1.08,1.09,1.10].entries())
        assert(Math.abs(readings[i]-expected)<1e-8,readings+' / '+i);
    s.time.maximumDeltaTime=.04;s.tick(2);
    assert(Math.abs(readings.at(-1)-3.10)<1e-8);
});
test('Queued input while timeScale is zero reaches the first eligible fixed update after resume',()=>{
    const {s,d,queue,observations}=cadence(2);
    s.tick(.02);s.time.timeScale=0;s.tick(.5);queue(d,15);s.tick(.5);
    observations.length=0;
    s.time.timeScale=1;s.tick(.02);
    assert.deepEqual(observations.map(x=>[x[0],x[3]]),[['before',0],['after',1],['fixed',1],['update',1]]);
});

test('Captured Unity 6.7 unscaled and simulation clocks agree on every fixed and render callback',()=>{
    // Start at the first rendered observation. The only subsequent inputs
    // are the scale sequence and actual elapsed render intervals.
    const fixture=JSON.parse(readClock('Validation/Fixtures/unscaled.json','utf8'));
    assert.equal(fixture.unity,'6000.7.1f1');
    assert.deepEqual([...new Set(fixture.frames.map(f=>f.scale))],[1,0,.5,2]);
    const [initial,...frames]=fixture.frames;
    let fixed=[],update;
    const sample=r=>['timeAsDouble','unscaledTimeAsDouble','deltaTime','unscaledDeltaTime',
        'fixedTime','fixedUnscaledTimeAsDouble','fixedUnscaledDeltaTime'].map(name=>r.call('Time','get_'+name,null,[]));
    const s=polyScene({v:1,dt:fixture.fixedDeltaTime,maxDt:.333,types:{Clock:{FixedUpdate:0,Update:1}},
        nodes:[{id:1,scripts:[{type:'Clock',enabled:true,fields:{}}]}]},[
        r=>fixed.push(sample(r)),r=>{update=sample(r)}
    ],{});
    s.time.time=initial.update[0];
    s.time.unscaledTime=initial.update[1];
    s.time.fixedTime=initial.update[4];
    s.time.fixedUnscaledTime=initial.update[5];
    s.time.fixedUnscaledDeltaTime=initial.update[6];
    s.call('Time','set_captureFramerate',null,[fixture.captureFramerate]);
    for(const [i,frame] of frames.entries()){
        fixed=[];update=null;
        s.time.timeScale=frame.scale;
        s.tick(frame.update[3]);
        assert.equal(fixed.length,frame.fixed.length,'step count at '+i);
        const match=(values,ref)=>ref.forEach((n,j)=>assert(Math.abs(values[j]-n)<1e-6,
            'frame '+i+' reading '+j+' got '+values[j]+' expected '+n));
        for(const [j,ref] of frame.fixed.entries())match(fixed[j],ref);
        match(update,frame.update);
    }
});

test('The trace file header identifies the input mode in use when writing',()=>{
    const {s,system,call,code,keys,queue,step}=lab();
    const d=keys(),settings=system('get_settings');
    let data;
    s.storage={file:(name,[path,bytes])=>{
        assert.equal(name,'WriteAllBytes');
        assert.equal(path,'capture.inputtrace');
        data=new DataView(Uint8Array.from(bytes).buffer);
    }};
    const trace=code('.ctor',null,d,1024,false,-1,-1);
    code('Enable',trace);queue(d,15);step();code('Disable',trace);
    for(const mode of [2,1,3]){
        call('InputSystem.InputSettings','set_updateMode',settings,mode);
        code('WriteTo',trace,'capture.inputtrace');
        assert.equal(data.getInt32(8,true),+(mode===2));
        assert.equal(data.getInt32(12,true),11);
        assert.equal(data.getInt32(16,true),1);
    }
    code('Dispose',trace);
});

function eventDevices(mode){
    const vector=(index,name,kind,byte)=>[index,name,kind,name,null,[],[],'InputSystem.Controls.'+kind+'Control',
        8,0,'Default','Vector2',[byte,0,64,'VEC2']];
    const root=(type,size,code)=>[-1,type,type,type,null,[],[],'InputSystem.'+type,size,0,'Default','System.Byte[]',[0,0,size*8,code]];
    const inputPaths={Gamepad:[root('Gamepad',28,'GPAD'),vector(0,'leftStick','Stick',4),vector(0,'rightStick','Stick',12)],
        Mouse:[root('Mouse',30,'MOUS'),vector(0,'position','Vector2',0),vector(0,'delta','Vector2',8),
            vector(0,'scroll','Vector2',16)],$items:{}};
    const s=polyScene({v:1,input:[],inputPaths,inputLayouts:[['Gamepad',''],['Mouse','Pointer'],['Pointer',''],
        ['Stick','Vector2'],['Vector2','']],inputSettings:{updateMode:mode},inputEvents:{platform:11},
        dt:.02,buffers:true,bindingDetails:true,nodes:[]},[],{});
    const call=(type,name,x,...args)=>s.actions.call(type,name,x,args);
    const get=(kind,k)=>call('InputSystem.'+kind,'get_'+k,call('InputSystem.'+kind,'get_current',null));
    const read=(c,raw=false)=>call(inp,raw?'ReadUnprocessedValue':'ReadValue',c);
    const step=()=>call(sys,'Update',null);
    return {s,call,get,read,step};
}

test('Manual updates keep processed host sticks and raw controller sticks independent across packet boundaries',()=>{
    const {s,step,get,read}=eventDevices(3);
    const send=rawSticks=>s.actions.setGamepad({leftStick:[.45,0],rightStick:[0,-.35],rawSticks});
    send(false);
    const left=get('Gamepad','leftStick'),right=get('Gamepad','rightStick');
    s.tick(.02);step();
    const close=(a,b)=>assert(Math.abs(a-b)<1e-6,a+' vs '+b);
    close(read(left).x,.45);close(read(right).y,-.35);
    send(true);s.tick(.02);step();
    close(read(left).x,(.45-.125)/.8);
    close(read(right).y,-(.35-.125)/.8);
    close(read(left,true).x,.45);
    send(false);s.tick(.01);step();
    close(read(left).x,.45);
    s.actions.setGamepad(null);s.tick(.02);step();
    assert.equal(read(left).x,0);
    s.actions.setGamepad({leftStick:[0,0]});step();
    assert.equal(read(left).x,0);
});

test('A pointer move and scroll sampled in one frame contribute to one manual update',()=>{
    const {s,step,get,read}=eventDevices(3);
    s.actions.setMouse({scroll:[0,0]});
    const delta=get('Mouse','delta'),scroll=get('Mouse','scroll');
    s.pointer(.25,.25,false);s.tick(.02);step();
    s.actions.setMouse({scroll:[0,3]});
    s.pointer(.5,.25,false);s.tick(.02);step();
    assert.equal(read(delta).x,s.screen.width*.25);
    assert.equal(read(scroll).y,3);
    step();
    assert.equal(read(delta).x,0);
    assert.equal(read(scroll).y,0);
    s.tick(.02);step();
    assert.equal(read(scroll).y,0);
    s.actions.setMouse({scroll:[0,3]});
    s.tick(.02);step();
    assert.equal(read(scroll).y,3);
});

test('Reconnecting a physical keyboard in manual mode clears a key that was down when unplugged',()=>{
    const {s,step,keyboard,down,call}=physicalKeyboard(3);
    s.actions.setKeys(['a']);s.tick(.02);step();
    assert.equal(down(keyboard,'a'),1);
    s.actions.setKeys(null);s.tick(.02);step();
    assert.equal(call(key,'get_current',null),null);
    s.actions.setKeys([]);s.tick(.02);step();
    assert.equal(down(call(key,'get_current',null),'a'),0);
});

test('Aggregate device noise does not preserve unrelated buttons across a soft reset',()=>{
    const {s,system,keys,queue,step,down}=lab();
    const [device,,b]=s.doc.inputPaths.Keyboard;
    device[9]|=1; // One noisy child sets InputDevice.noisy.
    b[9]|=1|16;
    const d=keys();
    queue(d,15,16);step();
    assert.equal(down(d,'a'),1);
    assert.equal(down(d,'b'),1);
    system('DisableDevice',d);
    assert.equal(down(d,'a'),0);
    assert.equal(down(d,'b'),1);
    system('EnableDevice',d);
    assert.equal(down(d,'a'),0);
    assert.equal(down(d,'b'),1);
    system('ResetDevice',d,true);
    assert.equal(down(d,'b'),0);
});

test('Input event addresses alias native state and expire at disposal',()=>{
    const {s,call,keys,ctl,step,down,system}=lab(null,[],null,true);
    const d=keys(),storage={},type=low+'InputEventPtr',P=s.pointers;
    const array=call(low+'StateEvent','From',null,d,s.ref(storage,'p'),2);
    const addr=call(type,'get_data',storage.p),other=call(type,'From',null,addr);
    assert.equal(P.compare('===',P.array(array,'Byte'),addr),true);
    assert.equal(call(type,'op_Equality',null,storage.p,other),1);
    assert.equal(call(type,'op_Inequality',null,storage.p,call(type,'.ctor',null,0)),1);
    const a=ctl(d,'a'),ext=(op,...args)=>call('InputSystem.InputControlExtensions',op,null,a,...args);
    ext('WriteValueIntoEvent',1,other);
    assert.equal(s.buffers.get(array,25),128);
    assert.equal(ext('ReadValueFromEvent',storage.p),1);
    const state=ext('GetStatePtrFromStateEvent',other);
    const base=call('InputSystem.InputControl','get_stateBlock',d).m_ByteOffset;
    assert.ok(base>0);
    assert.equal(P.compare('===',P.add(state,base),P.add(addr,24)),true);
    P.transfer(P.add(state,base+1),new Uint8Array([0]),true);
    assert.equal(ext('ReadValueFromEvent',other),0);
    ext('WriteValueIntoEvent',1,storage.p);
    call(type,'set_id',other,17);
    call(type,'set_handled',other,true);
    assert.equal(call(type,'get_id',storage.p),17);
    assert.equal(call(type,'get_handled',storage.p),1);
    system('QueueEvent',other);
    ext('ResetToDefaultStateInEvent',other);
    assert.equal(ext('ReadValueFromEvent',storage.p),0);
    s.release(array);
    assert.throws(()=>P.bytes(addr,1));
    assert.throws(()=>call(type,'get_deviceId',other));
    step();assert.equal(down(d,'a'),1);
});

test('Aligned InputEventPtr iteration copies unpadded final records before a sender reuses the buffer',()=>{
    const {s,keys,step,call,down}=lab(null,[],null,true);
    const d=keys(),b=new Array(63).fill(0),P=s.pointers,p=P.array(b,'Byte');
    const t=low+'InputEventPtr',m='InputSystem.InputManager',f=(name,x,...args)=>call(t,name,x,...args);
    const target={},c=call(low+'DeltaStateEvent','From',null,call(key,'get_bKey',d),s.ref(target,'p'),2);
    assert.equal(f('get_sizeInBytes',target.p),31);
    const part=P.bytes(f('ToPointer',target.p),31);s.release(c);
    // Peer and destination may have different local IDs.
    new DataView(part.buffer).setUint16(6,403,true);
    part[30]=1;
    P.transfer(p,part,true);P.transfer(P.add(p,32),part,true);
    let pos=f('.ctor',null,p),n=0;
    while(P.compare('<',f('get_data',pos),P.add(p,b.length))){
        assert.equal(f('get_deviceId',pos),403);
        f('set_deviceId',pos,d.deviceId);
        assert.equal(f('get_deviceId',pos),d.deviceId);
        call(m,'QueueEvent',{},pos);
        pos=f('Next',pos);n++;
        assert.ok(n<=2);
    }
    assert.equal(n,2);assert.equal(P.compare('-',f('get_data',pos),p),64);
    assert.throws(()=>f('get_deviceId',pos));
    b.fill(0);step();assert.equal(down(d,'b'),1);
    for(const n of [0,1,19,64,65535]){
        b[4]=n&255;b[5]=n>>>8;
        assert.throws(()=>f('Next',f('From',null,p)));
    }
});

test('Input manager observers share the live input queue and event lifetime',()=>{
    const {s,call,keys,step,queue,down,system}=lab(null,[],null,true);
    const type=low+'InputEventPtr',manager='InputSystem.InputManager',P=s.pointers;
    const d=keys(),seen=[],onEvent={$nativeDelegate:(e,device)=>{
        if(device!==d)return;
        const p=call(type,'get_data',e);
        seen.push(p);
        assert.equal(call(type,'get_deviceId',call(type,'From',null,p)),d.deviceId);
        P.transfer(P.add(p,25),new Uint8Array([128]),true);
        call(type,'set_id',e,12);assert.equal(P.bytes(p,20)[16],12);
    }};
    assert.equal(system('get_remoting'),null);
    assert.equal(call(manager,'TryGetDeviceById',{},d.deviceId),d);
    call(manager,'add_onEvent',{},onEvent);
    queue(d);step();
    assert.equal(seen.length,1);assert.equal(down(d,'a'),1);
    assert.throws(()=>P.bytes(seen[0],20));
    call(manager,'remove_onEvent',{},onEvent);
    queue(d);step();
    assert.equal(seen.length,1);assert.equal(down(d,'a'),0);
});

test('Packed input headers, overlapping reset flags and composition text round trip through managed addresses',()=>{
    const {s,call}=lab(null,[],null,true);
    const P=s.pointers,header=[20,low+'InputEvent',[],false,null,'input'];
    const reset=[20,low+'DeviceResetEvent',[['baseEvent',0,header],['hardReset',8,'Byte']]];
    const message={value:call(low+'DeviceResetEvent','Create',null,47,true,123)};
    const address=P.utility('AddressOf',[s.ref(message,'value')],reset),view=P.receiver(address,reset);
    assert.equal(view.baseEvent.deviceId,47);
    assert.equal(view.baseEvent.size,20);
    assert.equal(view.hardReset,1);
    view.baseEvent.handled=1;
    view.baseEvent.id=173;
    assert.equal(message.value.baseEvent.id,173);
    assert.equal(message.value.baseEvent.handled,true);
    const copy=new Array(20).fill(0);
    P.utility('MemCpy',[P.array(copy,'Byte'),address,20]);
    const q=call(low+'InputEventPtr','.ctor',null,P.array(copy,'Byte'));
    assert.equal(call(low+'InputEventPtr','get_deviceId',q),47);
    assert.equal(call(low+'InputEventPtr','get_id',q),173);
    assert.equal(copy[8],1);
    assert.equal(copy[19],128);
    view.baseEvent.deviceId=9;
    assert.equal(copy[6],47);
    const ime=[132,low+'IMECompositionString',[],false,null,'input'];
    const text=P.stack(132);
    P.store(text,ime,{text:'🔭 かな'});
    assert.equal(P.load(text,'Int32'),5);
    assert.equal(P.load(text,ime).text,'🔭 かな');
    assert.throws(()=>P.store(text,ime,{text:'a'.repeat(65)}));
    P.store(text,'Int32',-1);
    assert.throws(()=>P.load(text,ime));
});
