import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import vm from 'node:vm';
import {randomBytes} from 'node:crypto';
import {pkg,polyScene} from '../tools/runtime.mjs';

function fixture({opt=true,rate=48000,input=null,ar=false}={}){
    const log={opens:[],reads:0,ends:0};
    const frames=[];
    const provider=input||{open(hz){
        log.opens.push(hz);
        return {rate,read(){
            log.reads++;
            const x=frames.shift();
            if(x instanceof Error)throw x;
            if(!x)return null;
            return {samples:new Float32Array(x),count:x.length};
        },close(){log.ends++}};
    }};
    const v=opt?'local':'off';
    const s=polyScene({v:1,nodes:[],mediaAccess:true,scenes:[{index:0,name:'Entry',path:'Assets/Entry.unity'}],
        types:{},buffers:true,guids:true,int64:true,collections:true,valueContracts:true,awaitables:true,scheduling:true,
        ar:ar?{camera:v}:null,voices:{sampleRate:48000,groups:[],clips:[],sampleData:true,microphone:v}},
    [],{random:randomBytes,microphone:provider,environment:{camera:{
        streams:()=>[{width:4,height:2,fps:30,format:1}],start(){assert.fail('Permission checks must not capture')}
    }}});
    const call=(name,...args)=>s.call('Microphone',name,null,args);
    const auth=(mask,type='Application')=>s.call(type,'HasUserAuthorization',null,[mask]);
    const tick=()=>s.tick(1/60);
    function samples(clip,first,count){
        const data=new Array(count).fill(0);
        assert.equal(s.call('AudioClip','GetData',clip,[data,first]),1);
        return data;
    }
    return {s,call,log,frames,tick,auth,samples,provider};
}

test('Microphone opt-in gates discovery, validates requests and returns actual mono AudioClips',()=>{
    const disabled=fixture({opt:false});
    assert.equal(disabled.call('get_devices').length,0);
    assert.throws(()=>disabled.call('Start',null,0,1,16000),/device/);
    assert.equal(disabled.log.opens.length,0);
    const {s,call,log}=fixture(),devices=call('get_devices');
    assert.equal(devices.length,1);
    const caps={};
    call('GetDeviceCaps',devices[0],s.ref(caps,'min'),s.ref(caps,'max'));
    assert.deepEqual(caps,{min:0,max:0});
    assert.equal(call('IsRecording',null),0);
    assert.throws(()=>call('Start','unknown',0,1,16000),/device/);
    assert.throws(()=>call('Start',null,0,3601,16000),/duration/);
    assert.throws(()=>call('Start',null,0,1,0),/rate/);
    assert.equal(log.opens.length,0);
    const clip=call('Start','',false,2,16000);
    assert.deepEqual([clip.frequency,clip.channels,clip.samples,clip.length],[16000,1,32000,2]);
    assert.equal(call('IsRecording',devices[0]),1);
    assert.equal(call('IsRecording','unknown'),0);
    assert.throws(()=>call('Start',null,0,3600,48000),/streaming/);
    assert.equal(call('IsRecording',''),1);
    call('End','unknown');assert.equal(log.ends,0);
    call('End',null);call('End',devices[0]);
    assert.equal(log.ends,1);assert.equal(call('IsRecording',null),0);
});

test('Loop wrap, clipping, end and destruction share AudioClip storage without playing anything',()=>{
    const {s,call,log,frames,tick,samples}=fixture();
    const clip=call('Start',null,1,1,48000);
    frames.push(new Float32Array(47998),[1.2,-2,.25,NaN]);
    tick();assert.equal(call('GetPosition',''),47998);
    tick();assert.equal(call('GetPosition',null),2);
    assert.deepEqual(samples(clip,47998,4),[1,-1,.25,0]);
    const other=call('Start',null,0,1,48000);
    assert.equal(log.ends,1);
    s.call('Object','Destroy',null,[clip]);
    assert.equal(call('IsRecording',null),1);
    frames.push(new Float32Array(48000).fill(.375));
    tick();
    assert.equal(call('IsRecording',null),0);
    assert.equal(log.ends,2);
    assert.deepEqual(samples(other,47998,3),[.375,.375,.375]);
    const last=call('Start',null,1,1,48000);
    s.call('Object','Destroy',null,[last]);
    tick();assert.equal(log.ends,3);assert.equal(call('GetPosition',null),0);
});

test('Fractional sample rates preserve phase, duration and values across arbitrary host buffers',()=>{
    for(const [rate,hz] of [[48000,16000],[44100,16000],[16000,44100],[48000,44100],[44100,48000]]){
        const {call,tick,frames,samples}=fixture({rate});
        const clip=call('Start',null,0,2,hz);
        let count=0;
        for(const n of [1,11,458,0,147,3007,25,813]){
            frames.push(new Float32Array(n).fill(.125));count+=n;tick();
            assert.equal(call('GetPosition',null),Math.floor(count*hz/rate));
        }
        const end=call('GetPosition',null);
        assert.deepEqual(samples(clip,end-2,3),[.125,.125,0]);
        call('End',null);
    }
    const {call,tick,frames,samples}=fixture();
    const clip=call('Start',null,0,1,16000);
    frames.push([.25,.25],[1,-.25],[-.25,-1]);tick();tick();tick();
    assert.deepEqual(samples(clip,0,2),[.5,-.5]);
});

test('Suspending a Lens stops capture without resuming automatically or discarding completed samples',()=>{
    const {s,call,log,frames,tick,samples,auth}=fixture();
    const clip=call('Start',null,1,1,48000);
    frames.push([.75]);tick();s.pause(true);
    assert.equal(log.ends,1);assert.equal(call('IsRecording',''),0);
    assert.equal(auth(2),0);
    s.pause(false);tick();
    assert.equal(log.opens.length,1);assert.deepEqual(samples(clip,0,2),[.75,0]);
    call('Start',null,1,1,48000);frames.push(Error('disconnected'));tick();
    assert.equal(log.ends,2);assert.equal(auth(2),0);
    call('Start',null,1,1,48000);s.sounds.close();
    assert.equal(log.ends,3);assert.equal(auth(2),0);
});

test('Permission operations finish after one update and never start capture on a capability check',()=>{
    for(const opt of [false,true]){
        const {s,tick,auth,log}=fixture({opt,ar:true});
        assert.equal(auth(1),+opt);assert.equal(auth(2,'Device.Application'),+opt);
        assert.equal(auth(3),+opt);assert.equal(auth(4),0);
        const op=s.call('Application','RequestUserAuthorization',null,[3]);
        assert.equal(op.isDone,0);
        const results=[];
        const cb={$nativeDelegate:x=>results.push([x===op,x.progress,auth(3)])};
        s.call('AsyncOperation','add_completed',op,[cb]);
        tick();tick();
        assert.equal(op.isDone,1);assert.deepEqual(results,[[true,1,+opt]]);
        s.call('AsyncOperation','add_completed',op,[cb]);
        assert.equal(results.length,2);
        assert.equal(log.opens.length,0);
    }
});

test('Lens audio adapter reads only valid frames, uses the negotiated rate and releases its provider',()=>{
    const source=readFileSync(resolve(pkg,'Runtime~/lensMicrophone.js'),'utf8');
    const make=vm.runInNewContext(source+';polyLensMicrophone');
    let opens=0,stops=0,length=4;
    const host={maxFrameSize:32,start(){opens++},stop(){stops++},
        set sampleRate(r){assert.equal(r,16000)},get sampleRate(){return 48000},
        getAudioFrame(dst){dst.set([.25,.25,1,-1,-1,-1]);return {x:length}}};
    assert.equal(make(null),null);
    const {call,tick,samples}=fixture({input:make({control:host})});
    assert.equal(opens,0);
    const clip=call('Start','',1,1,16000);tick();
    assert.equal(call('GetPosition',''),1);
    assert.deepEqual(samples(clip,0,2),[.5,0]);
    length=45;tick();
    assert.equal(call('IsRecording',''),0);
    assert.equal(opens,1);assert.equal(stops,1);
});
