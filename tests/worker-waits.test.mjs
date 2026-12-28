import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const entry=fn=>({id:{},args:0,$nativeDelegate:fn});
const T='System.Threading.Tasks.';
function sample(){
    const s=polyScene({v:1,nodes:[],scheduling:true,tasks:true,workQueue:true,collections:true,
        i64:true,civilTime:{cultures:{en:{name:'en'},fr:{name:'fr'},de:{name:'de'}},current:'en'}},[]);
    const call=(t,m,x,...args)=>s.call('System.Threading.'+t,m,x,args);
    const thread=()=>call('Thread','get_CurrentThread',null);
    const task=(name,t,args=[],sig='',flags=0)=>s.tasks.call(T+'Task',name,t,args,sig,flags);
    const run=fn=>task('Run',null,[entry(fn)],'System.Func`1',1);
    const result=t=>s.tasks.call(T+'Task`1','get_Result',t,[],'',1);
    const frame=()=>{s.workQueue.advance();s.scheduling.drain()};
    return {s,call,thread,task,run,result,frame};
}
test('Task.Result may finish a queued worker without ticking the game or dispatching a posted callback',()=>{
    const {s,call,thread,task,run,result,frame}=sample(),log=[];
    const main=thread(),ctx=s.scheduling.context();
    call('SynchronizationContext','Post',ctx,entry(()=>log.push('post')),null);
    const t=run(()=>{
        const parent=thread();
        log.push(s.scheduling.context(),parent!==main,call('Thread','get_IsThreadPoolThread',parent));
        const child=run(()=>{
            log.push(thread()!==parent,!!(call('Thread','get_ThreadState',parent)&32));
            return 7;
        });
        const v=result(child);
        log.push(thread()===parent);
        return v*2;
    });
    assert.equal(task('Wait',t,[0],'System.Int32'),0);
    assert.deepEqual(log,[]);
    assert.equal(result(t),14);
    assert.deepEqual(log,[null,true,1,true,true,true]);
    assert.equal(thread(),main);
    assert.equal(s.scheduling.context(),ctx);
    frame();frame();
    assert.deepEqual(log,[null,true,1,true,true,true,'post']);
    assert.equal(result(t),14);
});
test('WaitAny stops after the first completion, WaitAll reports a worker fault and zero-time polls do no work',()=>{
    const {s,task,run,result,frame}=sample(),events=[];
    const a=run(()=>events.push(1)),b=run(()=>events.push(2));
    const sig=T+'Task[]';
    assert.equal(task('WaitAny',null,[[a,b],0],sig+',System.Int32'),-1);
    assert.deepEqual(events,[]);
    assert.equal(task('WaitAny',null,[[b,a]],sig),1);
    assert.deepEqual(events,[1]);
    const failure=s.exception('missing','System.ArgumentException');
    const c=run(()=>{throw failure});
    assert.throws(()=>task('WaitAll',null,[[c,b,a]],sig),e=>e.$type==='System.AggregateException'&&
        e.errors.length===1&&e.errors[0]===failure);
    assert.throws(()=>result(c),e=>e.errors[0]===failure);
    frame();
    assert.deepEqual(events,[1,2]);
});
test('A wait can take a signal from a queued thread, the pool or a task exactly once',()=>{
    const {call,run,frame}=sample(),events=[];
    const make=()=>call('AutoResetEvent','.ctor',null,0);
    const [a,b,c]=[make(),make(),make()];
    const signal=x=>entry(()=>{events.push(x);call('EventWaitHandle','Set',x)});
    const t=call('Thread','.ctor',null,signal(a));
    call('Thread','Start',t);
    call('ThreadPool','QueueUserWorkItem',null,signal(b));
    run(signal(c).$nativeDelegate);
    assert.equal(call('WaitHandle','WaitOne',a,0),0);
    assert.equal(call('WaitHandle','WaitAll',null,[a,b,c],1000),1);
    assert.equal(call('Thread','Join',t,0),1);
    frame();
    assert.deepEqual(events,[a,b,c]);
    assert.equal(call('WaitHandle','WaitAny',null,[a,b,c],0),258);
});
test('Culture flows at submission, changes stay local and unsafe pool submissions use the default culture',()=>{
    const {s,call,run,result,frame}=sample(),log=[];
    const culture=(name,...args)=>s.call('System.Globalization.CultureInfo',name,null,args);
    const set=name=>culture('set_CurrentCulture',culture('GetCultureInfo',name));
    const get=()=>culture('get_CurrentCulture').culture.name;
    set('fr');
    const a=run(()=>{log.push(get());set('de');return get()});
    call('ThreadPool','UnsafeQueueUserWorkItem',null,entry(()=>log.push(get())),null);
    const t=call('Thread','.ctor',null,entry(()=>{log.push(get());set('de')}));
    call('Thread','Start',t);
    set('de');
    assert.equal(result(a),'de');
    set('fr');frame();
    assert.deepEqual(log,['fr','en','fr']);
    assert.equal(get(),'fr');
});
test('A synchronization-context scheduler stays on the main loop during a synchronous wait',()=>{
    const {s,thread,task,run,result,frame}=sample();
    const main=thread(),ctx=s.scheduling.context(),events=[];
    const executor=s.tasks.call(T+'TaskScheduler','FromCurrentSynchronizationContext',null,[],'',0);
    const prev=run(()=>1);
    const next=task('ContinueWith',prev,[entry(()=>events.push([main===thread(),ctx===s.scheduling.context()])),executor],
        'System.Action`1,'+T+'TaskScheduler',1);
    assert.throws(()=>result(next),e=>e.$type==='System.InvalidOperationException');
    assert.deepEqual(events,[]);
    frame();
    assert.deepEqual(events,[[true,true]]);
});
