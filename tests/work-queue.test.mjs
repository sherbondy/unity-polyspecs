import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';
import {readFileSync} from 'node:fs';
import {verifyCooperation} from '../tools/cooperation-evidence.mjs';
import {verifyUsage} from '../tools/usage-evidence.mjs';

test('queue, timer and signal operations agree with Unity in the instrumented simulator run',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/cooperation.json'));
    verifyUsage(proof);
    assert.equal(verifyCooperation(proof),0);
    for(const side of ['reference','simulator']){
        const invalid=structuredClone(proof);
        const bytes=Buffer.from(invalid.comparison[side],'base64');
        bytes.writeFloatLE(99,43*4);
        invalid.comparison[side]=bytes.toString('base64');
        assert.throws(()=>verifyCooperation(invalid));
    }
});

const entry=f=>({$nativeDelegate:f,id:{},args:1});
const code=type=>e=>e?.$type==='System.'+type+'Exception';
function scene(){
    const s=polyScene({v:1,types:{},nodes:[],scheduling:true,workQueue:true,collections:true,tasks:true,i64:true},[]);
    const call=(type,name,x,...args)=>s.call('System.Threading.'+type,name,x,args,'','');
    const tick=t=>{s.time.realtimeSinceStartup=t;s.workQueue.advance()};
    const pool=(name,...args)=>call('ThreadPool',name,null,...args);
    const wait=(x,ms=0)=>call('WaitHandle','WaitOne',x,ms);
    const auto=()=>call('AutoResetEvent','.ctor',null,0);
    return {s,call,tick,pool,wait,auto};
}
test('callbacks capture execution context only when requested and never re-enter the active queue',()=>{
    const {s,call,tick,pool}=scene();
    const type='AsyncLocal`1';
    const local=call(type,'.ctor',null);
    const set=v=>call(type,'set_Value',local,v),get=()=>call(type,'get_Value',local);
    const log=[];
    const record=entry(k=>log.push(k+':'+get()));
    set('one');
    const parent=s.scheduling.context();
    pool('QueueUserWorkItem',entry(k=>{
        log.push(k+':'+get());
        assert.equal(s.scheduling.context(),null);
        set('child');pool('QueueUserWorkItem',record,'b');
    }),'a');
    set('two');
    pool('UnsafeQueueUserWorkItem',record,'c');
    const hold=call('ExecutionContext','SuppressFlow',null);
    pool('QueueUserWorkItem',record,'d');
    call('AsyncFlowControl','Undo',hold);
    tick(1);
    assert.deepEqual(log,['a:one','c:undefined','d:undefined']);
    assert.equal(s.scheduling.context(),parent);
    assert.equal(get(),'two');
    tick(2);
    assert.equal(log.at(-1),'b:child');
    s.scheduling.close();
    assert.equal(pool('QueueUserWorkItem',record,'e'),0);
});
test('auto reset, manual reset and wait-all consume signals atomically',()=>{
    const {call,auto,wait}=scene(),left=auto(),right=auto();
    const group=(name,list,...extra)=>call('WaitHandle',name,null,list,...extra);
    assert.equal(group('WaitAny',[left,right],0),258);
    call('EventWaitHandle','Set',right);
    assert.equal(group('WaitAll',[left,right],0),0);
    assert.equal(group('WaitAny',[left,right],0),1);
    assert.equal(wait(right),0);
    assert.throws(()=>wait(left,-1),/cannot block/);
    assert.throws(()=>wait(left,-2),code('ArgumentOutOfRange'));
    assert.throws(()=>group('WaitAll',[left,left],0),code('DuplicateWaitObject'));
    assert.throws(()=>group('WaitAny',[],0),code('Argument'));
    assert.throws(()=>call('EventWaitHandle','.ctor',null,0,1,'system'),code('PlatformNotSupported'));
    const latch=call('ManualResetEvent','.ctor',null,1);
    assert.equal(group('SignalAndWait',left,latch,0,0),1);
    assert.equal(wait(latch),1);assert.equal(wait(left),1);assert.equal(wait(left),0);
    call('WaitHandle','Dispose',left);
    assert.throws(()=>wait(left),code('ObjectDisposed'));
});
test('registered waits and rearmed timers use the unscaled clock and release their completion signals',()=>{
    const {s,auto,pool,wait,tick,call}=scene(),gate=auto(),done=auto(),log=[];
    const stop=(h,d)=>call('RegisteredWaitHandle','Unregister',h,d);
    const add=entry((n,timeout)=>log.push([n,timeout]));
    const h=pool('RegisterWaitForSingleObject',gate,add,42,250,false);
    tick(.12);assert.deepEqual(log,[]);
    tick(.25);assert.deepEqual(log,[[42,1]]);
    call('EventWaitHandle','Set',gate);
    assert.equal(wait(gate),0);assert.equal(stop(h,done),1);
    assert.equal(wait(done),0);tick(.5);assert.equal(wait(done),1);
    assert.equal(stop(h,done),0);
    const t=call('Timer','.ctor',null,entry(n=>log.push(n)),13,100,200);
    tick(.55);tick(.61);tick(.82);
    call('Timer','Change',t,-1,-1);tick(3);
    assert.deepEqual(log,[[42,1],[42,0],13,13]);
    assert.equal(call('Timer','Dispose',t,done),1);assert.equal(wait(done),1);
    assert.throws(()=>call('Timer','Change',t,0,-1),code('ObjectDisposed'));
    s.scheduling.close();
});
