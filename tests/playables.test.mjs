import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play,polyScene} from '../tools/runtime.mjs';

function fixture(key){
    const read=f=>readFileSync('Validation/Fixtures/'+key+'/'+f,'utf8');
    const doc=JSON.parse(read('scene.json'));
    const program=runInNewContext('('+read('methods.js')+')',{}, {timeout:2500});
    return {...play(null,new Map(),{},{doc,program}),reference:JSON.parse(read('reference.json'))};
}

test('ScriptPlayable matches the Unity Editor sequence of 16 synchronous calls',()=>{
    // GraphTrials calls Update in a loop without dispatching a player frame between calls.
    const {state,script,reference,logs}=fixture('graph');
    const driver=script('GraphProbe');
    state.invoke(driver,'Start');
    for(let i=0;i<16;i++)state.invoke(driver,'Update');
    assert.equal(reference.length,1781);
    assert.deepEqual(Array.from(driver.result),reference);
    assert.deepEqual(logs,[]);
});

test('Automatic playback matches Unity Play Mode GameTime, unscaled clock and deferred destruction',()=>{
    const {tick,state,script,reference}=fixture('clocks');
    const d=script('ClockDriver');
    assert.equal(reference.frames.length,15);
    for(const sample of reference.frames){
        state.time.timeScale=sample.scale;
        tick(1,sample.dt);
        assert.equal(d.completed,sample.number);
        assert.deepEqual(Array.from(d.stats),sample.events,'frame '+sample.number);
        d.record.forEach((v,i)=>assert.ok(Math.abs(v-sample.state[i])<.000001,'clock '+i+' at '+sample.number));
    }
    assert.equal(d.stats[3],1);
    assert.equal(d.stats[12],0);
});

test('Clip playables drive child transforms, weighted mixing and additive layers like the Unity Editor',()=>{
    const {tick,script,reference}=fixture('clips');
    const d=script('ClipProbe');
    tick(32);
    assert.ok(d.links);
    assert.equal(reference.length,192);
    assert.equal(d.result.length,192);
    d.result.forEach((v,i)=>assert.ok(Math.abs(v-reference[i])<.00001,'pose scalar '+i));
});

test('Override by clip and by name, restore the original and drive a second Animator added at runtime',()=>{
    const {tick,script,reference}=fixture('overrides');
    tick(12);
    const d=script('OverrideProbe');
    assert.deepEqual(Array.from(d.checks),reference.checks);
    assert.equal(d.state.length,17);
    d.state.forEach((v,i)=>assert.ok(Math.abs(v-reference.state[i])<.00001,'override '+i));
    assert.equal(d.positions.length,24);
    d.positions.forEach((v,i)=>assert.ok(Math.abs(v-reference.positions[i])<.00001,'sample '+i));
});

function api(){
    const s=polyScene({v:1,nodes:[],playables:true,types:{},animation:true,clipPlayables:true},[]);
    const run=(type,x)=>(name,...args)=>s.call('Playables.'+type,name,x,args);
    const graph=()=>run('PlayableGraph',null)('Create');
    const g=graph(),cmd=run('PlayableGraph',g);
    const playable=(h=g,inputs=0)=>run('Playable',null)('Create',h,inputs);
    const output=(h=g)=>run('ScriptPlayableOutput',null)('Create',h,'stage');
    return {s,g,graph,cmd,playable,output,call:run('PlayableExtensions',null),out:run('PlayableOutputExtensions',null)};
}

test('Handles distinguish defaults, valid copies and retired playables across graph boundaries',()=>{
    const {s,g,cmd,call,out,playable,output}=api();
    const bind=playable(),alias=s.val(bind),sink=output();
    out('SetSourcePlayable',sink,bind);
    assert.ok(call('IsValid',alias));
    assert.ok(call('IsNull',s.zero('Playables.Playable')));
    assert.ok(!call('IsNull',bind));
    assert.equal(cmd('GetTimeUpdateMode'),0);
    cmd('Destroy');
    assert.ok(!cmd('IsValid'));
    assert.ok(call('IsValid',alias));
    s.tick(1/60);
    assert.ok(!call('IsValid',alias));
    assert.ok(!call('IsNull',alias));
    assert.ok(!out('IsOutputValid',sink));
    assert.ok(g);
    assert.throws(()=>call('GetTime',alias));
    assert.throws(()=>cmd('Evaluate',0));
});

test('Wrong graph, invalid port, excessive allocation and cycles cannot corrupt a graph',()=>{
    const {cmd,graph,playable,call,out,output}=api();
    const a=playable(undefined,1),b=playable(undefined,1),foreign=playable(graph());
    assert.throws(()=>cmd('Connect',foreign,0,a,0));
    assert.throws(()=>out('SetSourcePlayable',output(),foreign));
    assert.throws(()=>call('SetInputCount',a,65536));
    assert.throws(()=>call('GetInput',b,-1));
    assert.throws(()=>call('SetSpeed',a,NaN));
    assert.ok(cmd('Connect',a,0,b,0));
    assert.ok(!cmd('Connect',b,0,a,0));
    assert.equal(cmd('GetRootPlayableCount'),1);
    assert.ok(call('IsNull',call('GetInput',a,0)));
    call('SetInputWeight',b,0,1.5);
    assert.equal(call('GetInputWeight',b,0),1.5);
    cmd('Disconnect',b,0);
    assert.equal(call('GetInputWeight',b,0),1);
    assert.equal(cmd('GetRootPlayableCount'),2);
    assert.ok(cmd('Connect',b,0,a,0));
    cmd('DestroySubgraph',a);
    assert.equal(cmd('GetPlayableCount'),0);
});

test('An output only clocks its connected branch. Seek holds once and propagates on request',()=>{
    const {cmd,playable,call,out,output}=api();
    const child=playable(),parent=playable(),unconnected=playable();
    const index=call('AddInput',parent,child,0,.5);
    assert.equal(index,0);
    out('SetSourcePlayable',output(),parent);
    call('SetSpeed',parent,2);
    call('SetSpeed',child,.5);
    call('SetTime',parent,.25);
    cmd('Evaluate',.125);
    assert.equal(call('GetTime',unconnected),0);
    assert.equal(call('GetTime',parent),.25);
    assert.equal(call('GetTime',child),.125);
    cmd('Evaluate',.125);
    assert.equal(call('GetTime',parent),.5);
    assert.equal(call('GetTime',child),.25);
    call('SetPropagateSetTime',parent,true);
    call('SetTime',parent,.75);
    cmd('Evaluate',.125);
    assert.equal(call('GetTime',parent),.75);
    assert.equal(call('GetTime',child),.75);
    call('Pause',parent);
    cmd('Evaluate',.25);
    assert.equal(call('GetTime',child),.75);
});

test('Director seeks, overlapping clips and lifecycle transitions match the Unity Editor',()=>{
    for(const hz of [20,60,120]){
        const {script,tick,reference}=fixture('director');
        tick(36,1/hz);
        const p=script('DirectorProbe');
        assert.equal(p.observed.length,294);
        assert.deepEqual(Array.from(p.observed),reference.observed);
        assert.equal(p.values.length,108);
        p.values.forEach((v,i)=>assert.ok(Math.abs(v-reference.values[i])<.00001,'director value '+i));
    }
});

test('Automatic Timeline play dispatches repeatable and once-only markers, including across a wrap',()=>{
    const {state,script,tick}=fixture('director');
    const p=script('DirectorProbe'),d=p.director;
    tick();
    p.phase=36;
    const call=(name,...args)=>state.call('Playables.PlayableDirector',name,d,args);
    call('Stop');
    call('set_timeUpdateMode',1);
    call('set_extrapolationMode',1);
    call('Play');
    for(let i=0;i<80;i++){
        tick(1,.0625);
        const t=(i%32)*.0625;
        assert.ok(Math.abs(call('get_time')-t)<.000001);
        assert.equal(p.pulses,+(i>=12)+ +(i>=24)+ +(i>=44)+ +(i>=76),'signal '+i);
        assert.equal(!!p.item.$node.active,t>=.5&&t<1.375,'activation '+i);
    }
    call('Pause');
    const paused=d.time;
    tick(2);
    assert.equal(paused,d.time);
    call('Resume');
    state.time.timeScale=0;
    tick(2);
    assert.equal(paused,d.time);
    call('set_timeUpdateMode',2);
    tick(1,.125);
    assert.equal(paused+.125,d.time);
    call('Stop');
    assert.equal(d.graph,null);
    assert.equal(call('get_time'),0);
});

test('XRI interface casts, mixed component order and quaternion math match the editor',()=>{
    const {script,tick,reference}=fixture('pose');
    tick();
    const d=script('PoseProbe');
    assert.deepEqual(Array.from(d.flags),reference.flags);
    assert.deepEqual(reference.flags.slice(0,13),[1,1,1,1,1,3,1,1,5,1,1,1,1]);
    assert.equal(d.values.length,196);
    d.values.forEach((v,i)=>assert.ok(Math.abs(v-reference.values[i])<.0001,'quaternion '+i));
});

test('Unity 6 palette, HTML parsing, HSV and HDR conversion match the editor',()=>{
    const {script,tick,reference}=fixture('palette');
    tick();
    const d=script('PaletteProbe');
    assert.deepEqual(Array.from(d.checks),reference.checks);
    assert.deepEqual(Array.from(d.text),reference.text);
    assert.equal(d.text.length,183);
    assert.equal(d.values.length,833);
    d.values.forEach((v,i)=>assert.ok(Math.abs(v-reference.values[i])<.00001,'value '+i));
});

test('Controller Playable retains independent parameters, blends state transitions and mixes with a clip',()=>{
    for(const rate of [30,72,120]){
        const {script,tick,reference,doc}=fixture('machine');
        assert.equal(doc.controllerLibrary.length,1);
        assert.equal(doc.clipLibrary.length,2);
        tick(32,1/rate);
        const d=script('MachineProbe');
        assert.deepEqual(Array.from(d.flags),reference.flags);
        assert.equal(d.values.length,194);
        d.values.forEach((v,i)=>assert.ok(Math.abs(v-reference.values[i])<.00001,'controller '+i));
    }
});

test('Timeline override tracks respect transform masks, ease weights and signal receiver edits',()=>{
    const {script,tick,reference}=fixture('layers');
    tick(64);
    const d=script('LayerProbe');
    assert.equal(d.flags.length,18);
    assert.deepEqual(Array.from(d.flags),reference.flags);
    assert.equal(d.values.length,320);
    d.values.forEach((v,i)=>assert.ok(Math.abs(v-reference.values[i])<.00001,'masked channel '+i));
});

test('Failed evaluations and invalid weights leave graph ports and time usable',()=>{
    const {cmd,call,playable,out,output}=api();
    const child=playable(),parent=playable(undefined,1);
    out('SetSourcePlayable',output(),parent);
    assert.throws(()=>cmd('Evaluate',Infinity));
    assert.throws(()=>call('ConnectInput',parent,0,child,0,NaN));
    assert.throws(()=>call('AddInput',parent,child,0,Number.MAX_VALUE));
    assert.equal(call('GetInputCount',parent),1);
    assert.ok(cmd('Connect',child,0,parent,0));
    cmd('Evaluate',.25);
    assert.equal(call('GetTime',child),.25);
    call('SetInputCount',parent,0);
    assert.ok(call('IsValid',call('GetOutput',child,0)));
    cmd('DestroyPlayable',parent);
    assert.ok(call('IsNull',call('GetOutput',child,0)));
});

test('DestroySubgraph releases long chains without recursion or retaining ports',()=>{
    const {cmd,call,playable}=api();
    const root=playable(undefined,1);
    let p=root;
    for(let i=0;i<2000;i++){
        const next=playable(undefined,1);
        assert.ok(cmd('Connect',next,0,p,0));
        p=next;
    }
    cmd('DestroySubgraph',root);
    assert.equal(cmd('GetPlayableCount'),0);
    assert.ok(!call('IsValid',p));
});

test('ScriptPlayable matches the Unity 6.7 player across frame boundaries',()=>{
    // Captured by ChronographTrial using the GraphProbe sequence in 16 separate frames.
    const expected=JSON.parse(readFileSync('Validation/Fixtures/graph/player.json','utf8'));
    assert.equal(expected.length,1883);
    for(const hz of [15,24,30,60,90,120]){
        const {tick,script}=fixture('graph');
        tick(20,1/hz);
        assert.deepEqual(Array.from(script('GraphProbe').result),expected,hz+' Hz');
    }
});
