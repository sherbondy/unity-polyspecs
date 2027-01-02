import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function rig(commands=false){
    const log=[],record={};
    const scene=polyScene({v:1,dt:.02,nodes:[],types:{$deviceClasses:{
        Rotor:{OnNextUpdate:0,OnUpdate:1,OnStateEvent:2,GetStateOffsetForEvent:3,OnAdded:4,OnRemoved:5,ExecuteCommand:commands?7:null}
    }},input:[],inputSettings:{},inputLayouts:[['InputDevice',''],['Axis',''],['Button','Axis']],
        inputPaths:{$items:{}},inputLibrary:{layouts:{},items:[]},inputEvents:{platform:11,commands:{Command:[12,'Command',[['type',0,'Int32'],['size',4,'Int32'],['data',8,'Int32']]]},payloads:{Speed:{size:4,format:6,shape:[4,'Speed',[['sample',0,'Single']]]}}},
        pointers:commands?{}:null,buffers:true,int64:true,inputValues:true,inputProcessors:true,valueContracts:true,bindingDetails:true},[
        ()=>log.push('next'),
        (s,[device])=>{log.push('update');if(record.sample)record.sample(device)},
        (s,[device,ptr])=>{log.push('state');record.event(device,ptr)},
        (s,[device,c,ptr,ref])=>{log.push(c?'offset':'span');s.write(ref,record.offset??4);return +!record.decline},
        ()=>log.push('added'),()=>log.push('removed'),()=>({code:0x53504420}),
        (s,[device,ptr])=>record.command(device,ptr)
    ],{});
    const call=(t,k,x,args=[],g)=>scene.actions.call('InputSystem.'+t,k,x,args,g);
    const system=(k,...args)=>call('InputSystem',k,null,args);
    const child=(d,n)=>call('InputControl','GetChildControl',d,[n]);
    const read=c=>call('InputControl','ReadValue',c,[],'System.Single');
    const queue=(c,v)=>call('InputSystem','QueueDeltaStateEvent',null,[c,v,-1],'System.Single');
    const change=(d,p)=>call('LowLevel.InputState','Change',null,[d,p]);
    const eventValue=(c,p)=>call('InputControlExtensions','ReadValueFromEvent',null,[c,p],'System.Single');
    system('RegisterLayout',JSON.stringify({name:'Blower',type:'Rotor',format:'ROTR',controls:[
        {layout:'Axis',name:'speed',offset:0,format:'FLT'},{layout:'Axis',name:'limit',offset:4,format:'FLT'}]}));
    return {scene,system,child,read,queue,change,record,log,eventValue,call};
}

test('Managed device receivers join in listener order, own state changes, and detach on removal',()=>{
    const {system,child,read,queue,change,record,log}=rig();
    system('add_onBeforeUpdate',{$nativeDelegate:()=>log.push('one')});
    const d=system('AddDevice','Blower'),speed=child(d,'speed');
    system('add_onBeforeUpdate',{$nativeDelegate:()=>log.push('two')});
    assert.deepEqual(log.splice(0),['added']);
    record.sample=()=>queue(speed,.625);
    record.event=()=>{};
    system('Update');
    assert.deepEqual(log.splice(0),['next','one','update','two','state']);
    assert.equal(read(speed),0);
    record.event=change;
    system('Update');
    assert.equal(read(speed),.625);
    assert.deepEqual(log.splice(0),['next','one','update','two','state']);
    system('RemoveDevice',d);system('Update');
    assert.deepEqual(log.splice(0),['removed','one','two']);
    system('AddDevice',d);system('Update');
    assert.deepEqual(log.splice(0),['added','next','one','two','update','state']);
});

test('Alternate device packets use the receiver offset only for that read, including zero and refusal',()=>{
    const {system,child,read,call,record,eventValue}=rig();
    const d=system('AddDevice','Blower'),speed=child(d,'speed'),limit=child(d,'limit');
    const seen=[];
    record.event=(_,p)=>{
        record.offset=4;
        seen.push(eventValue(limit,p));
        record.offset=0;
        seen.push(eventValue(speed,p));
        record.decline=true;
        seen.push(eventValue(speed,p));
        record.decline=false;
        record.offset=4294967295;
        seen.push(eventValue(limit,p));
        call('LowLevel.InputState','Change',null,[limit,seen[0],0,p],'System.Single');
    };
    call('InputSystem','QueueStateEvent',null,[d,{$type:'Speed',sample:.75},-1],'Speed');
    system('Update');
    assert.deepEqual(seen,[.75,.75,0,0]);
    assert.equal(read(limit),.75);
    assert.equal(read(speed),0);
});

test('Global command observer precedes device override and base dispatch skips both',()=>{
    const {system,call,record,scene}=rig(true);
    const key=p=>new DataView(scene.pointers.bytes(p,8).buffer).getInt32(0,true);
    const write=(p,v)=>scene.pointers.store(scene.pointers.add(p,8),'Int32',v);
    const seen=[],handlers=[];
    let hold;
    record.command=(d,p)=>{
        seen.push(key(p));
        if(key(p)!==0x5452494d)return call('InputDevice','ExecuteCommand',d,[p]);
        hold=p;
        write(p,new DataView(scene.pointers.bytes(p,12).buffer).getInt32(8,true)+2);
        return 81;
    };
    const d=system('AddDevice','Blower');
    assert.deepEqual(seen.splice(0),[0x51454e42,0x53594e43]); // enabled and sync
    system('add_onDeviceCommand',{$nativeDelegate:(sender,p)=>{
        assert.equal(sender,d);handlers.push(key(p));
        if(key(p)===0x5452494d)write(p,40);
        return key(p)===0x454e4420?0:null;
    }});
    const message={value:{type:0x5452494d,size:12,data:0}};
    const invoke=()=>call('InputDevice','ExecuteCommand',d,[scene.ref(message,'value')],'Command');
    assert.equal(invoke(),81);
    assert.equal(message.value.data,42);
    assert.throws(()=>key(hold),/finished/);
    message.value.type=0x454e4420;
    assert.equal(invoke(),0);
    message.value.type=0x41424344;
    assert.equal(invoke(),-1);
    assert.deepEqual(seen,[0x5452494d,0x41424344]);
    assert.deepEqual(handlers,[0x5452494d,0x454e4420,0x41424344]);
});
