import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play,polyScene} from '../tools/runtime.mjs';

function fixture(){
    const types={$services:{
        'Playables.INotificationReceiver':{User:{OnNotify:0}},
        'Playables.INotification':{Data:{get_id:1}},
    }};
    const log=[];
    const s=polyScene({v:1,nodes:[],playables:true,types},[
        (s,[x,p,n,c])=>{log.push([x,p.$handle,n,c]);x.onNotify?.()},
        (_,args)=>({name:args[0].label})
    ]);
    const call=(api,x)=>(name,...args)=>s.call('Playables.'+api,name,x,args);
    const graph=call('PlayableGraph',null)('Create'),run=call('PlayableGraph',graph);
    const ext=call('PlayableOutputExtensions',null);
    const play=call('Playable',null)('Create',graph,0);
    function output(){
        const o=call('ScriptPlayableOutput',null)('Create',graph,'main');
        ext('SetSourcePlayable',o,play);
        return o;
    }
    return {log,s,call,run,ext,play,output};
}
test('ordinary notification objects and receiver lists follow Unity output queue order',()=>{
    const {log,s,call,run,ext,play,output}=fixture();
    const x={$type:'User',name:'first'},y={$type:'User',name:'second'},payload={$type:'Data',label:'Start'};
    const a=output(),b=output();
    for(const who of [x,y,x])ext('AddNotificationReceiver',a,who);
    assert.deepEqual(Array.from(ext('GetNotificationReceivers',a)),[x,y]);
    assert.deepEqual(Array.from(ext('GetNotificationReceivers',b)),[]);
    assert.equal(call('INotification',payload)('get_id').name,'Start');
    ext('GetNotificationReceivers',a).pop();
    ext('PushNotification',a,play,payload,null);
    assert.deepEqual(log,[]);
    run('Evaluate',0);
    assert.deepEqual(log.splice(0),[[x,play.$handle,payload,null],[y,play.$handle,payload,null]]);
    ext('RemoveNotificationReceiver',a,x);
    ext('RemoveNotificationReceiver',a,x);
    ext('AddNotificationReceiver',b,x);
    const context={id:23};
    ext('PushNotification',a,play,payload,context);
    ext('PushNotification',b,play,payload);
    run('Evaluate',.125);
    assert.deepEqual(log.splice(0),[[y,play.$handle,payload,context],[x,play.$handle,payload,null]]);
    call('INotificationReceiver',x)('OnNotify',play,payload,context);
    assert.deepEqual(log.splice(0),[[x,play.$handle,payload,context]]);
    run('Destroy');
    s.tick(.125);
    assert.throws(()=>ext('GetNotificationReceivers',a));
});

function timeline(){
    const read=f=>readFileSync('Validation/Fixtures/director/'+f,'utf8');
    const doc=JSON.parse(read('scene.json'));
    const program=runInNewContext('('+read('methods.js')+')');
    const seen=[];
    const methods={};
    for(const k of ['OnControlTimeStart','SetTime','OnControlTimeStop'])
        methods[k]=program.push((s,[x,v])=>seen.push(k==='SetTime'?v:k))-1;
    doc.types.$services={
        'Timeline.ITimeControl':{Control:methods},
        'Playables.INotificationReceiver':{Listener:{OnNotify:program.push((s,[r,p,n,c])=>seen.push([n.name,c,p.$handle?.valid]))-1}},
        'Timeline.INotificationOptionProvider':{Cue:{get_flags:program.push((s,[m])=>m.once?4:0)-1}}
    };
    const {state,script,tick}=play(null,new Map(),{},{doc,program});
    const probe=script('DirectorProbe'),d=probe.director;
    const call=(name,...args)=>state.call('Playables.PlayableDirector',name,d,args);
    tick();
    probe.phase=36;
    call('Stop');
    call('set_timeUpdateMode',1);
    call('set_extrapolationMode',1);
    return {state,probe,d,tick,call,seen};
}
test('Timeline preserves ordinary markers and dispatches start, boundary, repeated and once-only notifications',()=>{
    const {d,tick,call,seen}=timeline();
    const cue=(name,time,once=false)=>({name,time,once,$type:'Cue',$marker:true,$notification:true});
    const end=cue('end',d.asset.duration+1e-12),skip={...cue('skip',.2),$notification:false};
    const markers=[end,skip,cue('once',.5,true),cue('begin',0),cue('repeat',.75)];
    d.asset.tracks=[];
    d.asset.markerTrack={clips:[],markers,kind:'signals',name:'Marks'};
    d.$node.scripts.push({$type:'Listener',$node:d.$node});
    call('Play');
    tick();
    assert.deepEqual(seen.splice(0),[['begin',null,true]]);
    for(let i=0;i<9;i++)tick(1,.125);
    assert.deepEqual(seen.splice(0),[['once',null,true],['repeat',null,true]]);
    for(let i=0;i<15;i++)tick(1,.125);
    assert.deepEqual(seen.splice(0),[['end',null,true],['begin',null,true],['repeat',null,true]]);
    assert.equal(markers[0],end);
    assert.equal(markers[1],skip);
    call('Stop');
});
test('Control clips resolve exposed targets, use local speed and release the original active state',()=>{
    const {d,probe,tick,call,seen,state}=timeline();
    const host=probe.item.$node;
    host.scripts.push({$type:'Control',$node:host});
    state.enable(host,false);
    d.properties.set('Actor',probe.item);
    const asset={$control:true,active:true,postPlayback:2,updateITimeControl:true,sourceGameObject:{exposedName:{name:'Actor'}}};
    const clip={asset,start:.25,end:.75,clipIn:.5,duration:.5,timeScale:2,pre:'None',post:'None'};
    d.asset.markerTrack=null;
    d.asset.tracks=[{clips:[clip],markers:[],kind:'control',name:'Actions'}];
    call('Play');
    tick();
    assert.deepEqual(seen,[]);
    tick(3,.125);
    assert.deepEqual(seen,['OnControlTimeStart',.5,.75]);
    assert.equal(!!host.active,true);
    tick(3,.125);
    assert.deepEqual(seen.slice(3),[1,1.25,'OnControlTimeStop']);
    assert.equal(!!host.active,false);
    call('Stop');
    assert.equal(seen.length,6);
});
