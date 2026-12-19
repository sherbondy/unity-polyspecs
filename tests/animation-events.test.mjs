import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function rig({legacy=false,loop=true,events=[],handlers={},duplicates=1,receive,token=12}={}){
    const records=[],logs=[];
    const hooks={},program=[];
    for(const [name,kind] of Object.entries(handlers)){
        hooks[name]=[program.length,...(typeof kind==='string'?[kind]:kind)];
        program.push((s,args)=>{
            records.push([name,args[0].ordinal,args[1]]);
            receive?.(s,args,name);
        });
    }
    const scripts=Array.from({length:duplicates},(_,ordinal)=>({type:'Receiver',fields:{ordinal},enabled:!ordinal}));
    const state={name:'Move',full:'Base Layer.Move',motion:0,speed:1,weight:1,write:true,transitions:[]};
    const animator={legacy,play:true,parameters:[],clips:[{name:'Foot',time:1,loop,tracks:[],eventSource:token,events}],
        layers:[{name:'Base Layer',initial:0,weight:1,any:[],states:[state]}]};
    const doc={v:1,animation:true,animationEvents:true,types:{Receiver:{$events:hooks}},
        nodes:[{id:1,name:'Player',animator,scripts},{id:2,name:'Marker'}]};
    const s=polyScene(doc,program,{log:line=>logs.push(line)});
    const machine=s.map[1].animator;
    const clip=machine.asset.clips[0];
    const call=(type,object)=>(name,...args)=>s.call(type,name,object,args);
    const a=call(legacy?'Animation':'Animator',machine);
    const update=dt=>legacy?s.animation.update(machine,dt):a('Update',dt);
    const prop=(e,key)=>call('AnimationEvent',e)('get_'+key);
    const set=(e,key,value)=>call('AnimationEvent',e)('set_'+key,value);
    return {s,a,machine,clip,api:call('AnimationClip',clip),call,prop,set,records,logs,update};
}
const event=(functionName,time,extra)=>({functionName,time,...extra});

test('AnimationEvent describes a key, independently of its receiver and invocation',()=>{
    const {api,call,set,prop,clip}=rig();
    const key=call('AnimationEvent',null)('.ctor');
    for(const [name,value] of Object.entries({functionName:'',time:0,stringParameter:'',floatParameter:0,
        intParameter:0,objectReferenceParameter:null,messageOptions:0,isFiredByLegacy:0,isFiredByAnimator:0}))
        assert.equal(prop(key,name),value);
    const data={functionName:'Step',time:.75,stringParameter:'Bell',floatParameter:1.25,
        intParameter:-12,objectReferenceParameter:clip,messageOptions:1};
    for(const [name,value] of Object.entries(data))set(key,name,value);
    api('AddEvent',key);
    set(key,'data','other');
    set(key,'time',.6);
    assert.equal(prop(key,'stringParameter'),'other');
    const first=api('get_events')[0];
    for(const [name,value] of Object.entries(data))assert.equal(prop(first,name),value);
    set(first,'intParameter',222);
    assert.equal(prop(api('get_events')[0],'intParameter'),-12);
    assert.equal(prop(first,'data'),'Bell');
    api('set_events',[key,event('Whole',.1),event('Second',.6),event('Third',.6)]);
    api('AddEvent',event('Quick',.6));
    assert.deepEqual(Array.from(api('get_events'),e=>e.functionName),['Whole','Quick','Step','Second','Third']);
    assert.throws(()=>api('AddEvent',null),e=>e.$type==='System.ArgumentNullException');
    assert.throws(()=>api('set_events',[key,null]),e=>e.$type==='System.NullReferenceException');
    assert.equal(api('get_events').length,5);
    api('set_events',null);
    assert.equal(api('get_events').length,0);
});

test('The loop seam includes the last and the next zero, in that order, with independent data per component',()=>{
    const values=[],received=[];
    const {records,update,a,prop,api,clip}=rig({
        duplicates:2,handlers:{Receive:'event'},
        events:[event('Receive',0,{intParameter:10}),event('Receive',.1,{intParameter:11}),
            event('Receive',.6,{intParameter:12}),event('Receive',1,{intParameter:13})],
        receive(s,[,e]){
            values.push(e.intParameter);
            received.push(e);
            e.intParameter+=666;
        }
    });
    for(const dt of [0,.1,.05,.18,.3,.37,.08,.23,.98])update(dt);
    const ids=[10,11,12,13,10,11,12,13,10,11];
    assert.deepEqual(values,ids.flatMap(id=>[id,id]));
    assert.deepEqual(records.map(row=>row[1]),ids.flatMap(()=>[0,1]));
    assert.equal(new Set(received).size,records.length);
    const when=[0,.1,.63,1,1,1.31,2.29,2.29,2.29,2.29];
    for(const [i,e] of received.entries()){
        assert.equal(prop(e,'isFiredByAnimator'),1);
        assert.equal(prop(e,'isFiredByLegacy'),0);
        const st=prop(e,'animatorStateInfo'),info=prop(e,'animatorClipInfo');
        assert.equal(info.clip,clip);
        assert.equal(info.weight,1);
        assert.equal(st.fullPathHash,1718862356);
        assert.ok(Math.abs(st.normalizedTime-when[i>>1])<2e-6);
        info.weight=100;
        assert.equal(prop(e,'animatorClipInfo').weight,1);
    }
    const next=api('get_events');
    assert.deepEqual(Array.from(next,e=>e.intParameter),[10,11,12,13]);
    assert.ok(next.every(e=>!prop(e,'isFiredByAnimator')));
    api('set_events',[event('Receive',.33,{intParameter:88})]);
    a('set_fireEvents',0);update(.12);update(.99);
    assert.equal(records.length,20);
    a('set_fireEvents',1);update(.99);update(.99);
    assert.deepEqual(values.slice(-4),[88,88,88,88]);
});

test('An object parameter resolves to the live scene object, and missing receivers honor SendMessageOptions',()=>{
    const args={floatParameter:3.25,stringParameter:'left',intParameter:7,objectReferenceParameter:{$id:2,kind:'GameObject'}};
    const {s,update,records,logs}=rig({handlers:{Hit:'intParameter',Strength:'floatParameter',
        Caption:'stringParameter',Marker:'objectReferenceParameter',Bare:''},
        events:['Hit','Strength','Caption','Marker','Bare','Optional','Missing'].map((name,i)=>
            event(name,.05*i,{...args,messageOptions:name==='Optional'?1:0}))});
    update(.42);
    assert.equal(records.length,5);
    assert.deepEqual(records.map(row=>row[2]),[7,3.25,'left',s.component(s.map[2],'GameObject'),undefined]);
    assert.equal(logs.length,1);
    assert.match(logs[0],/Missing.*Player/);
});

test('Legacy Sample is silent. Ordinary playback provides the owning AnimationState',()=>{
    const {a,records,update,prop}=rig({legacy:true,handlers:{Receive:'event'},events:[event('Receive',.2)]});
    a('Sample');assert.equal(records.length,0);
    update(.3);
    const e=records[0][2];
    assert.equal(prop(e,'isFiredByAnimator'),0);
    assert.equal(prop(e,'isFiredByLegacy'),1);
    assert.equal(prop(e,'animationState'),a('get_Item','Move'));
});

test('A decimal clip duration and its single-precision edit share a terminal timestamp',()=>{
    // A JSON duration can parse just below the same time assigned by a
    // managed AnimationEvent. Sample an immediate exit on looping and one-shot clips.
    for(const duration of [.1,.2,.4,.6,.8,.9,1.1,1.6]){
        for(const looping of [false,true])for(const hz of [10,30,60]){
            const {machine,api,update,records}=rig({loop:looping,
                handlers:{Lock:'event',Unlock:'event'},events:[event('Lock',0),event('Unlock',duration)]});
            const layer=machine.layers[0];
            machine.clips[0].time=duration;
            const source=layer.current.state;
            const idle={...source,name:'Idle',full:'Base Layer.Idle',motion:-1,transitions:[]};
            layer.layer.states.push(idle);
            source.transitions=[{to:1,duration:0,exit:1,fixed:true,offset:0,conditions:[]}];
            // Exercise the same float conversion as a managed clip edit.
            api('set_events',api('get_events'));
            update(0);
            for(let i=0;i<Math.ceil((duration+.2)*hz);i++)update(1/hz);
            assert.equal(layer.current.state.name,'Idle');
            assert.deepEqual(records.map(r=>r[0]),['Lock','Unlock'],duration+'s '+hz+'Hz '+looping);
        }
    }
});
