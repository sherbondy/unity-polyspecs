import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play,pkg} from '../tools/runtime.mjs';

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
