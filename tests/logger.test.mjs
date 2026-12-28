import assert from 'node:assert/strict';
import test from 'node:test';
import {polyScene} from '../tools/runtime.mjs';

function run(types={},program=[]){
    const messages=[];
    const state=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],
        nodes:[{id:1,name:'Log'}],host:{},types},program,{log:x=>messages.push(x)});
    return {call:state.call,state,messages};
}

test('The default ILogger and log handler are lazy, shared per game and reachable through either getter',()=>{
    const counts=[0,0],types={$logger:{output:0,create:1,calls:[2,3]}};
    const code=[
        (_,[sink])=>{counts[0]++;sink.events=[]},
        (_,[logger,sink])=>{counts[1]++;logger.sink=sink},
        (s,[message])=>s.call('Debug','get_unityLogger',null,[]).sink.events.push(['msg',message]),
        (s,[message,context])=>s.call('Debug','get_unityLogger',null,[]).sink.events.push(['obj',message,context])
    ];
    const a=run(types,code),b=run(types,code);
    assert.deepEqual(counts,[0,0]);
    const context={name:'player'};
    a.call('Debug','Log',null,['first'],0);
    a.call('Debug','Log',null,['second',context],1);
    const logger=a.call('Debug','get_unityLogger',null,[]);
    assert.equal(logger,a.call('Debug','get_logger',null,[]));
    assert.equal(logger.$type,'Logger');
    assert.equal(logger.sink.$type,'DebugLogHandler');
    assert.deepEqual(logger.sink.events,[['msg','first'],['obj','second',context]]);
    assert.deepEqual(counts,[1,1]);
    assert.notEqual(logger,b.call('Debug','get_unityLogger',null,[]));
    assert.deepEqual(counts,[2,2]);
    assert.deepEqual(a.messages,[]);
    assert.deepEqual(b.messages,[]);
});

test('Default sink forwards the underlying category to Application without reentering callbacks',()=>{
    const seen=[];
    const {call,state,messages}=run({},[(s,args)=>{
        seen.push(Array.from(args));
        s.call('DebugLogHandler','Internal_Log',null,[3,0,'nested',null]);
    }]);
    call('Application','add_logMessageReceived',null,[{id:0}]);
    call('DebugLogHandler','Internal_Log',null,[2,1,'pace',null]);
    call('DebugLogHandler','Internal_LogException',null,[state.exception('miss'),null]);
    assert.deepEqual(seen,[['pace','',2],['miss','',4]]);
    assert.deepEqual(messages,['pace','nested','miss','nested']);
});

test('Lightweight paths preserve the log category and ignore successful assertions without a logger table',()=>{
    const {messages,call}=run();
    call('Debug','Log',null,['start'],0);
    call('Debug','Assert',null,[1,'skip'],1);
    call('Debug','Assert',null,[0,'failed'],1);
    assert.deepEqual(messages,['start','failed']);
});
