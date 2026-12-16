import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';
import {validateTasks} from '../tools/task-evidence.mjs';
import {compareTrace} from '../tools/package-traces.mjs';

const T='System.Threading.Tasks.',C='System.Runtime.CompilerServices.';
const read=name=>JSON.parse(readFileSync('Validation/'+name+'.json'));
const body=f=>({id:{},args:0,receiver:null,$nativeDelegate:f});
const invalid=type=>e=>e.$type==='System.'+type;
const ordinary={v:1,nodes:[],scheduling:true,collections:true,tasks:true,awaitables:true,i64:true,valueContracts:true};
function client(host={}){
    const s=polyScene({...ordinary},[],host);
    const call=(name,member,x,args=[],params='',generic=0)=>s.tasks.call(T+name,member,x,args,params,generic);
    const tcs=(deferred=false)=>call('TaskCompletionSource`1','.ctor',null,[deferred?64:0],T+'TaskCreationOptions',1);
    const set=(owner,v,op='SetResult')=>call('TaskCompletionSource`1',op,owner,[v]);
    const wait=(task,f)=>{
        const h=call('Task`1','GetAwaiter',task,[],'',1);
        s.tasks.call(C+'TaskAwaiter`1','UnsafeOnCompleted',h,[body(f)],'',1);
    };
    const task=(op,args=[],sig='',g=0)=>call('Task',op,null,args,sig,g);
    const after=(n,token)=>task('Delay',token?[n,token]:[n]);
    const control=(action,owner,...args)=>s.scheduling.call('System.Threading.CancellationTokenSource',action,owner,args);
    const tick=(dt=.01)=>s.tick(dt);
    const awaitable=(op,...args)=>s.awaits.call('Awaitable',op,null,args);
    const listen=(x,f)=>s.awaits.call('Awaitable+Awaiter','OnCompleted',awaitableInstance(x),[body(f)]);
    const awaitableInstance=x=>s.awaits.call('Awaitable','GetAwaiter',x,[]);
    return {s,call,tcs,set,wait,task,after,control,tick,awaitable,listen,awaitableInstance};
}

test('the reference includes frame end in three rendering players and a signed standalone Lens',()=>{
    const r=read('tasks'),p=read('simulator/tasks');
    assert.equal(validateTasks(r,p).checks,106);
    for(const mutate of [x=>x.runs.pop(),x=>x.runs[0].status='failed',x=>x.source['Runtime/TaskTrial.cs']='',
        x=>x.unity='different',x=>x.packageSha256='',x=>x.checks--]){
        const copy=structuredClone(r);
        mutate(copy);assert.throws(()=>validateTasks(copy,p));
    }
    for(const mutate of [x=>x.checkpoints.pop(),x=>x.diagnostics=[],x=>x.errors++,x=>x.signatureVerified=false]){
        const copy=structuredClone(p);
        mutate(copy);assert.throws(()=>validateTasks(r,copy));
    }
});

test('ordinary builders work through unmodified async and tween package bodies',()=>{
    for(const [name,expected] of [['asyncflow',15],['curves',1518]]){
        const proof=read('simulator/pkg-'+name);
        const m=compareTrace(name,proof);
        assert.equal(proof.comparison.count,expected);
        assert.deepEqual(m,proof.comparison.metrics);
        assert(m.max<=.0001);
        const altered=structuredClone(proof),bytes=Buffer.from(proof.comparison.simulator,'base64');
        bytes.writeFloatLE(bytes.readFloatLE(4)+.01,4);
        altered.comparison.simulator=bytes.toString('base64');
        assert.throws(()=>compareTrace(name,altered));
    }
});

test('multiple continuations preserve registration order, inline completion and continuation queue ownership',()=>{
    const {tcs,set,wait,tick,call}=client();
    const regular=tcs(),deferred=tcs(true),events=[];
    wait(regular.task,()=>events.push('first'));
    wait(regular.task,()=>events.push('second'));
    wait(deferred.task,()=>events.push('posted'));
    set(deferred,12);set(regular,11);
    assert.deepEqual(events,['first','second']);
    wait(regular.task,()=>events.push('late'));
    assert.equal(set(regular,0,'TrySetResult'),0);
    assert.throws(()=>set(regular,0),invalid('InvalidOperationException'));
    assert.equal(call('Task`1','get_Result',regular.task),11);
    tick();tick();
    assert.deepEqual(events,['first','second','posted','late']);
});

test('WhenAny releases losing registrations and WhenAll preserves input order, duplicates and fault precedence',()=>{
    const {s,tcs,set,task,call}=client();
    const a=tcs(),b=tcs(),c=tcs();
    const group=task('WhenAll',[[b.task,a.task,b.task]],'',1);
    const first=task('WhenAny',[[a.task,b.task,c.task]],'',1);
    assert.equal(c.task.waiting.length,1);
    set(a,1);assert.equal(first.output,a.task);
    assert.equal(c.task.waiting.length,0);
    set(b,2);assert.deepEqual(Array.from(group.output),[2,1,2]);
    const one=tcs(),two=tcs(),error=s.exception('failed','System.FormatException');
    const pending=task('WhenAll',[[one.task,two.task]],'',1);
    set(one,null,'SetCanceled');
    assert.equal(call('Task','get_IsCompleted',pending),0);
    set(two,error,'SetException');
    assert.equal(call('Task','get_IsFaulted',pending),1);
    assert.throws(()=>call('Task`1','get_Result',pending),e=>e.$type==='System.AggregateException'&&e.inner===error);
    assert.throws(()=>task('WhenAny',[[]]),invalid('ArgumentException'));
    assert.throws(()=>task('WhenAll',[[a.task,null]]),invalid('ArgumentException'));
});

test('wall-clock delay runs through pause, releases cancellation links and never blocks a Lens frame',()=>{
    const {s,control,after,call,tick,wait}=client();
    s.time.timeScale=0;
    const owner=control('.ctor',null);
    const token=control('get_Token',owner);
    const timer=after(12,token),infinite=after(-1,token);
    let count=0;
    wait(timer,()=>count++);
    assert.equal(owner.callbacks.size,2);
    assert.throws(()=>call('Task','Wait',timer),invalid('InvalidOperationException'));
    assert.equal(call('Task','Wait',timer,[0],'System.Int32'),0);
    tick();assert.equal(count,0);tick();
    assert.equal(owner.callbacks.size,1);assert.equal(count,1);
    assert.equal(call('Task','Wait',timer,[0],'System.Int32'),1);
    control('Cancel',owner);
    assert.equal(call('Task','get_IsCanceled',infinite),1);
    assert.equal(owner.callbacks.size,0);
    tick();assert.equal(count,1);
    assert.throws(()=>after(-2),invalid('ArgumentOutOfRangeException'));
});

test('manual source versions reject old tokens, double completion and duplicate consumers',()=>{
    const {s,tick}=client();
    const key=T+'Sources.ManualResetValueTaskSourceCore`1',core=s.zero(key);
    const f=(op,...a)=>s.tasks.call(key,op,core,a,'',1);
    let hits=0;
    f('set_RunContinuationsAsynchronously',1);
    f('OnCompleted',body(()=>++hits),null,0,1);
    assert.throws(()=>f('OnCompleted',body(()=>++hits),null,0,1),invalid('InvalidOperationException'));
    f('SetResult',23);
    assert.equal(f('GetResult',0),23);assert.equal(hits,0);
    assert.throws(()=>f('SetResult',24),invalid('InvalidOperationException'));
    tick();assert.equal(hits,1);
    f('Reset');
    assert.throws(()=>f('GetResult',0),invalid('InvalidOperationException'));
    assert.equal(f('GetStatus',1),0);
    f('SetException',s.exception('stopped','System.OperationCanceledException'));
    assert.equal(f('GetStatus',1),3);
    assert.throws(()=>f('GetResult',1),invalid('OperationCanceledException'));
});

test('Unity awaitables keep fixed, update and frame end distinct and wait only once',()=>{
    const {s,tick,awaitable,listen,awaitableInstance}=client();
    const events=[];
    const next=awaitable('NextFrameAsync');
    const handle=awaitableInstance(next);
    listen(next,()=>{
        events.push('next');
        listen(awaitable('NextFrameAsync'),()=>events.push('later'));
    });
    listen(awaitable('EndOfFrameAsync'),()=>events.push('end'));
    listen(awaitable('FixedUpdateAsync'),()=>events.push(s.time.inFixedTimeStep?'fixed':'outside'));
    tick(.025);
    assert.deepEqual(events,['fixed','next','end']);
    s.awaits.call('Awaitable+Awaiter','GetResult',handle,[]);
    assert.throws(()=>s.awaits.call('Awaitable+Awaiter','GetResult',handle,[]),invalid('InvalidOperationException'));
    tick(.025);
    assert.deepEqual(events,['fixed','next','end','later']);
});

test('native async operations are detached on cancellation and cannot complete twice',()=>{
    const {s,awaitable,listen}=client();
    const op={isDone:false};
    const first=awaitable('FromAsyncOperation',op),second=awaitable('FromAsyncOperation',op);
    let n=0,m=0;listen(first,()=>n++);listen(second,()=>m++);
    const stale=op.completed;
    s.awaits.call('Awaitable','Cancel',first,[]);
    assert.deepEqual([n,m],[1,0]);
    s.broadcast(stale,[op]);s.broadcast(stale,[op]);
    assert.equal(op.completed,null);
    assert.deepEqual([n,m],[1,1]);
});
