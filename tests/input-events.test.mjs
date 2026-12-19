import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';
const key='InputSystem.Keyboard',low='InputSystem.LowLevel.',sys='InputSystem.InputSystem',inp='InputSystem.InputControl',tt=low+'InputEventTrace';
function lab(payloads=null,methods=[]){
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
    const s=polyScene({v:1,inputLayouts:[['Keyboard',''],['Key','Button'],['Button','Axis']],inputPaths,
        input:[{type:'action',name:'run',kind:1,bindings:[{path:'<Keyboard>{Player}/a'}]}],nodes:[],
        types:{$dispatch:[{Watcher:0},{Watcher:1},{Watcher:2}]},buffers:true,inputEvents:{payloads,platform:11,observer:0,monitors:[1,2]},int64:true,keyNames:{1:'Space',15:'A',16:'B'},valueContracts:true,bindingDetails:true},[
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
