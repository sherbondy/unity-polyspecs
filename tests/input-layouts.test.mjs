import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function rig(inputLibrary={layouts:{},items:[]}){
    const s=polyScene({v:1,dt:.02,nodes:[],types:{},input:[],inputSettings:{},
        inputLayouts:[['InputDevice',''],['Axis',''],['Button','Axis'],['Vector2','']],
        inputPaths:{$items:{}},inputLibrary,inputEvents:{platform:11},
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

function catalog(){
    const items=[],layouts={};
    const define=(layout,type,fields)=>{
        const ids=fields.map(([name,kind,offset=4294967295,bit=4294967295,ref=null])=>
            items.push([name,kind,'',name,null,0,offset,bit,0,0,0,ref,[],[],null,null,null,[],[]])-1);
        layouts[layout]=[layout,layout,'','InputSystem.Controls.'+layout+'Control',type,0,0,0,null,[],[],[],ids];
    };
    define('Axis','System.Single',[]);
    define('Vector2','Vector2',[['x','Axis',0],['y','Axis',4]]);
    define('Stick','Vector2',[['right','Button',undefined,undefined,'x'],['y','Axis',4],['x','Axis',0],
        ['left','Button',undefined,undefined,'x']]);
    define('Dpad','Vector2',[['x','DpadAxis',0,undefined,'right'],['y','DpadAxis',4,undefined,'up'],
        ...['up','down','left','right'].map((name,i)=>[name,'Button',undefined,i])]);
    return {layouts,items};
}
test('Nested layouts compose parent-relative offsets, shared buttons and per-instance lanes',()=>{
    const {register,system,child,call,sample}=rig(catalog());
    const normalized='normalize,normalizeMin=0,normalizeMax=1,normalizeZero=0.5';
    register('FlightStick',[
        {name:'input/left',parameters:normalized+',clamp=2,clampMin=-1,clampMax=0,invert'},
        {name:'input/x',offset:0,format:'BYTE',defaultState:127,parameters:normalized,processors:'scale(factor=3)'},
        {name:'input/right',parameters:normalized+',clamp=2,clampMin=0,clampMax=1'},
        {name:'input/y',offset:1,format:'BYTE',defaultState:127,parameters:normalized},
        {name:'input',layout:'Stick',offset:3,format:'VC2B'},
        {name:'profile',layout:'Integer',format:'BYTE'}
    ],{format:'STIK'});
    const a=system('AddDevice','FlightStick'),b=system('AddDevice','FlightStick');
    const block=c=>call('InputControl','get_stateBlock',c);
    const base=block(a).m_ByteOffset;
    assert.equal(a.state.length,6);
    assert.deepEqual([...a.state],[0,0,0,127,127,0]);
    assert.equal(block(b).m_ByteOffset-base,8);
    const offset=c=>block(child(a,c)).m_ByteOffset-base;
    assert.deepEqual(['input','input/left','input/right','input/x','input/y','profile'].map(offset),[3,3,3,3,4,5]);
    const stick=child(b,'input');
    const read=c=>call('InputControl','ReadValue',c,[],'Vector2');
    const write=v=>{call('InputControlExtensions','QueueValueChange',null,[stick,v,-1],'Vector2');system('Update')};
    const origin=read(child(a,'input'));
    assert.ok(Math.abs(origin.x+1/255)<1e-6);
    write({x:1,y:1});
    assert.deepEqual([...b.state],[0,0,0,255,255,0]);
    call('InputSystem','QueueDeltaStateEvent',null,[child(b,'input/x'),0,-1],'System.Byte');
    system('Update');
    assert.deepEqual([...b.state],[0,0,0,0,255,0]);
    assert.equal(sample(child(b,'input/x')),-3);
    assert.equal(sample(child(b,'input/left')),1);
    assert.equal(sample(child(b,'input/right')),0);
    assert.equal(read(stick).x,-1);
    assert.equal(read(stick).y,1);
    assert.equal(read(child(a,'input')).x,origin.x);
    system('RemoveDevice',a);
    assert.equal(block(b).m_ByteOffset,base);
    assert.equal(block(stick).m_ByteOffset,base+3);
    assert.equal(block(a).m_ByteOffset,0);
    write({x:1,y:-1});
    assert.equal(sample(child(b,'input/right')),1);
    assert.ok(!sample(child(b,'input/left')));
    system('ResetDevice',b,true);
    assert.equal(read(stick).x,origin.x);
});
test('Bitfield composites use sibling order, byte alignment, shared directions and normalized diagonals',()=>{
    const {register,system,child,call,sample}=rig(catalog());
    register('Flags',[
        {name:'flag',layout:'Button',offset:0,bit:5},
        {name:'direction',layout:'Dpad'},
        {name:'action',layout:'Button'},
        {name:'alt',layout:'Button',bit:7},
        {name:'next',layout:'Button'},
        {name:'weight',layout:'Double'}
    ],{format:'FLAG'});
    const d=system('AddDevice','Flags');
    const block=c=>call('InputControl','get_stateBlock',c);
    const state=name=>block(child(d,name));
    assert.equal(state('direction').m_ByteOffset-block(d).m_ByteOffset,1);
    assert.equal(state('action').m_ByteOffset-block(d).m_ByteOffset,2);
    assert.equal(state('next')['<bitOffset>k__BackingField'],8);
    assert.equal(state('weight').m_ByteOffset-block(d).m_ByteOffset,8);
    assert.equal(d.state.length,16);
    const direction=child(d,'direction');
    call('InputControlExtensions','QueueValueChange',null,[direction,{x:1,y:-1},-1],'Vector2');
    system('Update');
    assert.equal(d.state[1],10);
    assert.equal(sample(child(d,'direction/right')),1);
    assert.equal(sample(child(d,'direction/down')),1);
    const v=call('InputControl','ReadValue',direction,[],'Vector2');
    assert.ok(Math.abs(v.x-Math.SQRT1_2)<.00001);
    assert.equal(v.y,-v.x);
    assert.equal(sample(child(d,'direction/x')),v.x);
    assert.equal(sample(child(d,'direction/y')),v.y);
});
test('Shared-state links resolve forward chains and reject cycles before attaching a device',()=>{
    const {register,system,child,sample,update}=rig(catalog());
    const shared=(name,from)=>({name,layout:'Axis',useStateFrom:from});
    register('Forward',[shared('alias','mirror'),shared('mirror','source'),axis('source',1)],{format:'ALIS'});
    const device=system('AddDevice','Forward');
    update(child(device,'source'),-12);
    assert.equal(sample(child(device,'alias')),-12);
    register('Cycle',[shared('bad','loop'),shared('loop','bad')],{format:'BAD'});
    const count=system('get_devices').length;
    assert.throws(()=>system('AddDevice','Cycle'),e=>e.$type==='System.InvalidOperationException');
    assert.equal(system('get_devices').length,count);
});
