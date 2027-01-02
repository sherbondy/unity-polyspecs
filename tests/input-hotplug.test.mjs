import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function surface(name,managed=true,className=name){
    const type='Game.'+className;
    const input=[{type:'action',kind:0,name:'Stretch',bindings:[{path:'<'+name+'>/pinchGap'}]}];
    const scene=polyScene({v:1,dt:.02,nodes:[{id:1,enableActions:[0]}],
        types:{$deviceClasses:managed?{[type]:{name:className}}:{}},input,inputSettings:{},
        inputLayouts:[['InputDevice',''],['Axis',''],['Button','Axis']],inputPaths:{$items:{}},
        inputLibrary:{layouts:{},items:[]},inputEvents:{platform:11,commands:{},payloads:{}},
        buffers:true,int64:true,inputValues:true,inputProcessors:true,valueContracts:true,bindingDetails:true},[],{});
    const call=(t,k,x,args=[],g)=>scene.actions.call('InputSystem.'+t,k,x,args,g);
    const system=(k,...args)=>call('InputSystem',k,null,args);
    const a=scene.actions.at(0),bound=()=>call('InputAction','get_controls',a);
    const value=()=>call('InputAction','ReadValue',a,[],'System.Single');
    function mount(label){
        if(!label)system('RegisterLayout',JSON.stringify({name,type,format:'PCHG',controls:[
            {layout:'Axis',name:'pinchGap',offset:0,format:'FLT'}]}));
        return system('AddDevice',name,label);
    }
    function send(d,v){
        const c=call('InputControl','GetChildControl',d,['pinchGap']);
        call('InputSystem','QueueDeltaStateEvent',null,[c,v,-1],'System.Single');
        system('Update');
        return c;
    }
    return {scene,system,bound,mount,send,value,a};
}

test('An installed gesture device owns the action through enable, unpair and restore',()=>{
    const {system,bound,mount,send,value,a}=surface('TouchscreenGestureInputController');
    assert.equal(bound().length,0,'no controller before its loader runs');
    const d=mount();
    const first=send(d,.25);
    assert.deepEqual(Array.from(bound(),c=>c===first),[true]);
    assert.equal(value(),.25);
    system('RemoveDevice',d);
    system('Update');
    assert.equal(bound().length,0,'no synthetic controller after loader teardown');
    assert.notEqual(a.activeControl,first);
    assert.equal(value(),0);
    system('AddDevice',d);
    assert.equal(send(d,.75),first);
    assert.equal(value(),.75);
    assert.equal(bound().length,1);
});

test('Two instances of an authored layout resolve independently',()=>{
    const {system,bound,mount,send,value}=surface('SurfacePressure');
    assert.equal(bound().length,0);
    const left=mount(),right=mount('second panel');
    const a=send(left,.25),b=send(right,.875);
    assert.deepEqual(Array.from(bound(),c=>c===a?1:c===b?2:0),[1,2]);
    assert.equal(value(),.875);
    system('RemoveDevice',right);
    send(left,.5);
    assert.deepEqual(Array.from(bound(),c=>c===a),[true]);
    assert.equal(value(),.5);
    system('RemoveDevice',left);
    assert.equal(bound().length,0);
});

test('A standalone gesture binding with no device provider still accepts panel input',()=>{
    const {scene,bound,value}=surface('TouchscreenGestureInputController',false);
    assert.equal(bound().length,1);
    scene.contacts.sample(1,.25,.5,true);
    scene.contacts.sample(2,.75,.5,true);
    scene.tick(.02);
    scene.tick(.02);
    assert.equal(value(),scene.screen.width*.5);
});

test('A managed class registered under a different layout name keeps the live device boundary',()=>{
    const {system,bound,mount,send,value,scene}=surface('TouchscreenGestureInputController',true,'CustomGestures');
    const device=mount();
    send(device,.875);
    assert.equal(value(),.875);
    system('RemoveDevice',device);
    scene.contacts.sample(1,.125,.5,true);
    scene.contacts.sample(2,.5,.5,true);
    scene.tick(.02);
    scene.tick(.02);
    assert.equal(bound().length,0);
    assert.equal(value(),0);
});
