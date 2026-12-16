// Cooperative queue for a single Lens. Callbacks consume a frame turn,
// never an OS thread. Waitable state stays local to the scene.
function polyWorkQueue(S){
    const prefix='System.Threading.', eventType=prefix+'EventWaitHandle',registeredType=prefix+'RegisteredWaitHandle';
    const now=()=>S.time.realtimeSinceStartup;
    const fail=(message,type='InvalidOperationException')=>{throw S.exception(message,'System.'+type)};
    const nil=(x,label)=>{if(x==null)fail('Missing '+label,'ArgumentNullException');return x};
    const range=(ok,what)=>{if(!ok)fail('Invalid '+what,'ArgumentOutOfRangeException')};
    const loop=S.scheduling,waits=new Set(),timers=new Set();
    let pending=[],closed=false,executing=false;
    const capacity=65536;
    function milliseconds(t,wide=false,unsigned=false){
        const n=t?.$type==='System.TimeSpan'?Math.trunc(S.i64.value(t.ticks)/10000):
            typeof t==='object'?S.i64.value(t):t;
        if(unsigned&&n===4294967295)return -1;
        range(Number.isInteger(n)&&n>=-1&&n<=(wide?4294967294:2147483647),'timeout');
        return n;
    }
    const at=ms=>ms<0?Infinity:now()+ms/1000;
    const handles=new Set(['WaitHandle','AutoResetEvent','ManualResetEvent','EventWaitHandle','Semaphore','Mutex']);
    const other=new Set(['Timer','CountdownEvent','ManualResetEventSlim']);
    const short=t=>t?.startsWith(prefix)?t.slice(prefix.length):'';
    const owns=t=>handles.has(short(t))||other.has(short(t));
    function live(x){
        nil(x,'wait object');
        if(x.disposed||x.owner?.disposed)fail('Disposed wait object','ObjectDisposedException');
        return x;
    }
    function event(initial,manual,type=eventType){
        return {$type:type,kind:'event',set:!!initial,manual};
    }
    function observer(owner){
        return owner.handle||(owner.handle={$type:prefix+'ManualResetEvent',kind:'watch',owner});
    }
    function ready(x){
        live(x);
        switch(x.kind){
            case 'event':return x.set;
            case 'semaphore':return x.count>0;
            case 'mutex':return true;
            case 'countdown':return x.count===0;
            case 'watch':{
                const source=x.owner;
                return source.$type===prefix+'SemaphoreSlim'?source.count>0:
                    source.kind==='countdown'?source.count===0:source.set??source.canceled;
            }
        }
        fail('Expected a wait handle','ArgumentException');
    }
    function take(x){
        if(x.kind==='event'&&!x.manual)x.set=false;
        if(x.kind==='semaphore')--x.count;
        if(x.kind==='mutex')++x.held;
    }
    function wake(x){
        for(const item of waits)if(item.gate===x&&!item.queued&&ready(x))submitWait(item,false);
    }
    function signal(x,n=1){
        live(x);
        if(x.kind==='event'){x.set=true;wake(x);if(x.handle)wake(x.handle);return 1}
        if(x.kind==='mutex'){
            if(!x.held)fail('Mutex is not owned','ApplicationException');
            x.held--;return;
        }
        if(x.kind==='semaphore'){
            range(n>0,'semaphore release count');
            const before=x.count;
            if(n>x.max-before)fail('Semaphore is full','Threading.SemaphoreFullException');
            x.count+=n;wake(x);return before;
        }
        fail('Cannot signal the derived wait handle','NotSupportedException');
    }
    function waitMany(list,timeout,all){
        nil(list,'wait handles');
        if(list.length===0)fail('An empty wait set is invalid','ArgumentException');
        if(list.length>64)fail('At most 64 handles may be waited on','NotSupportedException');
        if(all&&new Set(list).size!==list.length)fail('Duplicate wait handle','DuplicateWaitObjectException');
        for(const handle of list)live(handle);
        const readyIndex=all?list.every(ready)?0:-1:list.findIndex(ready);
        if(readyIndex<0){
            if(timeout!==0)fail('A pending wait cannot block the Lens thread. Use WaitAsync or register a callback.');
            return all?0:258;
        }
        if(all)list.forEach(take);else take(list[readyIndex]);
        return all?1:readyIndex;
    }
    function syncWait(x,a,b){
        const token=a?.$type===prefix+'CancellationToken'?a:b;
        const ms=a===token||a===undefined?-1:milliseconds(a);
        if(token?.owner?.canceled){
            const failure=S.exception('The operation was canceled','System.OperationCanceledException');
            failure.token=token;throw failure;
        }
        return waitMany([x],ms,true);
    }
    function enqueue(fn,flow){
        if(closed)return 0;
        if(pending.length>=capacity)fail('Cooperative work queue is full','OutOfMemoryException');
        pending.push([fn,flow]);return 1;
    }
    function submitWait(item,timeout){
        if(item.queued||!item.live)return;
        if(!timeout)take(item.gate);
        item.queued=true;
        enqueue(()=>{
            try{
                S.broadcast(item.callback,[item.state,+timeout]);
            }finally{
                item.queued=false;
                if(item.once||!item.live){
                    waits.delete(item);item.live=false;
                    if(item.completion)signal(item.completion);
                }else item.due=at(item.ms);
            }
        },item.flow);
    }
    function advance(){
        if(closed)return;
        const t=now();
        for(const item of waits){
            if(item.gate.disposed||item.gate.owner?.disposed){item.live=false;waits.delete(item);continue}
            if(!item.queued){
                if(ready(item.gate))submitWait(item,false);
                else if(t>=item.due)submitWait(item,true);
            }
        }
        for(const timer of timers)if(t>=timer.due){
            if(timer.period>0)timer.due+=Math.max(1,Math.floor((t-timer.due)*1000/timer.period)+1)*timer.period/1000;
            else {timers.delete(timer);timer.due=Infinity}
            const generation=timer.generation;
            enqueue(()=>{
                if(timer.disposed||timer.generation!==generation)return;
                timer.busy=true;
                try{S.broadcast(timer.callback,[timer.state])}
                finally{
                    timer.busy=false;
                    if(timer.completion)signal(timer.completion);
                    timer.settle?.();
                }
            },timer.flow);
        }
        const batch=pending;pending=[];
        for(const [fn,flow] of batch){
            if(closed)break;
            executing=true;
            try{S.step();loop.runIn(flow,fn,null)}
            catch(e){S.reportCallback(e,'ThreadPool.QueueUserWorkItem')}
            finally{executing=false}
        }
    }
    function change(timer,due,period,unsigned){
        live(timer);
        const delay=milliseconds(due,true,unsigned),repeat=milliseconds(period,true,unsigned);
        timer.due=at(delay);timer.period=repeat;timer.generation++;
        if(delay<0)timers.delete(timer);else timers.add(timer);
        return 1;
    }
    function dispose(x,notify){
        if(!x||x.disposed)return 0;
        x.disposed=true;timers.delete(x);
        if(x.handle)x.handle.disposed=true;
        if(notify){if(x.busy)x.completion=notify;else signal(notify)}
        return 1;
    }
    function close(){
        closed=true;pending.length=0;waits.clear();timers.clear();
    }
    function call(type,name,x,args,sig){
        const key=short(type),[a,b,c,d,e]=args;
        const unsigned=!!sig?.includes?.('UInt32');
        if(key==='ThreadPool'){
            if(name==='QueueUserWorkItem'||name==='UnsafeQueueUserWorkItem'){
                nil(a,'work item');
                return enqueue(()=>S.broadcast(a,[b??null]),name.startsWith('Unsafe')?null:loop.capture());
            }
            if(name==='RegisterWaitForSingleObject'||name==='UnsafeRegisterWaitForSingleObject'){
                live(a);nil(b,'wait callback');
                const ms=milliseconds(d,true,unsigned);
                const item={$type:registeredType,gate:a,callback:b,state:c,ms,once:!!e,live:true,queued:false,
                    due:at(ms),flow:name.startsWith('Unsafe')?null:loop.capture()};
                waits.add(item);if(ready(a))submitWait(item,false);
                return item;
            }
            if(name==='GetAvailableThreads'||name==='GetMaxThreads'||name==='GetMinThreads'){
                S.write(a,+(name!=='GetAvailableThreads'||!executing));S.write(b,0);
                return;
            }
            if(name==='SetMinThreads'||name==='SetMaxThreads')return +(a===1&&b===0);
        }
        if(key==='RegisteredWaitHandle'&&name==='Unregister'){
            if(!x.live)return 0;
            if(a)live(a);
            x.live=false;waits.delete(x);
            if(a){if(x.queued)x.completion=a;else signal(a)}
            return 1;
        }
        if(key==='Timer'){
            if(name==='.ctor'){
                const timer={$type:type,callback:nil(a,'timer callback'),flow:loop.capture(),generation:0};
                timer.state=args.length===1?timer:b;
                if(args.length>1)change(timer,c,d,unsigned);
                return timer;
            }
            if(name==='Change')return change(x,a,b,unsigned);
            if(name==='DisposeAsync'){
                dispose(x);
                if(x.busy){
                    const wait=S.tasks.completion();
                    x.settle=wait.resolve;
                    return {$type:'System.Threading.Tasks.ValueTask',$struct:true,source:wait.task};
                }
                return S.zero('System.Threading.Tasks.ValueTask');
            }
        }
        if(name==='Dispose'||name==='Close'){
            if(args.length)live(a);
            return dispose(x,a);
        }
        if(name==='WaitAny'||name==='WaitAll')return waitMany(a,milliseconds(b??-1),name==='WaitAll');
        if(name==='SignalAndWait'){
            const ms=milliseconds(c??-1);
            live(a);live(b);signal(a);return waitMany([b],ms,true);
        }
        if(name==='WaitOne'||name==='Wait')return syncWait(live(x),a,b);
        if(name==='.ctor'){
            if(key==='EventWaitHandle'||key==='AutoResetEvent'||key==='ManualResetEvent'||key==='ManualResetEventSlim'){
                if(key==='EventWaitHandle'){
                    if(c)fail('Named operating-system events are unavailable','PlatformNotSupportedException');
                    if(b!==0&&b!==1)fail('Unknown reset mode','ArgumentException');
                    if(d)S.write(d,1);
                }
                const o=event(a,key==='EventWaitHandle'?b===1:key!=='AutoResetEvent',type);
                if(key==='ManualResetEventSlim'){
                    o.spins=b??10;range(o.spins>=0&&o.spins<=2047,'spin count');
                }
                return o;
            }
            if(key==='Semaphore'){
                if(c)fail('Named operating-system semaphores are unavailable','PlatformNotSupportedException');
                range(b>0&&a>=0,'semaphore capacity');
                if(a>b)fail('Initial count exceeds capacity','ArgumentException');
                if(d)S.write(d,1);
                return {$type:type,kind:'semaphore',count:a,max:b};
            }
            if(key==='Mutex'){
                if(b)fail('Named operating-system mutexes are unavailable','PlatformNotSupportedException');
                if(c)S.write(c,1);
                return {$type:type,kind:'mutex',held:+!!a};
            }
            if(key==='CountdownEvent'){
                range(a>=0,'countdown');
                return {$type:type,kind:'countdown',initial:a,count:a};
            }
        }
        live(x);
        if(name==='get_WaitHandle'||name==='get_AvailableWaitHandle')return observer(x);
        if(name==='get_IsSet')return +ready(x);
        if(name==='get_SpinCount')return x.spins;
        if(key==='CountdownEvent'){
            const n=a??1;
            if(name==='get_CurrentCount')return x.count;
            if(name==='get_InitialCount')return x.initial;
            if(name==='Reset'){
                range(n>=0,'countdown');
                x.initial=x.count=a??x.initial;
            }else if(name==='Signal'){
                range(n>0,'signal count');
                if(n>x.count)fail('Countdown is already complete');
                x.count-=n;
            }else if(name==='AddCount'||name==='TryAddCount'){
                range(n>0,'increment');
                if(!x.count){
                    if(name==='TryAddCount')return 0;
                    fail('Cannot add to a completed countdown');
                }
                if(n>2147483647-x.count)fail('Countdown capacity exceeded');
                x.count+=n;return 1;
            }else fail('Unknown countdown call '+name);
            if(x.handle&&!x.count)wake(x.handle);
            return +(x.count===0);
        }
        if(name==='Set'||name==='Release'||name==='ReleaseMutex')return signal(x,a);
        if(name==='Reset'){x.set=false;return 1}
        fail('Unsupported wait operation '+type+'.'+name,'NotSupportedException');
    }
    return {call,owns,advance,close,dispose,observer,wake};
}
