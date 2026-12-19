import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';
const sys='InputSystem.InputSystem',game='InputSystem.Gamepad',dual='InputSystem.DualShock.DualShockGamepad';
const catalog=[['InputDevice',''],['Gamepad','InputDevice'],['DualShockGamepad','Gamepad'],
    ['DualSenseGamepadHID','DualShockGamepad'],['XInputController','Gamepad'],['Mouse','Pointer'],['Pointer','InputDevice']];
function rig(){
    const lamps=[],motors=[],events=[];
    const s=polyScene({v:1,inputLayouts:catalog,input:[{type:'action',kind:0,bindings:[{path:'<DualShockGamepad>/buttonSouth'}]}],
        nodes:[],bindingDetails:true,guids:true,valueContracts:true},[],{
            lightBar:x=>lamps.push(x),rumble:(...args)=>motors.push(args)
        });
    const call=(type,name,x,...args)=>s.actions.call(type,name,x,args);
    const api=(name,...args)=>call(sys,name,null,...args);
    const press=(layout,state={})=>{
        s.actions.setGamepad(layout&&{layout,...state});s.tick(.02);
    };
    const broadcast=s.broadcast;
    s.broadcast=(fn,args)=>typeof fn==='function'?fn(...args):broadcast(fn,args);
    api('add_onDeviceChange',(pad,kind)=>events.push([pad.layout,kind]));
    return {s,lamps,motors,events,api,call,press};
}
test('Layout queries preserve the registration order, immediate parent and transitive case-insensitive lookup',()=>{
    const {api}=rig();
    assert.deepEqual(Array.from(api('ListLayouts')),catalog.map(([k])=>k));
    assert.deepEqual(Array.from(api('ListLayoutsBasedOn','GAMEpad')),['DualShockGamepad','DualSenseGamepadHID','XInputController']);
    assert.equal(api('IsFirstLayoutBasedOnSecond','dualsenseGamepadHID','gamepad'),1);
    assert.equal(api('IsFirstLayoutBasedOnSecond','custom','CUSTOM'),1);
    assert.equal(api('IsFirstLayoutBasedOnSecond','__proto__','Gamepad'),0);
    assert.equal(api('GetNameOfBaseLayout','dualsenseGamepadHID'),'DualShockGamepad');
    assert.equal(api('GetNameOfBaseLayout','InputDevice'),null);
    assert.throws(()=>api('ListLayoutsBasedOn',null),e=>e.$type==='System.ArgumentNullException');
    assert.throws(()=>api('IsFirstLayoutBasedOnSecond','Mouse',''),e=>e.$type==='System.ArgumentNullException');
});
test('A gamepad family swap removes the old device and refreshes inherited controls, typed actions and haptics',()=>{
    const {s,call,api,lamps,motors,press,events}=rig();
    const action=s.actions.at(0),current=t=>call(t,'get_current',null);
    call('InputSystem.InputAction','Enable',action);
    assert.equal(current(dual),null);
    press('XInputController',{buttonSouth:1});
    assert.equal(current(dual),null);
    assert.equal(current(game).layout,'XInputController');
    assert.equal(action.value,0);
    press('dualsensegamepadhid',{leftShoulder:1,rightTrigger:.8,buttonSouth:1});
    const p=current(dual);
    assert.equal(p.layout,'DualSenseGamepadHID');
    assert.equal(p,current(game));
    assert.equal(s.actions.call(sys,'GetDevice',null,[],dual),p);
    assert.equal(s.actions.matches(p,game),true);
    assert.ok(s.actions.bindings.supports('<Gamepad>',p));
    assert.ok(s.actions.bindings.supports('<DualShockGamepad>',p));
    assert.ok(!s.actions.bindings.supports('<Pointer>',p));
    assert.equal(action.value,1);
    assert.equal(call(dual,'get_L1',p),call(game,'get_leftShoulder',p));
    assert.equal(call(dual,'get_R2',p),call(game,'get_rightTrigger',p));
    assert.equal(call(dual,'get_optionsButton',p),call(game,'get_startButton',p));
    assert.equal(call(dual,'get_shareButton',p),call(game,'get_selectButton',p));
    const right=call(dual,'get_R2',p);
    assert.equal(call('InputSystem.InputControl','get_device',right),p);
    assert.equal(call('InputSystem.InputControl','ReadValue',right),.8);
    call(dual,'SetLightBarColor',p,{r:.1,g:.2,b:.4,a:1});
    assert.equal(lamps[0].b,.4);
    call(game,'SetMotorSpeeds',p,.5,.25);
    assert.deepEqual(motors.at(-1),[.5,.25,.35]);
    press(null);
    assert.equal(current(game),null);
    assert.equal(action.value,0);
    assert.deepEqual(events,[['XInputController',0],['XInputController',1],['DualSenseGamepadHID',0],['DualSenseGamepadHID',1]]);
    assert.equal(api('get_devices').some(d=>d.device==='gamepad'),false);
    press('unregistered');
    assert.equal(current(game).layout,'Gamepad');
});
