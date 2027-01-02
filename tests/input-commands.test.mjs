import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const game='InputSystem.Gamepad',sys='InputSystem.InputSystem',device='InputSystem.InputDevice';
const four=t=>(t.charCodeAt(0)<<24)|(t.charCodeAt(1)<<16)|(t.charCodeAt(2)<<8)|t.charCodeAt(3);
const spec=[16,'Signal',[['type',0,'Int32'],['size',4,'Int32'],['low',8,'Single'],['high',12,'Single']]];
function lab(){
    const lamps=[],pulses=[];
    const s=polyScene({v:1,nodes:[],inputLayouts:[['InputDevice',''],['Gamepad','InputDevice'],['DualShockGamepad','Gamepad']],
        input:[{type:'action',kind:1,bindings:[{path:'<Gamepad>/buttonSouth'}]}],
        inputPaths:{$items:{},Gyroscope:[[-1,'gyro','Gyroscope','Gyroscope',null,[],[],
            'InputSystem.Gyroscope',4,0,'Default','System.Single',[0,0,96,'GYRO']]],DualShockGamepad:[[-1,'pad','DualShockGamepad','Pad',null,[],[],
            'InputSystem.DualShock.DualShockGamepad',4,0,'Default','System.Single',[0,0,224,'GPAD']]]},
        pointers:{},buffers:true,int64:true,inputEvents:{commands:{Signal:spec}},valueContracts:true,bindingDetails:true},[],
    {rumble:(...a)=>pulses.push(a),lightBar:(...a)=>lamps.push(a)});
    const api=(name,...a)=>s.actions.call(sys,name,null,a);
    const command=(d,msg)=>s.actions.call(device,'ExecuteCommand',d,[s.ref(msg,'value')],'Signal');
    const attach=fn=>{const f={$nativeDelegate:fn};api('add_onDeviceCommand',f);return ()=>api('remove_onDeviceCommand',f)};
    const pad=(d,name,...a)=>s.actions.call(game,name,d,a);
    const read=p=>new DataView(s.pointers.bytes(p,16).buffer);
    return {s,api,command,attach,pad,read,lamps,pulses};
}
const signal=(kind='ABCD',size=16)=>({value:{type:four(kind),size,low:0.25,high:0.5}});

test('Command hooks share mutable by-ref storage, short-circuit on zero and expire the borrowed address',()=>{
    const {s,api,attach,command,read}=lab(),d=api('AddDevice','Gamepad');
    const msg=signal(),seen=[];
    let pointer;
    const detach=attach((sender,p)=>{
        seen.push([1,sender===d,read(p).getInt32(0,true)]);
        s.pointers.store(s.pointers.add(p,8),'Single',.75);
        pointer=p;detach();
        return null;
    });
    attach((_,p)=>{seen.push([2,read(p).getFloat32(8,true)]);return 0});
    attach(()=>{seen.push([3]);return 777});
    assert.equal(command(d,msg),0);
    assert.deepEqual(seen,[[1,true,four('ABCD')],[2,.75]]);
    assert.equal(msg.value.low,.75);
    assert.throws(()=>read(pointer),e=>e.$type==='System.ObjectDisposedException');
    assert.equal(command(d,signal()),0);
    assert.deepEqual(seen.at(-1),[2,.25]);
});

test('Default dispatch validates bounds before and after the callback and never sends unrecognized bytes',()=>{
    const {api,s,command,attach,pulses}=lab(),d=api('AddDevice','Gamepad');
    assert.equal(command(d,signal()),-1);
    let count=0;
    attach((_,p)=>{count++;s.pointers.store(s.pointers.add(p,4),'Int32',64);return null});
    for(const n of [-1,0,7,17,2147483647])assert.equal(command(d,signal('RMBL',n)),-1);
    assert.equal(count,0);
    const msg=signal('RMBL');
    assert.equal(command(d,msg),-1);
    assert.equal(count,1);
    assert.equal(msg.value.size,64);
    assert.deepEqual(pulses,[]);
});

test('Virtual gamepads send clamped RMBL commands to hooks only and keep independent pause/resume state',()=>{
    const {s,api,pad,attach,read,pulses,lamps}=lab(),a=api('AddDevice','Gamepad'),b=api('AddDevice','DualShockGamepad');
    const events=[];
    attach((d,p)=>{
        const bytes=read(p);
        events.push([d===a?'A':'B',bytes.getInt32(0,true),bytes.getInt32(4,true),bytes.getFloat32(8,true),bytes.getFloat32(12,true)]);
        return null;
    });
    api('PauseHaptics');
    pad(a,'SetMotorSpeeds',-1,2);
    pad(b,'SetMotorSpeeds',.125,.375);
    api('PauseHaptics');api('ResumeHaptics');
    pad(b,'ResetHaptics');api('ResetHaptics');api('ResumeHaptics');
    const row=(id,l=0,r=0)=>[id,four('RMBL'),16,l,r];
    assert.deepEqual(events,[row('A',0,1),row('B',.125,.375),row('A'),row('B'),row('A',0,1),row('B',.125,.375),row('B'),row('A')]);
    s.actions.call('InputSystem.DualShock.DualShockGamepad','SetLightBarColor',b,[{r:1,g:0,b:0,a:1}]);
    assert.deepEqual(lamps,[]);assert.deepEqual(pulses,[]);
});

test('Hardware receives rewritten speeds without synthetic callback repeats on pulse renewal',()=>{
    const {s,pad,attach,pulses}=lab();
    s.actions.setGamepad({layout:'Gamepad'});s.tick(.02);
    const d=pad(null,'get_current');
    let calls=0;
    attach((_,p)=>{calls++;if(calls===1)return 42;
        if(calls===2)s.pointers.store(s.pointers.add(p,12),'Single',.875);
        return null;
    });
    pad(d,'SetMotorSpeeds',1,.25);
    assert.deepEqual(pulses,[]);
    pad(d,'SetMotorSpeeds',.5,.25);
    for(let i=0;i<16;i++)s.tick(.02);
    assert.equal(calls,2);
    assert.deepEqual(pulses,[[.5,.875,.35],[.5,.875,.35]]);
    pad(d,'ResetHaptics');
    assert.deepEqual(pulses.at(-1),[0,0,0]);
});

test('Device discovery, foreground-only disabling, successful sync and failed sync preserve Unity command ordering',()=>{
    const {api,attach,s}=lab(),seen=[];
    let sync=0;
    attach((_,p)=>{
        const view=new DataView(s.pointers.bytes(p,8).buffer);
        const tag=view.getInt32(0,true);
        seen.push(tag);
        if(tag===four('QENB')){s.pointers.store(s.pointers.add(p,8),'Byte',1);return 1}
        if(tag===four('SYNC'))return sync;
        return null;
    });
    const d=api('AddDevice','Gamepad');
    assert.deepEqual(seen.splice(0),['QENB','SYNC'].map(four));
    assert.equal(api('TrySyncDevice',d),1);
    api('DisableDevice',d,true);
    api('DisableDevice',d,true);
    api('EnableDevice',d);
    assert.deepEqual(seen.splice(0),['SYNC','SYNC'].map(four));
    sync=-1;
    api('DisableDevice',d);
    api('EnableDevice',d);
    assert.deepEqual(seen.splice(0),['DSBL','ENBL','SYNC','RSET'].map(four));
    api('ResetDevice',d,true);
    assert.deepEqual(seen.splice(0),[four('RSET')]);
    api('RemoveDevice',d);
    assert.throws(()=>api('TrySyncDevice',d),e=>e.$type==='System.InvalidOperationException');
    assert.throws(()=>api('TrySyncDevice',null),e=>e.$type==='System.ArgumentNullException');
});

test('Keyboard layouts are length-prefixed UTF-16 and text composition commands use Unity player byte widths',()=>{
    const {api,s,attach}=lab(),d=api('AddDevice','Keyboard'),events=[];
    const keyboard=(name,...args)=>s.actions.call('InputSystem.Keyboard',name,d,args);
    attach((_,p)=>{
        const bytes=new DataView(s.pointers.bytes(p,p.region.end).buffer);
        const kind=bytes.getInt32(0,true),size=bytes.getInt32(4,true);
        events.push([kind,size]);
        if(kind===four('KBLT')){
            const payload=new Uint8Array(10),v=new DataView(payload.buffer);
            v.setUint16(0,4,true);
            for(let i=0;i<4;i++)v.setUint16(2+i*2,'A中💡'.charCodeAt(i),true);
            s.pointers.transfer(s.pointers.add(p,8),payload,true);
        }else if(kind===four('IMEM'))events.at(-1).push(bytes.getUint8(8));
        else if(kind===four('IMEP'))events.at(-1).push(bytes.getFloat32(8,true),bytes.getFloat32(12,true));
        return 0;
    });
    assert.equal(keyboard('get_keyboardLayout'),'A中💡');
    assert.equal(keyboard('get_keyboardLayout'),'A中💡');
    keyboard('SetIMEEnabled',true);
    keyboard('SetIMECursorPosition',{x:3.75,y:41.5});
    keyboard('SetIMEEnabled',false);
    assert.deepEqual(events,[[four('KBLT'),264],[four('IMEM'),9,255],[four('IMEP'),16,3.75,41.5],[four('IMEM'),9,0]]);
});

test('Sensor requests can be handled by the device provider without inventing a sampling rate',()=>{
    const {api,s,attach}=lab(),d=api('AddDevice','Gyroscope');
    const rate=(name,...args)=>s.actions.call('InputSystem.Sensor',name+'_samplingFrequency',d,args);
    assert.throws(()=>rate('get'),e=>e.$type==='System.NotSupportedException');
    let value;
    const detach=attach((_,p)=>{
        const b=new DataView(s.pointers.bytes(p,12).buffer);
        const type=b.getInt32(0,true);
        if(type===four('SSPL'))value=b.getFloat32(8,true);
        if(type===four('SMPL'))s.pointers.store(s.pointers.add(p,8),'Single',value);
        return 0;
    });
    rate('set',90.125);
    assert.equal(rate('get'),90.125);
    detach();
    assert.throws(()=>rate('get'),e=>e.$type==='System.NotSupportedException');
});

test('Generic requests retain the exact installed device type as well as its control family',()=>{
    const {s,api,lamps,pulses,pad}=lab();
    const kind='InputSystem.DualShock.DualShockGamepad';
    const typed=s.actions.call(sys,'AddDevice',null,['First player'],kind);
    assert.equal(typed.name,'First player');
    assert.equal(typed.layout,'DualShockGamepad');
    assert.equal(typed.$type,kind);
    assert.equal(typed.device,'gamepad');
    assert.equal(s.actions.call(game,'get_current',null,[]),typed);
    assert.equal(s.actions.call(kind,'get_current',null,[]),typed);
    const ordinary=api('AddDevice','Gamepad');
    assert.equal(s.actions.call(game,'get_current',null,[]),ordinary);
    assert.equal(s.actions.call(kind,'get_current',null,[]),typed);
    pad(typed,'SetMotorSpeeds',.5,.75);
    assert.equal(pulses.length+lamps.length,0);
    api('RemoveDevice',typed);
    assert.equal(s.actions.call(kind,'get_current',null,[]),null);
    assert.throws(()=>s.actions.call(sys,'AddDevice',null,[null],'InputSystem.Wrong.DualShockGamepad'),/Cannot create/);
});
