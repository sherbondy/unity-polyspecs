import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const action=fn=>({$nativeDelegate:fn,id:{},args:0});
const builder='Awaitable+AwaitableAsyncMethodBuilder`1';
function setup(){
    const s=polyScene({v:1,nodes:[],scheduling:true,tasks:true,workQueue:true,
        awaitables:true,collections:true,i64:true},[]);
    const loop=s.scheduling;
    const invoke=(type,m,x,...args)=>s.awaits.call(type,m,x,args);
    const call=(x,m,...args)=>invoke(x.$type,m,x,...args);
    const bg=invoke('Awaitable','BackgroundThreadAsync',null);
    const ui=invoke('Awaitable','MainThreadAsync',null);
    const watch=(a,cb)=>call(a,'OnCompleted',action(cb));
    const task=(m,x,...args)=>s.tasks.call('System.Threading.Tasks.Task',m,x,args,'',0);
    const frame=()=>loop.drain();
    return {s,invoke,loop,bg,ui,call,watch,frame,task};
}
test('Unity thread awaits switch once, with immediate completion when already in the requested role',()=>{
    const {loop,bg,ui,call,watch,frame,invoke}=setup();
    const done=x=>call(x,'get_IsCompleted');
    const main=loop.thread,ctx=loop.context(),events=[];
    assert.equal(done(ui),1);assert.equal(done(bg),0);
    watch(bg,()=>{
        events.push([loop.isMain,loop.thread.pool,loop.context(),done(ui),done(bg)]);
        let rejected=0;
        for(const m of ['NextFrameAsync','WaitForSecondsAsync','FixedUpdateAsync','EndOfFrameAsync'])
            try{invoke('Awaitable',m,null)}catch(e){if(e.$type==='System.InvalidOperationException')rejected++}
        events.push(rejected);
        watch(ui,()=>events.push([loop.isMain,loop.thread===main,loop.context()===ctx,done(ui),done(bg)]));
    });
    assert.deepEqual(events,[]);
    frame();
    assert.deepEqual(events,[[false,true,null,0,1],4]);
    frame();
    assert.deepEqual(events,[[false,true,null,0,1],4,[true,true,true,1,0]]);
});
test('A user-defined Awaitable completes on its caller’s side of the player loop',()=>{
    const {loop,call,watch,frame,invoke}=setup();
    const a=invoke(builder,'Create',null);
    const result=call(a,'get_Task'),awaiter=call(result,'GetAwaiter'),events=[];
    watch(awaiter,()=>events.push([loop.isMain,call(awaiter,'GetResult')]));
    let b,second;
    loop.runWorker(null,()=>{
        call(a,'SetResult',47);
        events.push(call(result,'get_IsCompleted'));
        b=invoke(builder,'Create',null);
        second=call(call(b,'get_Task'),'GetAwaiter');
    });
    call(b,'SetResult',53);
    assert.equal(call(second,'get_IsCompleted'),0);
    watch(second,()=>events.push([loop.thread.pool,call(second,'GetResult')]));
    assert.deepEqual(events,[0]);
    frame();
    assert.deepEqual(events,[0,[true,47],[true,53]]);
});
test('A worker task returning to the Unity synchronization context cannot run a scene callback inside Result',()=>{
    const {s,loop,task,frame}=setup(),log=[];
    const t=task('Run',null,action(()=>log.push(loop.thread.pool)));
    const wait=task('GetAwaiter',t);
    s.tasks.call(wait.$type,'UnsafeOnCompleted',wait,[action(()=>log.push(loop.isMain))],'',0);
    task('Wait',t);
    assert.deepEqual(log,[true]);
    frame();
    assert.deepEqual(log,[true,true]);
});
test('A continuation that opts out of the Unity context can run in the pool',()=>{
    const {s,loop,task,frame}=setup(),events=[];
    const factory='System.Threading.Tasks.TaskCompletionSource`1';
    const owner=s.tasks.call(factory,'.ctor',null,[],'',1);
    const config=task('ConfigureAwait',owner.task,0);
    const wait=s.tasks.call(config.$type,'GetAwaiter',config,[],'',1);
    s.tasks.call(wait.$type,'UnsafeOnCompleted',wait,[action(()=>events.push([loop.isMain,loop.thread.pool]))],'',1);
    s.tasks.call(factory,'SetResult',owner,[6],'',1);
    assert.deepEqual(events,[]);
    frame();
    assert.deepEqual(events,[[false,true]]);
});
test('One-shot completion sources run synchronously and teardown detaches scheduled work',()=>{
    const {loop,call,invoke,watch,bg,frame}=setup(),events=[];
    const a=invoke('AwaitableCompletionSource','.ctor',null);
    watch(call(call(a,'get_Awaitable'),'GetAwaiter'),()=>events.push(loop.isMain));
    loop.runWorker(null,()=>call(a,'SetResult'));
    watch(bg,()=>events.push('leaked'));
    assert.deepEqual(events,[false]);
    loop.close();frame();
    assert.deepEqual(events,[false]);
});
