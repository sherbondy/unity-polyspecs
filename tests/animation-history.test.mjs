import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function fixture(){
    const nodes=[];
    for(const id of [1,3]){
        const clips=['Left','Right'].map((name,i)=>({name,time:1,loop:true,events:[],tracks:[
            {id:id+1,key:'p.x',values:[0,i?-4:4]},
            {id:id+1,key:'s.z',values:[1,3]}
        ]}));
        const states=clips.map(({name},motion)=>({name,full:'Gate.'+name,speed:1,motion,write:true,transitions:[]}));
        const animator={clips,parameters:[{name:'ID',value:0,hash:23}],layers:[{name:'Gate',states,weight:1,any:[],initial:0}]};
        nodes.push({id,animator},{id:id+1,name:'Post',parent:id});
    }
    const s=polyScene({v:1,nodes,animation:true,animationHistory:true},[]);
    return id=>{
        const c=s.map[id].animator,n=s.map[id+1];
        const call=(name,...args)=>s.call('Animator',name,c,args);
        const update=(t=.125)=>call('Update',t);
        const seek=t=>{call('set_playbackTime',t);update(0)};
        const read=()=>[n.p.x,n.s.z,call('GetCurrentAnimatorStateInfo',0).normalizedTime,call('GetInteger','ID'),call('IsInTransition',0)];
        return {s,c,n,call,update,seek,read};
    };
}
test('A circular take keeps the last updates and remains independent of new edits',()=>{
    const {call,n,update,read,seek}=fixture()(1),frames=[];
    call('StartRecording',3);
    assert.equal(call('get_recorderMode'),2);
    for(let i=0;i<7;i++){
        call('SetInteger','ID',18000001+i);
        update();
        frames.push([call('get_recorderStopTime'),read()]);
    }
    call('StopRecording');
    assert.equal(call('get_recorderMode'),0);
    const [first,mid,last]=frames.slice(-3);
    assert.equal(call('get_recorderStartTime'),first[0]);
    assert.equal(call('get_recorderStopTime'),last[0]);
    assert.notEqual(first[1][0],last[1][0]);
    call('StartPlayback');
    for(const [t,value] of [last,first,last,mid]){
        call('SetInteger','ID',-50);n.p.x=-10;
        seek(t);
        assert.equal(call('get_recorderMode'),1);
        assert.equal(call('get_playbackTime'),t);
        assert.deepEqual(read(),value);
    }
    update(1);
    assert.deepEqual(read(),mid[1]);
    call('StopPlayback');update();
    assert.equal(call('get_recorderMode'),0);
    assert.notDeepEqual(read(),mid[1]);
});
test('Open-ended takes and a new recording never share another Animator’s state',()=>{
    const actor=fixture(),x=actor(1),y=actor(3);
    x.call('StartRecording',0);y.call('StartRecording',1);
    for(let i=0;i<40;i++){x.update(.0625);y.update(.125)}
    x.call('StopRecording');y.call('StopRecording');
    assert.equal(x.call('get_recorderStopTime')-x.call('get_recorderStartTime'),39/16);
    assert.equal(y.call('get_recorderStartTime'),y.call('get_recorderStopTime'));
    y.call('StartPlayback');x.call('StartRecording',3);x.update();
    assert.equal(y.call('get_recorderMode'),1);
    assert.equal(x.call('get_recorderMode'),2);
    x.call('StartPlayback');
    assert.equal(x.call('get_recorderMode'),2);
    y.call('Rebind');
    assert.equal(y.call('get_recorderMode'),0);
});
test('Forward and backward seeks restore both sides of a transition',()=>{
    const {call,update,seek,read}=fixture()(1),points=[];
    call('StartRecording',10);
    for(let i=0;i<9;i++){
        if(i===2)call('CrossFade','Right',.5,0,0);
        update();
        points.push([call('get_recorderStopTime'),[...read(),call('GetNextAnimatorStateInfo',0).normalizedTime]]);
    }
    assert.ok(points.some(x=>x[1][4]));
    call('StopRecording');call('StartPlayback');
    for(const [t,value] of points.reverse()){
        seek(t);
        assert.deepEqual([...read(),call('GetNextAnimatorStateInfo',0).normalizedTime],value);
    }
});

test('Recording starts at its first sample and scrubbing retains discrete parameters from the preceding key',()=>{
    const {call,update,read,seek}=fixture()(1);
    call('StartRecording',5);
    assert.deepEqual([call('get_recorderStartTime'),call('get_recorderStopTime')],[-1,-1]);
    for(const [duration,id] of [[.25,9],[.125,14],[.25,25]]){
        call('SetInteger','ID',id);update(duration);
    }
    call('StopRecording');
    assert.deepEqual([call('get_recorderStartTime'),call('get_recorderStopTime')],[0,.375]);
    call('StartPlayback');
    seek(.09375);
    assert.deepEqual(read(),[1.375,1.6875,.34375,9,0]);
    seek(.125);
    assert.equal(read()[3],14);
    call('StopPlayback');
    call('StartRecording',3);update();update();update();call('StopRecording');
    call('StartPlayback');
    assert.equal(call('get_playbackTime'),.125);
});
test('A cross-fade seek samples both clip clocks before blending and never pre-enters a transition',()=>{
    const {call,update,seek,read}=fixture()(1);
    call('StartRecording',12);
    for(let i=0;i<10;i++){
        if(i===4)call('CrossFade','Right',.375,0,0);
        update(i%2?.125:.0625);
    }
    call('StopRecording');call('StartPlayback');
    seek(.34375);
    assert.equal(read()[4],0);
    assert.equal(read()[2],.40625);
    assert.equal(read()[0],1.625);
    seek(.4375);
    assert.equal(read()[4],1);
    assert.equal(read()[2],.5);
    assert.ok(Math.abs(read()[0]-1.25)<1e-6);
    assert.equal(call('GetNextAnimatorStateInfo',0).normalizedTime,.0625);
    seek(.546875);
    assert.ok(Math.abs(read()[0]-.484375)<1e-6);
    // The following recorded sample has already retired the first state.
    seek(.65625);
    assert.equal(read()[4],1);
    assert.equal(read()[2],.71875);
    assert.equal(call('GetNextAnimatorStateInfo',0).normalizedTime,.28125);
    seek(.6875);assert.equal(read()[4],0);
    seek(.6015625);
    assert.equal(read()[2],.6640625);
    assert.equal(call('GetNextAnimatorStateInfo',0).normalizedTime,.2265625);
});
