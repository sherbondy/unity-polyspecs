import assert from 'node:assert/strict';
import test from 'node:test';
import {polyScene} from '../tools/runtime.mjs';

const low='InputSystem.LowLevel.',system='InputSystem.InputSystem',ext='InputSystem.InputControlExtensions';
const v=(x=0,y=0)=>({x,y});
function lab(options={}){
    const control=(name,kind,byte,count,type,bit=0)=>[0,name,kind,name,null,[],[],'InputSystem.Controls.'+kind+'Control',
        count/8,0,'Default',type,[byte,bit,count,count===1?'BIT ':'VEC2']];
    const vector=(key,byte)=>control(key,'Vector2',byte,64,'Vector2');
    const root=(name,kind,size,code)=>[-1,name,name,name,null,[],[],'InputSystem.'+kind,size,0,'Default','System.Byte[]',[0,0,size*8,code]];
    const mouse=name=>[root(name,'Mouse',30,'MOUS'),vector('position',0),vector('delta',8),
        vector('scroll',16),control('leftButton','Button',24,1,'System.Single'),control('rightButton','Button',24,1,'System.Single',1)];
    const inputPaths={Mouse:mouse('Mouse'),RemotePointer:mouse('RemotePointer'),Gamepad:[root('Gamepad','Gamepad',28,'GPAD'),
        vector('leftStick',4),vector('rightStick',12)],$items:{}};
    const s=polyScene({v:1,input:[],inputPaths,inputLayouts:[['RemotePointer','Mouse'],['Mouse','Pointer'],['Gamepad',''],
        ['Button','Axis'],['Axis',''],['Pointer',''],['Vector2','']],inputSettings:{updateMode:3},inputEvents:{platform:11},
        dt:.02,buffers:true,bindingDetails:true,pointers:{},nodes:[],...options},[],{});
    const call=(type,key,owner,...args)=>s.actions.call(type,key,owner,args);
    const api=(key,...args)=>call(system,key,null,...args);
    const copy=(d,type=low+'MouseState')=>{
        const box={};
        s.actions.call(ext,'CopyState',null,[d,s.ref(box,'value')],type);
        return box.value;
    };
    const current=kind=>call('InputSystem.'+kind,'get_current',null);
    return {s,api,call,copy,current};
}

test('CopyState reads one device without processing or aliasing pending values',()=>{
    const {s,api,copy}=lab(),mouse=api('AddDevice','Mouse'),other=api('AddDevice','Mouse');
    const data=copy(mouse);
    data.position=v(17,-11);
    data.buttons=3;
    data.clickCount=2;
    api('QueueStateEvent',mouse,data);
    assert.equal(copy(mouse).buttons,0);
    api('Update');
    const read=copy(mouse);
    assert.deepEqual({...read.position},v(17,-11));
    assert.equal(read.clickCount,2);
    assert.equal(read.buttons,3);
    assert.equal(copy(other).buttons,0);
    read.position.x=900;read.buttons=0;
    assert.equal(copy(mouse).position.x,17);
    assert.equal(copy(mouse).buttons,3);
    assert.throws(()=>copy(mouse,low+'GamepadState'),/formats differ/);
    assert.throws(()=>copy(null),/Missing device/);
    api('RemoveDevice',mouse);
    assert.throws(()=>copy(mouse),/not been added/);
});
test('CopyState respects destination size, device alignment, offset and local pointer bounds',()=>{
    const {s,api,copy,call}=lab(),p=s.pointers,mouse=api('AddDevice','Mouse');
    const data=copy(mouse);
    data.position=v(-3,11);data.clickCount=0xa5c6;
    api('QueueStateEvent',mouse,data);api('Update');
    const storage=p.stack(40),dest=p.add(storage,2);
    const read=()=>p.bytes(storage,40);
    p.transfer(storage,new Uint8Array(40).fill(192),true);
    const write=n=>call(ext,'CopyState',null,mouse,dest,n);
    write(4);
    assert.deepEqual(Array.from(read().slice(0,8)),[192,192,0,0,64,192,192,192]);
    assert.throws(()=>write(0),/Capacity/);
    assert.throws(()=>write(-1),/Capacity/);
    write(38);
    assert.deepEqual(Array.from(read().slice(30,36)),[198,165,0,0,192,192]);
    assert.throws(()=>call(ext,'CopyState',null,mouse,p.stack(3),4));
});
test('CopyState keeps raw stick input before processor dead zones',()=>{
    const {s,api,copy,current}=lab();
    s.actions.setGamepad({leftStick:[.07,-.04],rawSticks:true});
    s.tick(.02);api('Update');
    const state=copy(current('Gamepad'),low+'GamepadState');
    assert.ok(Math.abs(state.leftStick.x-.07)<1e-6);
    assert.ok(Math.abs(state.leftStick.y+.04)<1e-6);
});

test('derived pointer layouts retain their identity and drive base actions and current devices',()=>{
    const {s,api,copy,current,call}=lab({input:[{type:'action',kind:0,name:'aim',bindings:[{path:'<Mouse>/position'}]}]});
    const host=api('AddDevice','Mouse'),v=api('AddDevice','RemotePointer');
    assert.equal(current('Mouse'),v);
    assert.equal(current('Pointer'),v);
    assert.equal(call('InputSystem.InputControl','get_layout',v),'RemotePointer');
    const point=call('InputSystem.Pointer','get_position',v);
    assert.equal(call('InputSystem.InputControl','get_device',point),v);
    const action=s.actions.at(0),hits=[];
    action.performed={$nativeDelegate:ctx=>hits.push(ctx.value.x)};
    call('InputSystem.InputAction','Enable',action);
    const data=copy(v);
    data.position.x=35;
    api('QueueStateEvent',v,data);
    api('Update');
    assert.deepEqual(hits,[35]);
    assert.equal(copy(host).position.x,0);
    assert.equal(copy(v).position.x,35);
    api('RemoveDevice',v);
    assert.equal(current('Mouse'),host);
    assert.equal(current('Pointer'),host);
    api('AddDevice',v);
    assert.equal(current('Mouse'),v);
});

test('software cursor warps enter the input event stream on the next update',()=>{
    const {api,call,copy}=lab(),mouse=api('AddDevice','RemotePointer'),other=api('AddDevice','Mouse');
    const before=copy(mouse);
    before.buttons=3;
    api('QueueStateEvent',mouse,before);api('Update');
    call('InputSystem.Mouse','WarpCursorPosition',mouse,v(29,50));
    assert.equal(copy(mouse).position.y,0);
    api('Update');
    assert.equal(copy(mouse).position.y,50);
    assert.equal(copy(mouse).position.x,29);
    assert.equal(copy(other).position.x,0);
    assert.equal(copy(mouse).buttons,3);
    assert.throws(()=>call('InputSystem.Mouse','WarpCursorPosition',mouse,v(NaN,1)),/finite cursor/);
});

test('input callbacks can change another device in the same update without duplicating source triggers',()=>{
    const {s,api,call,copy}=lab({input:[
        {type:'action',name:'Use',kind:1,bindings:[{path:'<Mouse>/rightButton'}]},
        {type:'action',name:'Target',kind:1,bindings:[{path:'<RemotePointer>/leftButton'}]}]});
    const source=api('AddDevice','Mouse'),target=api('AddDevice','RemotePointer');
    const trigger=s.actions.at(0),result=s.actions.at(1),steps=[];
    for(const key of ['performed','canceled']){
        trigger[key]={$nativeDelegate:ctx=>{
            steps.push('enter '+key);
            assert.equal(call('InputSystem.InputControl','get_device',ctx.control),source);
            const state=copy(target);
            call(low+'MouseState','WithButton',state,0,key==='performed');
            call(low+'InputState','Change',null,target,state);
            steps.push('exit '+key);
        }};
        result[key]={$nativeDelegate:ctx=>{
            assert.equal(call('InputSystem.InputControl','get_device',ctx.control),target);
            steps.push('hit '+key);
        }};
    }
    for(const a of [trigger,result])call('InputSystem.InputAction','Enable',a);
    const data=copy(source);
    data.buttons=2;
    api('QueueStateEvent',source,data);
    api('Update');
    assert.equal(copy(target).buttons,1);
    data.buttons=0;
    api('QueueStateEvent',source,data);api('Update');
    assert.equal(copy(target).buttons,0);
    assert.deepEqual(steps,['enter performed','hit performed','exit performed','enter canceled','hit canceled','exit canceled']);
});

function assignment(){
    const ext='InputSystem.InputActionRebindingExtensions';
    const context=lab({input:[
        {type:'action',kind:1,name:'Remap',bindings:[{path:'<Mouse>/rightButton',id:'08737320-d510-4e06-bead-aaa58b992f07'}]},
        {type:'action',kind:1,name:'Gameplay',bindings:[{path:'<Mouse>/leftButton'}]}],rebind:true,guids:true,valueContracts:true});
    const {s,api,call,copy}=context;
    const mouse=api('AddDevice','RemotePointer'),remap=s.actions.at(0),play=s.actions.at(1);
    const capture=call(ext,'PerformInteractiveRebinding',null,remap,0);
    const op=(key,...args)=>call(ext+'+RebindingOperation',key,capture,...args);
    const queue=(buttons,device=mouse)=>{
        const state=copy(device);
        state.buttons=buttons;
        api('QueueStateEvent',device,state);api('Update');
    };
    op('OnMatchWaitForAnother',0);
    return {...context,mouse,capture,remap,play,op,queue};
}
const listener=$nativeDelegate=>({$nativeDelegate});
for(const mode of ['state','callbacks','pass','default'])test('Queued rebind on a derived device in '+mode+' mode',()=>{
    const {call,copy,mouse,op,capture,remap,play,queue}=assignment();
    let fired=0,completed=0;
    play.performed=listener(()=>fired++);
    call('InputSystem.InputAction','Enable',play);
    if(mode!=='default'){
        op('WithMatchingEventsBeingSuppressed',mode!=='pass');
        op('WithActionEventNotificationsBeingSuppressed',mode==='callbacks');
    }
    op('OnComplete',listener(v=>{
        assert.ok(v===capture);
        assert.ok(call('InputSystem.InputControl','get_device',v.selectedControl)===mouse);
        completed++;
    }));
    op('Start');queue(1);
    assert.equal(completed,1);
    assert.equal(remap.bindings[0].path,'<Mouse>/leftButton');
    assert.equal(fired,mode==='pass'?1:0);
    assert.equal(copy(mouse).buttons,mode==='state'?0:1);
    queue(0);queue(1);
    assert.equal(completed,1);
    assert.equal(fired,mode==='pass'?2:1);
});

test('An exact binding identifies one local device and survives saving/removing/reloading',()=>{
    const {api,call,mouse,op,remap,queue}=assignment();
    const other=api('AddDevice','RemotePointer');
    op('WithoutGeneralizingPathOfSelectedControl');
    op('Start');queue(1);queue(0);
    const path='/'+mouse.name+'/leftButton';
    assert.equal(remap.bindings[0].path,path);
    const bind=(k,...a)=>call('InputSystem.InputActionRebindingExtensions',k,null,remap,...a);
    const json=bind('SaveBindingOverridesAsJson');
    assert.ok(json.includes(path));
    bind('RemoveAllBindingOverrides');
    assert.equal(remap.bindings[0].path,'<Mouse>/rightButton');
    bind('LoadBindingOverridesFromJson',json,true);
    assert.equal(remap.bindings[0].path,path);
    let count=0;
    remap.performed=listener(()=>count++);
    call('InputSystem.InputAction','Enable',remap);
    queue(1,other);queue(0,other);assert.equal(count,0);
    queue(1);queue(0);assert.equal(count,1);
});
test('A cancel input takes priority over exclusion and can safely restart the operation',()=>{
    const {mouse,op,capture,remap,queue}=assignment();
    let cancels=0;
    op('WithControlsExcluding','<Mouse>/rightButton');
    op('WithCancelingThrough','<Mouse>/rightButton');
    op('OnCancel',listener(()=>cancels++));
    op('Start');queue(2);
    assert.equal(cancels,1);
    assert.equal(capture.canceled,true);
    assert.equal(remap.bindings[0].path,'<Mouse>/rightButton');
    queue(0);
    op('Start');queue(1);
    assert.equal(cancels,1);
    assert.equal(capture.completed,true);
    assert.equal(remap.bindings[0].path,'<Mouse>/leftButton');
    queue(0);queue(2);
    assert.equal(cancels,1);
});
test('Candidate selection observes the packet, can reorder a tie and is safe to dispose during a callback',()=>{
    const {call,mouse,op,capture,queue}=assignment();
    const event=(p,k)=>call(low+'InputEventPtr','get_'+k,p);
    let expired,count=0;
    op('OnComputeScore',listener((c,p)=>{
        count++;expired=p;
        assert.equal(event(p,'valid'),1);
        assert.equal(event(p,'deviceId'),mouse.deviceId);
        return /rightbutton/i.test(c.path)?4:1;
    }));
    op('OnPotentialMatch',listener(()=>{
        assert.deepEqual(Array.from(op('get_scores')),[4,1]);
        assert.deepEqual(Array.from(op('get_magnitudes')),[1,1]);
        assert.match(op('get_selectedControl').path,/rightbutton$/i);
        op('RemoveCandidate',op('get_selectedControl'));
        assert.match(op('get_selectedControl').path,/leftbutton$/i);
        op('Dispose');
    }));
    op('Start');queue(3);queue(0);queue(3);
    assert.equal(count,2);
    assert.equal(event(expired,'valid'),0);
    assert.equal(capture.started,false);
});
test('A held button needs to return to rest and a timed operation expires without an extra packet',()=>{
    const {s,api,op,capture,queue}=assignment();
    queue(1);
    op('OnMatchWaitForAnother',.05);op('Start');
    queue(1);
    assert.equal(capture.selectedControl,null);
    queue(0);queue(1);
    assert.ok(capture.selectedControl);
    assert.equal(capture.completed,false);
    s.tick(.02);api('Update');
    assert.equal(capture.completed,false);
    s.tick(.02);s.tick(.02);api('Update');
    assert.equal(capture.completed,true);
    op('WithTimeout',.01);op('Start');
    s.tick(.02);api('Update');
    assert.equal(capture.canceled,true);
});

test('A recorded input packet can remap a control on a different device during replay',()=>{
    const {api,call,mouse,op,remap,queue}=assignment();
    const replacement=api('AddDevice','RemotePointer');
    const trace=low+'InputEventTrace';
    const code=(key,x,...args)=>call(trace,key,x,...args);
    const capture=code('.ctor',null,mouse,512,false,0,0);
    code('Enable',capture);
    queue(1);queue(0);
    code('Disable',capture);
    const replay=code('Replay',capture);
    const send=(k,...a)=>call(trace+'+ReplayController',k,replay,...a);
    send('WithDeviceMappedFromTo',mouse,replacement);
    op('WithoutGeneralizingPathOfSelectedControl');op('Start');
    send('PlayAllEvents');api('Update');
    assert.equal(remap.bindings[0].path,'/'+replacement.name+'/leftButton');
    send('Dispose');code('Dispose',capture);
});
test('Usage filters and path generalization follow the active device, including when it is replaced',()=>{
    const {api,call,mouse,op,remap,queue}=assignment();
    const replacement=api('AddDevice','RemotePointer');
    api('SetDeviceUsage',mouse,'Operator');
    op('WithControlsHavingToMatchPath','<Mouse>{Operator}');
    op('Start');queue(1,replacement);queue(0,replacement);
    assert.equal(remap.bindings[0].path,'<Mouse>/rightButton');
    queue(1);queue(0);
    assert.equal(remap.bindings[0].path,'<Mouse>{Operator}/leftButton');
    let fired=0;
    remap.performed=listener(()=>fired++);
    call('InputSystem.InputAction','Enable',remap);
    queue(1,replacement);queue(0,replacement);assert.equal(fired,0);
    queue(1);queue(0);assert.equal(fired,1);
    api('RemoveDevice',mouse);
    api('SetDeviceUsage',replacement,'Operator');
    queue(1,replacement);queue(0,replacement);assert.equal(fired,2);
});

function memoryLab(){
    const ctx=lab({valueContracts:true});
    const {s,api,call}=ctx;
    const p=s.pointers;
    const add=(name='Mouse')=>api('AddDevice',name);
    const device=add(),pad=add('Gamepad');
    const ctl=(x,k)=>call('InputSystem.InputControl','get_Item',x,k);
    const control=(c,name,...args)=>call('InputSystem.InputControl',name,c,...args);
    const typed=(c,name,...args)=>call('InputSystem.InputControl\x601',name,c,...args);
    const extension=(name,...a)=>call(ext,name,null,...a);
    const make=(d,delta=false,def=false)=>{
        const box={};
        const buffer=call(low+(delta?'DeltaStateEvent':'StateEvent'),def?'FromDefaultStateFor':'From',null,d,s.ref(box,'value'),2);
        return {packet:box.value,close:()=>s.release(buffer)};
    };
    const point=(c,p)=>extension('GetStatePtrFromStateEvent',c,p);
    const left=ctl(device,'leftButton'),right=ctl(device,'rightButton'),pos=ctl(device,'position');
    return {...ctx,p,device,pad,ctl,left,right,pos,typed,control,extension,point,make};
}
test('State pointers alias event payloads, preserve sibling bits, and expire with their storage',()=>{
    const {call,p,device,pad,ctl,left,right,pos,typed,control,extension,point,make}=memoryLab();
    const {packet,close}=make(device),ptr=point(left,packet);
    const base=control(device,'get_stateBlock').m_ByteOffset;
    assert.ok(base>0);
    assert.equal(control(left,'get_stateBlock').m_ByteOffset,base+24);
    assert.throws(()=>p.load(ptr,'Byte'),e=>e.$type==='System.IndexOutOfRangeException');
    assert.equal(p.compare('===',ptr,point(right,packet)),true);
    assert.equal(point(ctl(pad,'leftStick'),packet),0);
    assert.equal(extension('CheckStateIsAtDefault',left,ptr,0),1);
    extension('WriteValueIntoEvent',right,1,packet);
    assert.equal(typed(right,'ReadValueFromState',ptr),1);
    typed(left,'WriteValueIntoState',1,ptr);
    assert.equal(p.load(p.add(ptr,base+24),'Byte'),3);
    assert.equal(extension('CheckStateIsAtDefault',left,ptr,0),0);
    assert.equal(extension('ReadValueFromEvent',left,packet),1);
    const mask=p.stack(base+32);
    p.store(p.add(mask,base+24),'Byte',1);
    assert.equal(extension('CheckStateIsAtDefault',left,ptr,mask),1);
    assert.equal(extension('CheckStateIsAtDefault',right,ptr,mask),0);
    assert.equal(control(right,'ReadValueFromStateAsObject',ptr).value,1);
    assert.equal(extension('HasValueChangeInState',left,ptr),1);
    control(right,'WriteValueFromObjectIntoState',{$box:true,value:0,$type:'System.Single'},ptr);
    assert.equal(p.load(p.add(ptr,base+24),'Byte'),1);
    typed(pos,'WriteValueIntoState',v(5,12),ptr);
    assert.equal(control(pos,'EvaluateMagnitude',ptr),13);
    const tmp=p.stack(12);
    control(pos,'ReadValueFromStateIntoBuffer',ptr,p.add(tmp,2),8);
    assert.equal(p.load(p.add(tmp,2),'Single'),5);
    assert.equal(p.load(p.add(tmp,6),'Single'),12);
    const shown=control(pos,'ReadValueFromBufferAsObject',p.add(tmp,2),8).value;
    assert.equal(shown.x,5);assert.equal(shown.y,12);
    p.store(p.add(tmp,6),'Single',-45);
    control(pos,'WriteValueFromBufferIntoState',p.add(tmp,2),8,ptr);
    assert.equal(extension('ReadValueFromEvent',pos,packet).y,-45);
    assert.throws(()=>control(pos,'ReadValueFromStateIntoBuffer',ptr,tmp,7),e=>e.$type==='System.ArgumentException');
    close();
    assert.throws(()=>typed(left,'ReadValueFromState',ptr),e=>e.$type==='System.ObjectDisposedException');
});
test('A partial control packet has the device origin with access limited to just the changed bytes',()=>{
    const {p,pad,ctl,typed,control,extension,point,make}=memoryLab();
    const l=ctl(pad,'leftStick'),r=ctl(pad,'rightStick');
    const {packet,close}=make(r,true),ptr=point(r,packet);
    const base=control(pad,'get_stateBlock').m_ByteOffset;
    assert.equal(control(r,'get_stateBlock').m_ByteOffset,base+12);
    assert.ok(ptr);
    assert.equal(point(l,packet),0);
    assert.throws(()=>typed(l,'ReadValueFromState',ptr),e=>e.$type==='System.IndexOutOfRangeException');
    typed(r,'WriteValueIntoState',v(.5,.25),ptr);
    assert.equal(p.load(p.add(ptr,base+12),'Single'),.5);
    assert.equal(p.load(p.add(ptr,base+16),'Single'),.25);
    assert.equal(typed(r,'ReadUnprocessedValueFromStateWithCaching',ptr).x,.5);
    assert.equal(typed(r,'ReadValueFromStateWithCaching',ptr).x,extension('ReadValueFromEvent',r,packet).x);
    const initial=p.stack(base+28);
    typed(r,'WriteValueIntoState',v(.03,0),ptr);
    assert.equal(control(r,'CompareValue',ptr,initial),0);
    assert.equal(extension('CompareState',r,ptr,initial,0),0);
    typed(r,'WriteValueIntoState',v(0,0),ptr);
    assert.equal(extension('CompareState',r,ptr,initial,0),1);
    assert.equal(extension('CompareStateIgnoringNoise',r,ptr),1);
    close();
});
test('QueueValueChange snapshots the entire device and permits bounded mutable reads during onEvent',()=>{
    const {s,api,call,p,device,copy,left,right,pos,control,typed,extension,point}=memoryLab();
    const initial=copy(device);initial.position=v(55,25);initial.buttons=2;
    api('QueueStateEvent',device,initial);api('Update');
    let saved;
    const tap=listener((packet,d)=>{
        if(d!==device)return;
        saved=point(left,packet);
        assert.equal(typed(right,'ReadValueFromState',saved),1);
        assert.equal(typed(left,'ReadValueFromState',saved),1);
        typed(right,'WriteValueIntoState',0,saved);
    });
    api('set_onEvent',call(low+'InputEventListener','op_Addition',null,api('get_onEvent'),tap));
    extension('QueueValueChange',left,1,-1);
    assert.equal(copy(device).buttons,2);
    api('Update');
    assert.equal(copy(device).buttons,1);
    assert.equal(copy(device).position.x,55);
    assert.throws(()=>typed(right,'ReadValueFromState',saved),e=>e.$type==='System.ObjectDisposedException');
    const holder={state:copy(device)};
    extension('WriteValueIntoState',right,1,s.ref(holder,'state'));
    assert.equal(holder.state.buttons,3);
    assert.equal(copy(device).buttons,1);
    const out=p.stack(8);
    extension('ReadValueIntoBuffer',pos,out,8);
    assert.equal(p.load(out,'Single'),55);
    assert.equal(p.load(p.add(out,4),'Single'),25);
});

test('pointer resets cancel in progress actions first and do not turn a tap into a click',()=>{
    const {s,api,call,copy}=lab({input:[
        {type:'action',name:'Pointer',kind:2,bindings:[{path:'<RemotePointer>/position'}]},
        {type:'action',name:'Tap',kind:1,bindings:[{path:'<RemotePointer>/leftButton',interaction:'tap'}]},
        {type:'action',name:'Independent',kind:1,bindings:[{path:'<Mouse>{Other}/rightButton'}]}]});
    const remote=api('AddDevice','RemotePointer'),other=api('AddDevice','Mouse');
    api('SetDeviceUsage',other,'Other');
    const position=s.actions.at(0),click=s.actions.at(1),hold=s.actions.at(2),order=[];
    for(const action of [position,click,hold]){
        action.performed=listener(()=>order.push(action.name+' performed'));
        action.canceled=listener(()=>order.push(action.name+' canceled'));
        call('InputSystem.InputAction','Enable',action);
    }
    api('add_onDeviceChange',listener((d,k)=>order.push([k,copy(d).buttons,copy(d).position.x])));
    const a=copy(remote),b=copy(other);
    a.position=v(48,64);a.buttons=1;b.buttons=2;
    api('QueueStateEvent',other,b);api('QueueStateEvent',remote,a);api('Update');
    assert.equal(position.activeControl.name,'position');
    assert.ok(hold.pressed);
    assert.deepEqual(order,['Independent performed','Pointer performed']);
    order.length=0;
    api('ResetDevice',remote);
    api('Update');
    assert.deepEqual(order,['Pointer canceled','Tap canceled',[8,1,48]]);
    assert.equal(position.activeControl,null);
    assert.deepEqual({...copy(remote).position},a.position);
    assert.equal(copy(remote).buttons,0);
    assert.ok(hold.pressed);
    order.length=0;
    a.buttons=0;a.position.x=24;
    api('QueueStateEvent',remote,a);api('Update');
    assert.deepEqual(order,['Pointer performed']);
    api('ResetDevice',remote,true);
    assert.deepEqual({...copy(remote).position},v());
    // A hard reset actually moves the mouse to the origin. Unity sends
    // the resulting state change after cancellation and device observers.
    assert.deepEqual(order,['Pointer performed','Pointer canceled',[9,0,24],'Pointer performed']);
    assert.equal(position.activeControl.name,'position');
});
test('background policy resets foreground software devices and respects explicit disable',()=>{
    for(const behavior of [0,1,2]){
        const {s,api,call,copy}=lab();
        const settings=api('get_settings');
        call('InputSystem.InputSettings','set_backgroundBehavior',settings,behavior);
        assert.equal(call('InputSystem.InputSettings','get_backgroundBehavior',settings),behavior);
        const first=api('AddDevice','Mouse'),second=api('AddDevice','Mouse'),changes=[];
        const data=copy(first);data.buttons=1;data.position=v(16,21);
        api('QueueStateEvent',first,data);api('Update');
        api('DisableDevice',second);
        api('add_onDeviceChange',listener((d,k)=>changes.push([d===first,k])));
        s.pause(true);
        assert.equal(call('InputSystem.InputDevice','get_enabled',first),+(behavior===2));
        s.pause(false);
        assert.equal(call('InputSystem.InputDevice','get_enabled',first),1);
        assert.equal(call('InputSystem.InputDevice','get_enabled',second),0);
        assert.deepEqual({...copy(first).position},data.position);
        assert.equal(copy(first).buttons,+(behavior===2));
        assert.deepEqual(changes,behavior===2?[]:[8,5,8,4].map(k=>[true,k]));
    }
});

test('PassThrough tracks each changed control even when another device has a larger magnitude',()=>{
    const {s,api,call,copy}=lab({input:[
        {type:'action',name:'Positions',kind:2,bindings:[{path:'<Mouse>/position'}]}]});
    const a=api('AddDevice','Mouse'),b=api('AddDevice','RemotePointer');
    const action=s.actions.at(0),events=[];
    action.performed=listener(ctx=>{
        const device=call('InputSystem.InputControl','get_device',ctx.control);
        events.push([device===a?'a':'b',ctx.value.x]);
    });
    call('InputSystem.InputAction','Enable',action);
    const move=(d,x)=>{
        const data=copy(d);data.position=v(x,0);
        api('QueueStateEvent',d,data);api('Update');
    };
    move(a,200);move(b,8);move(b,8);move(a,20);move(b,0);
    api('Update');
    assert.deepEqual(events,[['a',200],['b',8],['a',20],['b',0]]);
    assert.equal(call('InputSystem.InputControl','get_device',action.activeControl),b);
    api('ResetDevice',a);
    assert.equal(action.activeControl,null);
    assert.equal(events.length,4);
    move(b,16);
    assert.deepEqual(events.at(-1),['b',16]);
});

test('control history follows the device buffer rather than the last event or the last read',()=>{
    const {api,call,copy}=lab({inputEvents:{platform:11,history:true}});
    const previous=c=>call('InputSystem.InputControl`1','ReadValueFromPreviousFrame',c);
    const get=(d,key)=>call('InputSystem.Pointer','get_'+key,d);
    const mouse=api('AddDevice','Mouse'),pos=get(mouse,'position'),delta=get(mouse,'delta');
    const queue=(x,y)=>{
        const state=copy(mouse);
        state.position=v(x,5);state.delta=v(0,y);
        api('QueueStateEvent',mouse,state);
    };
    assert.deepEqual({...previous(pos)},v());
    queue(11,2);queue(13,3);api('Update');
    assert.deepEqual({...previous(pos)},v());
    assert.deepEqual({...previous(delta)},v());
    queue(17,7);queue(18,9);
    assert.deepEqual({...previous(pos)},v());
    api('Update');
    assert.deepEqual({...previous(pos)},v(13,5));
    assert.deepEqual({...previous(delta)},v(0,5));
    previous(pos).x=500;
    assert.equal(previous(pos).x,13);
    // OnNextUpdate resets mouse delta even without queued events.
    api('Update');
    assert.deepEqual({...previous(delta)},v(0,16));
    assert.deepEqual({...previous(pos)},v(18,5));
    assert.deepEqual({...copy(mouse).delta},v());
    api('RemoveDevice',mouse);
    assert.throws(()=>previous(pos),e=>e.$type==='System.InvalidOperationException');
    api('AddDevice',mouse);
    assert.deepEqual({...previous(pos)},v());
});

test('each device retains its own processed back buffer across idle updates and partial writes',()=>{
    const {api,call,copy}=lab({inputEvents:{platform:11,history:true}});
    const previous=c=>call('InputSystem.InputControl`1','ReadValueFromPreviousFrame',c);
    const read=c=>call('InputSystem.InputControl`1','ReadValue',c);
    const device=()=>api('AddDevice','Gamepad');
    const first=device(),second=device();
    const stick=(d,k)=>call('InputSystem.Gamepad','get_'+k+'Stick',d);
    const a=stick(first,'left'),b=stick(first,'right'),c=stick(second,'left');
    const send=(d,x,y)=>{
        const state=copy(d,low+'GamepadState');
        state.leftStick=v(x,0);state.rightStick=v(0,y);
        api('QueueStateEvent',d,state);
    };
    send(first,.5,.75);send(second,-.4,-.9);api('Update');
    const before=[a,b,c].map(read);
    assert.ok(before[0].x>0&&before[0].x!==.5);
    assert.ok(before[2].x<0);
    api('QueueDeltaStateEvent',a,v(1,0));api('Update');
    assert.deepEqual(previous(a),before[0]);assert.deepEqual(previous(b),before[1]);
    assert.deepEqual({...previous(c)},v());assert.equal(read(a).x,1);
    api('Update');api('Update');
    assert.deepEqual(previous(a),before[0]);
    send(second,.6,.7);api('Update');
    assert.deepEqual(previous(c),before[2]);
    assert.deepEqual(previous(a),before[0]);
    api('QueueDeltaStateEvent',b,v(0,1));api('Update');
    assert.deepEqual({...previous(a)},v(1,0));
    assert.deepEqual(previous(b),before[1]);
});
