import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const entry=(fn,args=0)=>({$nativeDelegate:fn,id:{},args});
const error=type=>e=>e?.$type==='System.'+type+'Exception';
function lab(){
    const s=polyScene({v:1,nodes:[],types:{},scheduling:true,workQueue:true,collections:true,i64:true},[]);
    const op=(type,n,x,...args)=>s.call('System.Threading.'+type,n,x,args);
    const call=(name,x,...args)=>op('Thread',name,x,...args);
    const create=(fn,n=0)=>call('.ctor',null,entry(fn,n));
    const thread=()=>call('get_CurrentThread',null);
    const tick=()=>s.workQueue.advance();
    const local=(name,x,...args)=>op('ThreadLocal`1',name,x,...args);
    return {s,op,call,create,thread,tick,local};
}

test('A joined delegate runs exactly once and observes the right caller and synchronization context',()=>{
    const {s,call,create,thread,tick,op}=lab();
    const main=thread(),ctx=s.scheduling.context(),log=[];
    const before=op('AsyncLocal`1','.ctor',null);
    const set=v=>op('AsyncLocal`1','set_Value',before,v);
    set(1);
    const work=create(value=>{
        log.push([thread()===work,call('get_ThreadState',main),s.scheduling.context(),
            s.call('System.Environment','get_CurrentManagedThreadId',null,[]),value,
            op('AsyncLocal`1','get_Value',before)]);
        op('SynchronizationContext','Send',ctx,entry(()=>log.push(thread()===main)),null);
        set(3);
    },1);
    assert.throws(()=>call('Join',work,0),error('Threading.ThreadState'));
    call('set_IsBackground',work,1);
    call('set_Name',work,'Loader');
    assert.throws(()=>call('set_Name',work,'Again'),error('InvalidOperation'));
    assert.equal(call('get_ThreadState',work),12);
    set(2);
    call('Start',work,47);
    assert.equal(call('Join',work,0),0);
    set(4);
    assert.equal(call('Join',work,2000),1);
    assert.equal(call('get_IsAlive',work),0);
    assert.equal(call('get_ThreadState',work),16);
    assert.throws(()=>call('get_IsBackground',work),error('Threading.ThreadState'));
    assert.throws(()=>call('Start',work),error('Threading.ThreadState'));
    tick();
    assert.deepEqual(log,[[true,32,null,work.id,47,2],true]);
    assert.equal(thread(),main);
    assert.equal(s.scheduling.context(),ctx);
    assert.equal(op('AsyncLocal`1','get_Value',before),4);
});

test('Worker-local state, named slots and tracked values stay separate through nested delegates',()=>{
    const {s,call,create,thread,tick,local}=lab();
    const state=local('.ctor',null,entry(()=>thread().id*10),1);
    const slot=call('AllocateNamedDataSlot',null,'slot');
    const log=[];
    call('SetData',null,slot,12);
    s.scheduling.thread.fields.tag='root';
    const run=()=>{log.push([local('get_IsValueCreated',state),local('get_Value',state),
        call('GetData',null,slot),s.scheduling.thread.fields.tag]);};
    const a=create(()=>{
        run();local('set_Value',state,172);
        call('SetData',null,slot,14);s.scheduling.thread.fields.tag='loader';
        const b=create(run);call('Start',b);call('Join',b);
        run();
    });
    run();call('Start',a);tick();tick();run();
    assert.deepEqual(log,[[0,10,12,'root'],[0,20,null,undefined],[0,30,null,undefined],
        [1,172,14,'loader'],[1,10,12,'root']]);
    assert.deepEqual(Array.from(local('get_Values',state)),[10,172,30]);
    assert.equal(call('GetNamedDataSlot',null,'slot'),slot);
    call('FreeNamedDataSlot',null,'slot');
    assert.notEqual(call('GetNamedDataSlot',null,'slot'),slot);
    assert.equal(call('GetData',null,slot),12);
    local('Dispose',state);local('Dispose',state);
    assert.throws(()=>local('get_Value',state),error('ObjectDisposed'));
});

test('Monitor, SpinLock and mutex ownership follow the logical caller through a join',()=>{
    const {call,op,create}=lab(),gate={},log=[];
    const monitor=(name,...args)=>op('Monitor',name,null,gate,...args);
    const spin=op('SpinLock','.ctor',null,1),mutex=op('Mutex','.ctor',null,1);
    monitor('Enter');monitor('Enter');
    op('SpinLock','Enter',spin);
    const t=create(()=>{
        let threw=false;
        try{monitor('Exit')}catch(e){threw=error('Threading.SynchronizationLock')(e)}
        log.push(monitor('IsEntered'),monitor('TryEnter',0),threw,op('SpinLock','get_IsHeldByCurrentThread',spin),
            op('WaitHandle','WaitOne',mutex,0));
    });
    call('Start',t);call('Join',t);
    assert.deepEqual(log,[0,0,true,0,0]);
    assert.equal(monitor('IsEntered'),1);
    monitor('Exit');monitor('Exit');
    assert.equal(op('SpinLock','get_IsHeldByCurrentThread',spin),1);
    op('SpinLock','Exit',spin);op('Mutex','ReleaseMutex',mutex);
});

test('Worker start validates arguments and keeps one queue turn per frame',()=>{
    const {s,call,create,tick,op,thread}=lab(),log=[];
    const child=create(x=>log.push(x),1);
    const parent=create(()=>{log.push(1);call('Start',child)});
    assert.throws(()=>call('Start',parent,null),error('InvalidOperation'));
    assert.throws(()=>call('.ctor',null,null),error('ArgumentNull'));
    call('Start',parent);
    op('ThreadPool','QueueUserWorkItem',null,entry(()=>log.push([
        call('get_IsThreadPoolThread',thread()),call('get_IsBackground',thread()),thread()!==parent])));
    tick();assert.deepEqual(log,[1,[1,1,true]]);
    tick();assert.deepEqual(log,[1,[1,1,true],null]);
    const dropped=create(()=>log.push(3));
    call('Start',dropped);s.scheduling.close();tick();
    assert.equal(call('get_IsAlive',dropped),0);
    assert.equal(log.length,3);
});

test('A failed thread-local factory can be retried, but recursive access and untracked reads fail',()=>{
    const {local}=lab();
    let again=true;
    const state=local('.ctor',null,entry(()=>again?local('get_Value',state):4));
    assert.throws(()=>local('get_Value',state),error('InvalidOperation'));
    assert.equal(local('get_IsValueCreated',state),0);
    again=false;
    assert.equal(local('get_Value',state),4);
    assert.throws(()=>local('get_Values',state),error('InvalidOperation'));
    assert.throws(()=>local('.ctor',null,null,1),error('ArgumentNull'));
});
