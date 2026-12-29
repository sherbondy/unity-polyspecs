import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function rig(){
    const s=polyScene({v:1,dt:.02,nodes:[],types:{},input:[],inputSettings:{},
        inputLayouts:[['InputDevice',''],['Axis',''],['Button','Axis'],['Vector2','']],
        inputPaths:{$items:{}},inputLibrary:{layouts:{},items:[]},inputEvents:{platform:11},
        buffers:true,int64:true,inputValues:true,inputProcessors:true,valueContracts:true,bindingDetails:true},[],{});
    const call=(t,k,x,args=[],g)=>s.actions.call('InputSystem.'+t,k,x,args,g);
    const system=(k,...args)=>call('InputSystem',k,null,args);
    const register=(name,controls,opts={})=>system('RegisterLayout',JSON.stringify({name,controls,...opts}));
    const child=(d,name)=>call('InputControl','GetChildControl',d,[name]);
    const sample=(x,raw=false)=>call('InputControl','Read'+(raw?'Unprocessed':'')+'Value',x,[],'System.Single');
    const update=(x,v)=>{call('InputSystem','QueueDeltaStateEvent',null,[x,v,-1],'System.Single');system('Update')};
    return {call,system,register,child,sample,update};
}

const axis=(name,offset,extra)=>({layout:'Axis',name,offset,format:'FLT',...extra});

test('layout parameters, raw reads, control processors and soft vs hard resets',()=>{
    const {register,system,sample,child,update}=rig();
    register('Flight',[axis('trim',0,{defaultState:.125,parameters:'scale,scaleFactor=2',
        processors:'scale(factor=3),invert',dontReset:true}),axis('rudder',4,{defaultState:-.125})],{format:'FLYT'});
    const a=system('AddDevice','flight'),b=system('AddDevice','Flight');
    const trim=child(a,'trim'),rudder=child(a,'rudder');
    assert.equal(sample(trim,true),.25);
    assert.equal(sample(trim),-.75);
    assert.equal(sample(rudder),-.125);
    update(trim,.25);update(rudder,.5);
    assert.equal(sample(rudder),.5);
    assert.equal(sample(trim),-1.5);
    assert.equal(sample(child(b,'trim')),-.75);
    system('ResetDevice',a,false);
    assert.equal(sample(trim),-1.5);
    assert.equal(sample(rudder),-.125);
    system('ResetDevice',a,true);
    assert.equal(sample(trim),-.75);
    system('RemoveLayout','FLIGHT');
    assert.equal(system('GetDeviceById',a.deviceId),null);
    assert.equal(system('GetDeviceById',b.deviceId),null);
    assert.equal(system('LoadLayout','flight'),null);
});

test('normalization has separate slopes above and below an asymmetric center',()=>{
    const {register,system,sample,child,update}=rig();
    register('Throttle',[axis('pull',0,{parameters:'normalize,normalizeMin=-2,normalizeMax=4,normalizeZero=2,clamp=1,clampMin=-2,clampMax=4'}),
        axis('push',4,{processors:'normalize(min=-2,max=4,zero=2)'})],{format:'THRU'});
    const d=system('AddDevice','Throttle'),pull=child(d,'pull'),push=child(d,'push');
    for(const [input,expect] of [[-2,-1],[0,-.5],[2,0],[3,.5],[4,1],[5,1.5]]){
        update(pull,input);update(push,input);
        assert.equal(sample(pull,true),Math.min(expect,1));
        assert.equal(sample(push,true),input);
        assert.equal(sample(push),expect);
    }
});

test('description rules use the interface, product and nested capability, and reject an invalid pattern',()=>{
    const {register,system,call}=rig();
    register('Rail',[axis('slider',0)],{format:'RAIL'});
    const match=(op,x,...args)=>call('Layouts.InputDeviceMatcher',op,x,args);
    const d={$type:'InputSystem.Layouts.InputDeviceDescription',interfaceName:'USB',product:'Control 42',
        capabilities:'{"channels":[{"range":128},{"range":512}]}'};
    let m=match('WithInterface',{},'USB',false);
    m=match('WithProduct',m,'^Control [0-9]+$',true);
    m=match('WithCapability',m,'channels[]/range',512);
    system('RegisterLayoutMatcher','Rail',m);
    assert.equal(system('TryFindMatchingLayout',d),'Rail');
    assert.equal(system('TryFindMatchingLayout',{...d,capabilities:'{'}),null);
    assert.equal(system('TryFindMatchingLayout',{...d,product:'Control Ab'}),null);
    assert.throws(()=>match('WithProduct',m,'[',true));
    const a=system('AddDevice',d);
    d.product='Separate';
    assert.equal(call('InputDevice','get_description',a).product,'Control 42');
    assert.equal(system('RemoveLayout','Rail'),undefined);
    assert.equal(system('TryFindMatchingLayout',{...d,product:'Control 42'}),null);
});

test('rejected layout registrations and state sizes never add a half-built device',()=>{
    const {register,system}=rig();
    register('Base',[axis('x',0)],{format:'DATA'});
    register('Child',[axis('y',4)],{extend:'Base'});
    assert.throws(()=>register('Base',[],{extend:'Child'}));
    assert.equal(system('IsFirstLayoutBasedOnSecond','Child','Base'),1);
    const first=system('AddDevice','Child');
    const count=system('get_devices').length;
    for(const [i,c] of [axis('bad',65532),axis('keys',0,{arraySize:99999}),
        axis('shared',0,{useStateFrom:'missing'}),axis('group/other',4),{name:'key',layout:'Unknown'}].entries()){
        register('Bad'+i,[c],{format:'DATA'});
        assert.throws(()=>system('AddDevice','Bad'+i));
        assert.equal(system('get_devices').length,count);
        assert.equal(system('GetDeviceById',first.deviceId),first);
    }
});

test('replacing a base layout recreates every dependent with its prior ID and separate default state',()=>{
    const {register,system,child,sample,update,call}=rig();
    register('Board',[axis('primary',0,{defaultState:.125})],{format:'CARD'});
    register('Upper',[axis('dial',8,{defaultState:-.375})],{extend:'Board'});
    register('Panel',[],{extend:'Upper'});
    const device=system('AddDevice','Board'),a=system('AddDevice','Panel'),b=system('AddDevice','Panel');
    const held=child(a,'primary');
    update(held,.25);
    assert.equal(sample(held),.25);
    system('DisableDevice',b);
    register('Board',[axis('primary',4,{defaultState:.5}),axis('newAxis',0,{defaultState:-.5})],{format:'CARD'});
    const [next,x,y]=[device,a,b].map(d=>system('GetDeviceById',d.deviceId));
    for(const [old,d] of [[device,next],[a,x],[b,y]]){
        assert.notEqual(old,d);
        assert.equal(old.added,false);
        assert.equal(d.added,true);
        assert.equal(d.deviceId,old.deviceId);
    }
    assert.equal(call('InputDevice','get_enabled',y),0);
    assert.equal(sample(child(next,'primary')),.5);
    assert.equal(sample(child(x,'newAxis')),-.5);
    assert.notEqual(child(x,'primary'),held);
    assert.equal(call('InputControl','get_device',held),a);
    assert.equal(sample(child(x,'dial')),-.375);
    update(child(x,'primary'),1);
    assert.equal(sample(child(x,'primary')),1);
    assert.equal(sample(child(next,'primary')),.5);
    assert.throws(()=>system('AddDevice',a));
    system('RemoveLayout','Board');
    for(const d of [next,x,y])assert.equal(system('GetDeviceById',d.deviceId),null);
});

test('removing an override keeps active control defaults but returns new devices to the base layout',()=>{
    const {register,system,child,sample,update}=rig();
    register('Board',[axis('mode',0,{defaultState:.125})],{format:'CARD'});
    const old=system('AddDevice','Board');
    system('RegisterLayoutOverride',JSON.stringify({name:'Shift',extend:'Board',
        controls:[{name:'mode',defaultState:.25}]}));
    const active=system('GetDeviceById',old.deviceId);
    assert.notEqual(active,old);
    assert.equal(sample(child(active,'mode')),.25);
    system('RemoveLayout','Shift');
    const fresh=system('AddDevice','Board');
    assert.equal(sample(child(fresh,'mode')),.125);
    update(child(active,'mode'),1);
    system('ResetDevice',active,true);
    assert.equal(sample(child(active,'mode')),.25);
});

test('derived packed state relocates inherited tracking fields and vector axes without moving the base controls',()=>{
    const {register,system,child,call,sample,update}=rig();
    register('Tracker',[
        {name:'position',layout:'Vector3',offset:8},
        {name:'rotation',layout:'Quaternion',offset:24},
        {name:'valid',layout:'Button',offset:4},
        {name:'tracking',layout:'Integer',offset:0}
    ],{format:'BASE'});
    const original=system('AddDevice','Tracker');
    for(const [layout,pos,rot,flag,bits,last] of [
        ['Glove',35,47,34,30,63],['Visor',89,101,88,84,117]
    ]){
        register(layout,[
            {name:'position',offset:pos},
            {name:'rotation',offset:rot},
            {name:'valid',offset:flag},
            {name:'tracking',offset:bits}
        ],{format:'POSE',extend:'Tracker'});
        const d=system('AddDevice',layout);
        update(child(d,'position/x'),.125);
        update(child(d,'position/y'),-2);
        update(child(d,'position/z'),.75);
        update(child(d,'rotation/w'),1);
        assert.equal(d.state.length,last);
        const view=new DataView(d.state.buffer);
        assert.equal(view.getFloat32(pos,true),.125);
        assert.equal(view.getFloat32(pos+4,true),-2);
        assert.equal(view.getFloat32(rot+12,true),1);
        assert.equal(sample(child(d,'position/z')),.75);
        const value=call('InputControl','ReadValue',child(d,'position'),[],'Vector3');
        assert.deepEqual([value.x,value.y,value.z],[.125,-2,.75]);
    }
    update(child(original,'position/x'),.5);
    assert.equal(new DataView(original.state.buffer).getFloat32(8,true),.5);
    assert.equal(original.state.length,40);
});

test('out-of-range overrides on inherited controls fail before a device is attached',()=>{
    const {register,system}=rig();
    register('Controls',[axis('x',0)]);
    register('Corrupt',[{name:'x',offset:65532}],{extend:'Controls'});
    const prior=system('get_devices').length;
    assert.throws(()=>system('AddDevice','Corrupt'),/packet/);
    assert.equal(system('get_devices').length,prior);
});
