import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play,pkg,loadExample,polyScene} from '../tools/runtime.mjs';

const bluetooth=runInNewContext(readFileSync(pkg+'/Runtime~/bluetooth.js','utf8')+'\npolyBluetooth');
function fixture(){
    const calls=[],callbacks=[],log=[];
    const event=()=>{const set=new Set();callbacks.push(set);return {add:f=>set.add(f),remove:f=>set.delete(f),send:e=>set.forEach(f=>f(e))}};
    const session={onControllerConnected:event(),onControllerDisconnected:event(),onButtonEvent:event(),
        onAnalogStickEvent:event(),onAnalogTriggerEvent:event(),getConnectedControllers:()=>[],rumble:x=>calls.push({...x})};
    const g={createController:()=>session,Button:{South:1,LeftTrigger:2,DpadUp:3,DpadRight:4,LeftBumper:5},
        ControllerCapability:{AnalogTriggers:7},ButtonEventType:{Pressed:1},Side:{Left:0},RumbleOptions:class {}};
    const pad=bluetooth(msg=>log.push(msg),()=>g);
    const {state:s,tick,script}=play('../Validation/Fixtures/inputs');
    script('InputProbe').trace=0;s.adapter.rumble=pad.rumble;
    const next=()=>{pad.tick(s.actions);tick(1)};
    const connect=(id,analogs=false)=>session.onControllerConnected.send({controller:{id,hasCapability:k=>k===7&&analogs}});
    const press=(id,button,eventType=1)=>session.onButtonEvent.send({controllerId:id,button,eventType});
    const read=key=>{
        const pad=s.call('InputSystem.Gamepad','get_current',null,[]);
        const control=s.call('InputSystem.Gamepad','get_'+key,pad,[]);
        return s.actions.call('InputSystem.InputControl','ReadValue',control,[]);
    };
    return {calls,callbacks,pad,session,s,next,connect,press,read,log};
}
test('GameControllerSession preserves one controller, normalizes diagonals and releases on disconnect',()=>{
    const {session,pad,connect,press,next,read,callbacks,log,s}=fixture();
    assert.deepEqual(log,['Gamepad session ready | 0 connected']);
    assert(!pad.connected());
    connect(0,true);connect(5);assert(pad.connected());
    press(5,1);press(0,2);press(0,3);press(0,4);press(0,5);
    session.onAnalogTriggerEvent.send({controllerId:0,side:0,value:.63});
    session.onAnalogStickEvent.send({controllerId:0,side:1,value:{x:1.1,y:-.47}});
    next();assert.equal(read('buttonSouth'),0);assert.equal(read('leftTrigger'),.63);
    assert.equal(read('leftShoulder'),1);assert.equal(read('dpad').x,Math.SQRT1_2);
    // The device clamps x to one before the stick's radial processor.
    const radius=Math.hypot(1,.47);
    assert.ok(Math.abs(read('rightStick').x-1/radius)<1e-6);
    assert.ok(Math.abs(read('rightStick').y+.47/radius)<1e-6);
    const game=s.call('InputSystem.Gamepad','get_current',null,[]);
    const stick=s.call('InputSystem.Gamepad','get_rightStick',game,[]);
    const raw=s.actions.call('InputSystem.InputControl`1','ReadUnprocessedValue',stick,[]);
    assert.equal(raw.x,1);assert.equal(raw.y,-.47);
    press(0,1);press(0,3,0);next();assert.equal(read('buttonSouth'),1);assert.equal(read('dpad').x,1);
    session.onControllerDisconnected.send({controllerId:0});next();assert.equal(read('buttonSouth'),0);
    press(5,2);next();assert.equal(read('leftTrigger'),1);
    const devices=()=>s.actions.call('InputSystem.InputSystem','get_devices',null,[]).map(d=>d.layout);
    assert(devices().includes('Gamepad'));
    pad.pause(true);press(5,1);pad.pause(false);next();
    assert.equal(read('leftTrigger'),0);assert.equal(read('buttonSouth'),0);
    session.onControllerDisconnected.send({controllerId:5});next();assert(!pad.connected());assert(!devices().includes('Gamepad'));
    pad.close();assert(callbacks.every(set=>set.size===0));
});
test('gamepad haptics fail closed when unavailable, bound requests and stop motors on pause',()=>{
    const {calls,pad,connect,next,s}=fixture();
    assert.equal(pad.rumble(1,1,1),false);
    connect(2);next();
    assert(pad.rumble(5,-1,8));assert.deepEqual(calls[0],{controllerId:2,lowFrequencyIntensity:1,highFrequencyIntensity:0,durationSec:5});
    const gamepad=s.call('InputSystem.Gamepad','get_current',null,[]);
    const act=(name,...args)=>s.call('InputSystem.Gamepad',name,gamepad,args);
    act('SetMotorSpeeds',.2,.6);assert.equal(calls.at(-1).highFrequencyIntensity,.6);
    act('PauseHaptics');assert.equal(calls.at(-1).durationSec,0);
    act('ResumeHaptics');assert.equal(calls.at(-1).lowFrequencyIntensity,.2);
    act('ResetHaptics');assert.equal(calls.at(-1).durationSec,0);
    pad.pause(true);assert(!pad.rumble(1,1,.1));pad.close();
    const log=[],noPad=bluetooth(msg=>log.push(msg),()=>{throw Error('unsupported')});
    assert(!noPad.connected());assert.equal(log.length,1);
});

test('the Simulator never loads the native module, even when emulating SPECS',()=>{
    let calls=0;
    const source=readFileSync(pkg+'/Runtime~/bluetooth.js','utf8')+'\npolyBluetooth';
    for(const [editor,specs] of [[true,true],[false,false],[true,false]]){
        const log=[];
        const open=runInNewContext(source,{global:{deviceInfoSystem:{isEditor:()=>editor,isSpectacles:()=>specs}},require:()=>{calls++}});
        assert.equal(open(s=>log.push(s)),null);assert.match(log[0],/simulation/);
    }
    assert.equal(calls,0);
});

function controllerRig(options={}){
    const game='InputSystem.Gamepad',system='InputSystem.InputSystem',input='InputSystem.InputControl';
    const subscriptions=new Set(),messages=[],rumble=[];
    const event=()=>({
        add:f=>subscriptions.add(f),remove:f=>subscriptions.delete(f),
        emit:null
    });
    const native={getConnectedControllers:()=>options.initial||[],rumble:args=>rumble.push({...args})};
    for(const k of ['ControllerConnected','ControllerDisconnected','ButtonEvent','AnalogTriggerEvent','AnalogStickEvent','MotionEvent','TouchpadEvent']){
        const binding=native['on'+k]=event();
        binding.add=fn=>{binding.emit=fn;subscriptions.add(fn)};
    }
    const sdk={createController:()=>native,Button:{South:1,East:2,DpadLeft:3,DpadUp:4,Start:5,LeftTrigger:6},
        ControllerCapability:{AnalogTriggers:1,Motion:2,Touchpad:4},ButtonEventType:{Pressed:1},Side:{Left:0},
        ControllerType:{PS4:4,PS5:5,XboxOne:6,NintendoSwitchPro:7,PS3:3},TouchState:{Began:0,Moved:1,Ended:2,Cancelled:3},
        RumbleOptions:class {}};
    const pad=bluetooth(x=>messages.push(x),()=>sdk);
    const {inputLayouts,inputPaths,inputSettings}=loadExample('hand-lab').doc;
    if(options.background!=null)inputSettings.backgroundBehavior=options.background;
    const s=polyScene({v:1,nodes:[],types:{},viewportWidth:1200,aspect:1.5,inputLayouts,inputPaths,inputSettings,
        input:[{type:'action',name:'Join',kind:1,bindings:[{path:'<Gamepad>/buttonSouth'}]}],
        gameControllers:{motion:!!options.motion,touchpad:!!options.touchpad},
        buffers:true,int64:true,valueContracts:true,inputEvents:{platform:11},inputUsers:true,bindingDetails:true,...options.scene},[],
        {rumble:pad.rumble,controllers:pad});
    const call=(type,name,x,...args)=>s.call(type,name,x,args);
    const api=(method,...args)=>call(system,method,null,...args);
    const devices=()=>call(game,'get_all',null);
    const current=()=>call(game,'get_current',null);
    const value=(d,k)=>call(input,'ReadValue',call(input,'get_Item',d,k));
    const step=()=>{pad.tick(s.actions||s.legacy);s.tick(1/60)};
    const connect=(id,type,flags=1)=>native.onControllerConnected.emit({controller:{id,type,name:'Pad '+id,hasCapability:k=>!!(flags&k)}});
    const leave=id=>native.onControllerDisconnected.emit({controllerId:id});
    const press=(controllerId,button,eventType=1,timestamp)=>native.onButtonEvent.emit({controllerId,button,eventType,timestamp});
    const changes=[];
    if(s.actions)api('add_onDeviceChange',{$nativeDelegate:(d,k)=>changes.push([d.deviceId,k])});
    return {s,pad,call,devices,api,value,current,changes,connect,leave,press,native,step,game,input,rumble,subscriptions};
}
test('Two controller IDs keep their own short button edges, sticks, triggers, rumble and reconnection identity',()=>{
    const {s,pad,call,devices,api,value,current,changes,connect,leave,press,native,step,game,rumble,subscriptions}=controllerRig();
    const events=[];
    s.actions.events.listen((e,d)=>{if(d.device==='gamepad')events.push([d.controllerId,e.time])},true);
    connect(0);connect(7,6);step();
    const [a,b]=devices();
    assert.equal(devices().length,2);
    assert.ok(a!==b&&a.deviceId!==b.deviceId);
    assert.equal(b.layout,'XInputController');
    const action=s.actions.at(0);
    call('InputSystem.InputAction','Enable',action);
    step();step();
    press(0,1,1,130);press(0,1,0,132);
    native.onAnalogStickEvent.emit({controllerId:7,side:1,value:{x:1,y:0},timestamp:135});
    native.onAnalogTriggerEvent.emit({controllerId:7,side:0,value:.375,timestamp:136});
    step();
    assert.deepEqual(events.map(x=>x[0]),[0,0,7,7]);
    assert.ok(Math.abs(events[1][1]-events[0][1]-.002)<1e-6);
    assert.equal(value(a,'buttonSouth'),0);
    assert.ok(call('InputSystem.InputAction','WasPressedThisFrame',action));
    assert.ok(call('InputSystem.InputAction','WasReleasedThisFrame',action));
    assert.equal(value(b,'rightStick').x,1);assert.equal(value(a,'rightStick').x,0);
    assert.equal(value(b,'leftTrigger'),.375);assert.equal(value(a,'leftTrigger'),0);
    assert.ok(current()===b);
    press(0,2);step();assert.ok(current()===a);
    assert.equal(value(a,'buttonEast'),1);assert.equal(value(b,'buttonEast'),0);
    call(game,'SetMotorSpeeds',a,.5,.75);call(game,'SetMotorSpeeds',b,.1,.4);
    call(game,'PauseHaptics',a);
    assert.deepEqual(rumble.slice(-3).map(r=>[r.controllerId,r.durationSec]),[[0,.35],[7,.35],[0,0]]);
    const count=rumble.length;
    const virtual=api('AddDevice','Gamepad');
    call(game,'SetMotorSpeeds',virtual,1,1);
    api('RemoveDevice',virtual);
    assert.equal(rumble.length,count);
    leave(0);step();
    assert.ok(devices().length===1&&devices()[0]===b);
    assert.equal(value(a,'buttonEast'),0);
    assert.ok(api('get_disconnectedDevices')[0]===a);
    connect(0);step();
    assert.ok(devices().includes(a));
    assert.equal(value(a,'buttonEast'),0);
    assert.deepEqual(changes.filter(([id])=>id===a.deviceId).map(([,k])=>k),[0,1,2,0,3]);
    leave(0);step();api('FlushDisconnectedDevices');
    assert.equal(api('get_disconnectedDevices').length,0);
    connect(0);step();assert.ok(!devices().includes(a));
    pad.close();assert.equal(subscriptions.size,0);
});
test('Optional controller motion and independent touchpads route through normal sensor and touch input devices',()=>{
    for(const enabled of [false,true]){
        const {native,connect,api,call,value,step,leave,pad,devices}=controllerRig({motion:enabled,touchpad:enabled});
        connect(0,6,7);connect(1,6,7);step();
        const extra=name=>api('get_devices').filter(d=>d.controllerId!=null&&d.layout===name);
        const touch=(controllerId,state,x,y,id=0)=>native.onTouchpadEvent.emit({controllerId,touches:[{id,state,normalizedPosition:{x,y}}]});
        native.onMotionEvent.emit({controllerId:1,gyroscope:{x:1,y:-.5,z:.25},accelerometer:{x:0,y:9.80665,z:0}});
        touch(1,0,.25,.25);touch(0,0,.75,.75);step();
        assert.equal(devices().length,2);
        if(!enabled){
            assert.equal(extra('Gyroscope').length+extra('Accelerometer').length+extra('Touchscreen').length,0);
            pad.close();continue;
        }
        const [left,right]=extra('Touchscreen'),[ga,gb]=extra('Gyroscope');
        assert.equal(value(ga,'angularVelocity').x,0);
        assert.equal(value(gb,'angularVelocity').x,1);
        assert.equal(value(gb,'angularVelocity').y,-.5);
        assert.equal(value(extra('Accelerometer')[1],'acceleration').y,-1);
        assert.equal(value(left,'position').x,900);
        assert.equal(value(right,'position').x,300);
        assert.equal(value(right,'position').y,600);
        assert.equal(value(left,'press'),1);
        touch(1,1,.5,.5);touch(0,3,.75,.75);step();
        assert.equal(value(left,'press'),0);
        assert.equal(value(right,'position').x,600);
        assert.ok(call('InputSystem.Gyroscope','get_current',null)===gb);
        leave(1);step();assert.equal(extra('Touchscreen').length,1);
        assert.ok(!extra('Gyroscope').includes(gb));
        assert.equal(value(right,'press'),0);
        pad.close();
    }
});
test('Packed controller states distinguish hats, button bits, byte triggers and signed stick axes',()=>{
    for(const kind of [3,4,5,7]){
        const {connect,value,current,native,step,press,call,game,pad}=controllerRig();
        connect(9,kind);step();
        const gamepad=current();
        assert.equal(gamepad.layout,({3:'DualShock3GamepadHID',4:'DualShock4GamepadHID',5:'DualSenseGamepadHID',7:'SwitchProControllerHID'})[kind]);
        assert.equal(value(gamepad,'dpad').y,0);
        assert.equal(value(gamepad,'leftStick').x,0);
        press(9,3);press(9,4);press(9,1);press(9,5);
        native.onAnalogStickEvent.emit({controllerId:9,side:0,value:{x:1,y:-1}});
        native.onAnalogTriggerEvent.emit({controllerId:9,side:0,value:.375});step();
        const axes=value(gamepad,'leftStick');
        assert.ok(Math.abs(axes.x-Math.SQRT1_2)<.01&&Math.abs(axes.y+Math.SQRT1_2)<.01);
        assert.equal(value(gamepad,'buttonSouth'),1);
        // InputSystem.DpadControl uses the single-precision
        // diagonal literal rather than a normalized stick.
        const diagonal=Math.fround(.707107);
        assert.equal(value(gamepad,'dpad/x'),-diagonal);
        assert.equal(value(gamepad,'dpad/up'),1);
        assert.equal(value(gamepad,'dpad').y,diagonal);
        assert.equal(value(gamepad,'start'),1);
        assert.equal(value(gamepad,'leftTrigger'),kind===7?1:96/255);
        press(9,4,0);press(9,3,0);press(9,5,0);step();
        assert.equal(value(gamepad,'dpad/up'),0);
        assert.equal(value(gamepad,'dpad').y,0);
        assert.ok(call(game,'get_leftStick',gamepad));
        pad.pause(true);pad.pause(false);step();
        assert.equal(value(gamepad,'buttonSouth'),0);assert.equal(Math.abs(value(gamepad,'leftStick').y),0);
        pad.close();
    }
});
test('PlayerInputManager assigns hot-plugged controllers independently and returns a lost device to its owner',()=>{
    for(const behavior of [0,1]){
        const playerManager={behavior,mode:3,action:{$action:5},split:true,prefab:{$id:2,kind:'GameObject'}};
        const scene={players:true,playerManager:true,collections:true,
            input:[{type:'asset',name:'Actions',maps:[1]},{type:'map',name:'Play',actions:[2,3]},
                {type:'action',map:1,name:'Join',guid:'join',kind:1,bindings:[{path:'<Gamepad>/buttonSouth'}]},
                {type:'action',map:1,name:'Fire',guid:'fire',kind:1,bindings:[{path:'<Gamepad>/buttonEast'}]},
                {type:'reference',action:2},{type:'property',action:2,reference:4}],
            nodes:[{id:1,playerManager},{id:2,prefab:true,name:'Player',player:{enabled:true,asset:0,
                defaultMap:'Play',camera:{$id:3,kind:'Camera'},notifications:3}},
                {id:3,prefab:true,parent:2,camera:true,projection:{}}]};
        const {s,pad,call,devices,api,connect,leave,press,step}=controllerRig({scene});
        const control=s.map[1].playerManager,joined=[],changes=[];
        const player=(p,name,...args)=>call('InputSystem.PlayerInput',name,p,...args);
        call(control.$type,'add_onPlayerJoined',control,{$nativeDelegate:p=>joined.push(p)});
        const join=id=>{press(id,1);step();press(id,1,0);step()};
        const owners=()=>joined.map(p=>Array.from(player(p,'get_devices'),d=>d.controllerId));
        const fire=()=>joined.map(p=>call('InputSystem.InputAction','IsPressed',p.asset.maps[0].actions[1]));
        connect(9,5);step();join(9);
        assert.deepEqual(owners(),[[9]]);
        connect(42,6);step();
        assert.deepEqual(owners(),[[9]]);
        join(42);
        assert.deepEqual(owners(),[[9],[42]]);
        const [p,q]=joined;
        for(const who of joined){
            for(const event of ['Lost','Regained'])player(who,'add_onDevice'+event,{$nativeDelegate:which=>changes.push([which.playerIndex,event])});
        }
        const a=devices()[0];
        assert.ok(player(null,'FindFirstPairedToDevice',a)===p);
        press(9,2);step();assert.deepEqual(fire(),[1,0]);
        press(42,2);step();assert.deepEqual(fire(),[1,1]);
        leave(9);step();assert.deepEqual(owners(),[[],[42]]);
        assert.deepEqual(fire(),[0,1]);
        connect(9,5);step();assert.deepEqual(owners(),[[9],[42]]);
        assert.deepEqual(fire(),[0,1]);
        assert.ok(devices().includes(a));
        leave(42);connect(42,6);step();
        assert.deepEqual(owners(),[[9],[42]]);
        assert.deepEqual(changes,[[0,'Lost'],[0,'Regained'],[1,'Lost'],[1,'Regained']]);
        assert.deepEqual(fire(),[0,0]);
        assert.equal(api('get_disconnectedDevices').length,0);
        pad.close();
    }
});
test('Existing controllers are present before the first frame and keep independent legacy joystick slots',()=>{
    for(const classic of [false,true]){
        const axes=[{name:'Axis2',type:2,joy:2,axis:0,dead:.01},
            {name:'Fire2',type:0,positive:['joystick 2 button 1'],negative:[],sensitivity:3,gravity:2,snap:true}];
        const scene={inputManager:{axes,names:['Axis2','Fire2'],keys:[]}};
        if(classic)Object.assign(scene,{input:undefined,inputEvents:undefined,gameControllers:undefined});
        const initial=[{id:2,name:'Red',type:5},{id:3,name:'Blue',type:6}];
        const {native,call,devices,step,press,connect,leave,pad}=controllerRig({scene,initial});
        const read=(method,...args)=>call('Input',method,null,...args);
        const names=()=>Array.from(read('GetJoystickNames'));
        assert.deepEqual(names(),['Red','Blue']);
        if(!classic)assert.deepEqual(Array.from(devices(),d=>d.controllerId),[2,3]);
        press(3,2);native.onAnalogStickEvent.emit({controllerId:3,side:0,value:{x:.5,y:1}});
        step();
        assert.equal(read('GetButtonDown','Fire2'),1);
        assert.equal(read('GetAxisRaw','Axis2'),.5);
        leave(2);step();
        assert.deepEqual(names(),['','Blue']);
        assert.equal(read('GetButton','Fire2'),1);
        connect(4,4);step();
        assert.deepEqual(names(),['Pad 4','Blue']);
        leave(3);step();
        assert.deepEqual(names(),['Pad 4']);
        assert.equal(read('GetButtonUp','Fire2'),1);
        assert.equal(read('GetAxisRaw','Axis2'),0);
        pad.close();
    }
});
test('Focus loss clears both fingers, controller motion and held buttons, even if background events are allowed',()=>{
    for(const background of [0,2]){
        const {native,s,connect,api,call,value,step,leave,pad,press,current}=controllerRig({motion:true,touchpad:true,background});
        connect(6,5,7);step();
        const extra=name=>api('get_devices').find(d=>d.controllerId===6&&d.layout===name);
        const touch=(state,...ids)=>native.onTouchpadEvent.emit({controllerId:6,touches:ids.map(id=>({id,state,normalizedPosition:{x:.5,y:.25}}))});
        const spin=extra('Gyroscope'),panel=extra('Touchscreen'),gamepad=current();
        native.onMotionEvent.emit({controllerId:6,gyroscope:{x:1,y:0,z:0},accelerometer:{x:0,y:0,z:0}});
        touch(0,7,8);press(6,2);step();
        assert.equal(value(spin,'angularVelocity').x,1);
        assert.equal(value(panel,'touch0/press'),1);
        assert.equal(value(panel,'touch1/press'),1);
        assert.equal(value(gamepad,'buttonEast'),1);
        pad.pause(true);s.pause(true);touch(1,7,8);press(6,2);
        pad.pause(false);s.pause(false);step();step();
        assert.equal(value(panel,'press'),0);
        assert.equal(value(panel,'touch0/press'),0);
        assert.equal(value(panel,'touch1/press'),0);
        assert.equal(value(spin,'angularVelocity').x,0);
        assert.equal(value(gamepad,'buttonEast'),0);
        touch(0,7,8);step();
        assert.equal(value(panel,'touch0/press'),1);
        assert.equal(value(panel,'touch1/press'),1);
        touch(2,7);touch(3,8);step();step();
        assert.equal(value(panel,'press'),0);
        leave(6);step();
        pad.close();
    }
});
test('Changing the gamepad set keeps held controls, pending holds and pass-through history on a different pad',()=>{
    const scene={input:[
        {type:'action',name:'Hold',kind:1,interaction:'hold(duration=0.1)',bindings:[{path:'<Gamepad>/buttonSouth'}]},
        {type:'action',name:'Fire',kind:1,bindings:[{path:'<Gamepad>/buttonSouth'}]},
        {type:'action',name:'Report',kind:2,bindings:[{path:'<Gamepad>/buttonSouth'}]}]};
    const {s,pad,call,devices,api,connect,leave,press,step}=controllerRig({scene});
    const acts=[0,1,2].map(i=>s.actions.at(i));
    const action=(a,k,...args)=>call('InputSystem.InputAction',k,a,...args);
    const signals=[[],[],[]],timing=[];
    connect(8,5);step();
    for(const [i,a] of acts.entries()){
        for(const name of ['started','performed','canceled'])
            action(a,'add_'+name,{$nativeDelegate:ctx=>{signals[i].push(name);if(!i)timing.push([ctx.startTime,ctx.time])}});
        action(a,'Enable');
    }
    const [hold,fire]=acts;
    step();press(8,1);step();step();
    assert.ok(action(fire,'IsPressed'));
    assert.equal(action(hold,'get_phase'),2);
    const source=action(hold,'get_activeControl');
    connect(12,6);step();
    assert.equal(action(hold,'get_phase'),2);
    assert.ok(action(hold,'get_activeControl')===source);
    // The Input System restores the driving control and phase across
    // partial re-resolution, without restoring TriggerState.isPressed.
    assert.equal(action(fire,'IsPressed'),0);
    assert.ok(action(fire,'get_activeControl')===source);
    assert.equal(action(fire,'get_phase'),3);
    assert.equal(action(fire,'get_controls').length,2);
    leave(12);step();step();
    assert.equal(action(fire,'get_controls').length,1);
    assert.equal(action(hold,'get_phase'),2);
    step();step();step();
    assert.deepEqual(signals[0],['started','performed']);
    assert.ok(timing[1][0]===timing[0][0]);
    const elapsed=timing[1][1]-timing[0][0];
    assert.ok(elapsed>=.1-1e-6&&elapsed<=.1+1/60+1e-6);
    assert.deepEqual(signals[1],['started','performed']);
    assert.deepEqual(signals[2],['performed']);
    leave(8);step();
    assert.equal(action(fire,'IsPressed'),0);
    assert.equal(signals[0].at(-1),'canceled');
    assert.equal(signals[1].at(-1),'canceled');
    pad.close();
});
