// A Lens has one script thread. Run player-loop delegates, posted work,
// cancellation registrations and deadlines in the same scene, including
// when Time.timeScale is zero. Never share a queue across game instances.
function polyScheduling(S){
    const threading='System.Threading.',tokenType=threading+'CancellationToken';
    const sourceType=tokenType+'Source',regType=tokenType+'Registration';
    const loopType='LowLevel.PlayerLoopSystem',spanType='System.TimeSpan';
    const fail=(msg,type='InvalidOperationException')=>{throw S.exception(msg,'System.'+type)};
    const locks=new Map(),timers=new Set(),disposal=new WeakMap();
    let lastId=0,poolDepth=0;
    const workers=[];
    function makeThread(name=null,pool=false){
        return {$type:threading+'Thread',id:++lastId,name,pool,background:pool,priority:2,
            fields:Object.create(null),slots:new WeakMap(),running:false,stopped:false};
    }
    const main=makeThread('Main Thread');
    main.running=true;
    let active=main;
    const context=()=>({$type:threading+'SynchronizationContext',operations:0});
    const unity=context();
    let current=unity,suppressed=false,serial=0,work=[],closed=false;
    // OS threads are unavailable in a Lens. Keep logical worker identity,
    // synchronization context and per-thread storage separate even when
    // a join dispatches a pending delegate within the caller's frame.
    function onThread(thread,flow,fn,ctx=null){
        const before=active,prior=S.civil?.threadCulture();
        if(prior)before.cultures=prior;
        active=thread;
        try{
            if(prior&&thread.cultures)S.civil.threadCulture(thread.cultures);
            return runIn(flow,fn,ctx);
        }finally{
            if(prior){
                thread.cultures=S.civil.threadCulture();
                S.civil.threadCulture(prior);
            }
            active=before;
        }
    }
    function runWorker(flow,fn){
        // A worker may wait for a child. The child cannot borrow its
        // caller's locks, slot data or thread statics while it is suspended.
        if(!workers[poolDepth])workers[poolDepth]=makeThread(null,true);
        const worker=workers[poolDepth++];
        worker.running=true;
        worker.cultures=S.civil?.defaults();
        try{return onThread(worker,flow,fn)}
        finally{poolDepth--}
    }
    // Pool delegates, default-scheduler tasks and dedicated thread starts
    // can finish a synchronous wait. Keep posted Unity callbacks, update,
    // render, timers and I/O out of this queue. A regular dispatch and a
    // synchronous wait must never claim the same item twice.
    const ready=new Map();
    function submit(fn){
        const run=()=>{
            const work=ready.get(run);
            if(!work)return;
            ready.delete(run);
            work();
        };
        if(!closed)ready.set(run,fn);
        return run;
    }
    function postTo(toMain,fn){
        if(closed)return;
        const flow=capture();
        const run=toMain?()=>runIn(flow,fn,unity):submit(()=>runWorker(flow,fn));
        work.push([run,null]);
    }
    function progress(done){
        if(closed||!ready.size||done())return;
        const caller=active,before=caller.waiting;
        caller.waiting=true;
        try{
            for(const run of ready.keys()){
                S.step();
                run();
                if(closed||done())break;
            }
        }finally{caller.waiting=before}
    }
    // AsyncLocal data belongs to an execution context, not a thread or
    // a script component. Copy on write so pending continuations retain
    // the values that were current at the time they suspended.
    const asyncType=threading+'AsyncLocal`1',valueChange=threading+'AsyncLocalValueChangedArgs`1';
    let locals=null;
    const capture=()=>suppressed?null:S.civil?{values:locals,cultures:S.civil.threadCulture()}:locals;
    const localValue=(values,key)=>values?.has(key)?values.get(key):key.blank;
    function changed(key,before,after,flow){
        if(!key.notify||before===after)return;
        S.broadcast(key.notify,[{$type:valueChange,$struct:true,previous:S.val(before),
            value:S.val(after),flow:+flow}]);
    }
    function switchValues(next){
        if(next===locals)return;
        const prev=locals;locals=next;
        if(prev)for(const [key,before] of prev)changed(key,before,localValue(next,key),true);
        if(next)for(const [key,after] of next)if(!prev?.has(key))changed(key,key.blank,after,true);
    }
    function runIn(flow,fn,ctx=current){
        const prev=locals,sync=current,saved=suppressed,locale=S.civil?.threadCulture();
        current=ctx;suppressed=false;
        try{
            if(flow?.cultures)S.civil.threadCulture(flow.cultures);
            switchValues(flow?.cultures?flow.values:flow);
            return fn();
        }finally{
            current=sync;suppressed=saved;
            if(locale)S.civil.threadCulture(locale);
            switchValues(prev);
        }
    }
    function machine(id,receiver){
        const before=locals,sync=current,saved=suppressed,locale=S.civil?.threadCulture();
        try{return S.run(id,[receiver])}
        finally{
            current=sync;suppressed=saved;
            if(locale)S.civil.threadCulture(locale);
            switchValues(before);
        }
    }
    function continuation(id,receiver,keepContext){
        const flow=capture(),ctx=current;
        return {id,receiver,args:0,$type:'System.Action',
            $nativeDelegate:()=>{
                const resume=()=>S.run(id,[receiver]);
                if(keepContext&&ctx===unity&&active!==main)return postTo(true,()=>runIn(flow,resume,unity));
                if(keepContext&&!ctx&&active===main)return runWorker(flow,resume);
                return runIn(flow,resume,keepContext?ctx:current);
            }};
    }
    function namedLocal(name,key,value){
        if(key==null)throw S.exception('A logical slot needs a name','System.ArgumentNullException');
        // Named slots share the copy-on-write execution context with
        // AsyncLocal handles. A string never aliases an object key.
        if(name==='LogicalGetData')return locals?.get(key)??null;
        if(name==='FreeNamedDataSlot'||name==='LogicalSetData'){
            const next=new Map(locals);
            if(name==='FreeNamedDataSlot')next.delete(key);
            else next.set(key,value);
            locals=next.size===0?null:next;
            return;
        }
        fail('Unknown logical data operation','NotSupportedException');
    }
    function asyncLocal(type,name,x,a,blank){
        if(type===valueChange){
            if(name==='get_CurrentValue')return S.val(x.value);
            if(name==='get_PreviousValue')return S.val(x.previous);
            return x.flow;
        }
        if(name==='.ctor')return {$type:type,notify:a,blank};
        if(name==='get_Value')return S.val(localValue(locals,x));
        const before=localValue(locals,x);
        locals=new Map(locals);
        locals.set(x,S.val(a));
        changed(x,before,a,false);
    }
    const now=()=>S.time.realtimeSinceStartup;
    const timestamp=()=>Math.round(now()*10000000);
    const source=()=>({$type:sourceType,serial:++serial,canceled:false,disposed:false,callbacks:new Map(),links:[]});
    const exit=source(),always=source(),never=source();
    always.canceled=true;
    const token=owner=>({$type:tokenType,$struct:true,owner});
    const slot=(owner,id=0)=>({$type:regType,$struct:true,owner,id});
    function ownerToken(target){
        let value=disposal.get(target);
        if(!value){value=source();disposal.set(target,value)}
        return token(value);
    }
    function deadline(o,n){
        if(o.disposed)fail('Cancellation source disposed','ObjectDisposedException');
        const ms=n?.$type===spanType?Math.trunc(S.i64.value(n.ticks)/10000):n;
        if(!Number.isFinite(ms)||ms< -1||ms>2147483647)fail('Invalid cancellation delay','ArgumentOutOfRangeException');
        timers.delete(o);
        if(!o.canceled&&ms>=0){o.due=now()+ms*.001;timers.add(o)}
    }
    function register(o,fn){
        if(!o||o.disposed)return slot(null);
        if(o.canceled){fn();return slot(null)}
        const id=++serial;
        o.callbacks.set(id,fn);return slot(o,id);
    }
    function cancel(o,first=false){
        if(o.disposed)fail('Cancellation source disposed','ObjectDisposedException');
        if(o.canceled)return;
        o.canceled=true;timers.delete(o);
        if(o.handle)S.workQueue?.wake(o.handle);
        let failure;
        for(const [id,fn] of Array.from(o.callbacks.entries()).reverse()){
            if(!o.callbacks.delete(id))continue;
            try{fn()}catch(error){
                if(first||!S.catchable(error))throw error;
                failure??=error;
            }
        }
        if(failure)throw failure;
    }
    const unreg=x=>+(x?.owner?.callbacks.delete(x.id)||false);
    function dispose(x){
        if(S.workQueue?.owns(x?.$type))return S.workQueue.dispose(x);
        if(x?.$type===regType){unreg(x);return}
        if(x?.$type===threading+'AsyncFlowControl')return restore(x);
        if(x?.$type!==sourceType||x.disposed)return;
        x.disposed=true;timers.delete(x);
        for(const link of x.links)unreg(link);
        x.links.length=0;x.callbacks.clear();
    }
    function release(obj){
        const o=disposal.get(obj);
        if(!o)return;
        disposal.delete(obj);
        try{cancel(o)}finally{dispose(o)}
    }
    function close(){
        if(closed)return;
        closed=true;
        try{cancel(exit)}finally{S.workQueue?.close();locals=null;S.readbacks?.close();S.tasks?.close();S.awaits?.close();work.length=0;ready.clear();timers.clear();locks.clear()}
    }
    function restore(x){
        if(!suppressed||x?.done)fail('Execution context flow is already enabled');
        suppressed=false;if(x)x.done=true;
    }
    function cancellation(type,name,target,x,args,sig){
        const [a,b,c]=args;
        if(type===sourceType){
            switch(name){
                case '.ctor':{
                    const o=source();if(args.length)deadline(o,a);return o;
                }
                case 'CreateLinkedTokenSource':{
                    const list=Array.isArray(a)?a:args;
                    if(!list.length)fail('Expected at least one token','ArgumentException');
                    const o=source();
                    for(const entry of list)o.links.push(register(entry?.owner,()=>cancel(o)));
                    return o;
                }
                case 'get_Token':if(x.disposed)fail('Cancellation source disposed','ObjectDisposedException');return token(x);
                case 'get_IsCancellationRequested':return +x.canceled;
                case 'Cancel':return cancel(x,a);
                case 'CancelAfter':return deadline(x,a);
                case 'Dispose':return dispose(x);
            }
        }
        if(type===tokenType){
            switch(name){
                case '.ctor':{const t=token(a?always:null);if(target?.$ref)S.write(target,t);return t}
                case 'get_None':return token(null);
                case 'get_WaitHandle':{
                    const owner=x?.owner||never;
                    if(owner.disposed)fail('Cancellation source disposed','ObjectDisposedException');
                    return S.workQueue.observer(owner);
                }
                case 'get_CanBeCanceled':return +!!x?.owner;
                case 'get_IsCancellationRequested':return +!!x?.owner?.canceled;
                case 'ThrowIfCancellationRequested':
                    if(x?.owner?.canceled){
                        const e=S.exception('The operation was canceled','System.OperationCanceledException');e.token=x;throw e;
                    }
                    return;
                case 'GetHashCode':return x?.owner?.serial??0;
                case 'Register':{
                    if(!a)fail('Expected a cancellation callback','ArgumentNullException');
                    const state=sig?.includes('System.Object')||args.length>2;
                    const flow=capture(),ctx=current;
                    const useSync=state?c:b;
                    return register(x?.owner,()=>runIn(flow,()=>S.broadcast(a,state?[b]:[]),useSync?ctx:current));
                }
            }
        }
        if(name==='Unregister')return unreg(x);
        if(name==='Dispose')return dispose(x);
        const l=name==='Equals'?x:a,r=name==='Equals'?a:b;
        const equal=(l?.owner??null)===(r?.owner??null)&&(l?.id??0)===(r?.id??0);
        return +(name==='op_Inequality'?!equal:equal);
    }
    function lock(name,x,args,spin,target){
        const [a,b,c]=args;
        if(name==='.ctor'){
            const state={$type:threading+'SpinLock',$struct:true,tracking:+!!a,held:0};
            if(target?.$ref)S.write(target,state);
            return state;
        }
        const object=spin?x:a;
        if(object==null)fail('Cannot lock null','ArgumentNullException');
        const record=spin?x:locks.get(object);
        const count=record?.held||0,owned=count>0&&record.owner===active.id;
        if(name==='get_IsHeld')return +(count>0);
        if(name==='IsEntered')return +owned;
        if(name==='get_IsThreadOwnerTrackingEnabled')return x.tracking;
        if(name==='get_IsHeldByCurrentThread'){
            if(!x.tracking)fail('Thread tracking disabled');return +owned;
        }
        if(name==='Exit'){
            if(!owned)fail('Lock is not held by the current thread','Threading.SynchronizationLockException');
            if(--record.held===0&&!spin)locks.delete(object);
            return;
        }
        const reference=args.find(arg=>arg?.$ref);
        if(reference&&S.get(reference))fail('Lock state must be false on entry','ArgumentException');
        const acquired=!count||(!spin&&owned);
        if(!acquired&&name==='Enter'){
            if(spin&&owned)fail('Recursive SpinLock acquisition','Threading.LockRecursionException');
            fail('A contended lock cannot block the Lens script thread');
        }
        if(acquired){
            if(spin){x.owner=active.id;x.held=1}
            else locks.set(object,{owner:active.id,held:count+1});
        }
        if(reference)S.write(reference,+acquired);
        return +acquired;
    }
    const span=ticks=>({$type:spanType,$struct:true,ticks:ticks??0});
    const units={Milliseconds:10000,Seconds:10000000,Minutes:600000000,Hours:36000000000,Days:864000000000};
    function duration(name,target,x,args){
        const [a,b]=args,math=S.i64,num=n=>math.value(n?.ticks??0);
        if(name==='.ctor'){
            const parts=args.length===3?[0,...args]:args;
            const t=args.length===1?span(a):span(math.from(parts.reduce((v,n,i)=>v+n*[units.Days,units.Hours,units.Minutes,units.Seconds,units.Milliseconds][i],0)));
            if(target?.$ref)S.write(target,t);
            return t;
        }
        if(name==='FromTicks')return span(a);
        if(name.startsWith('From')){
            const ms=a*units[name.slice(4)]/10000;
            if(!Number.isFinite(ms)||Math.abs(ms)>922337203685477)fail('TimeSpan overflow','OverflowException');
            return span(math.from(Math.trunc(ms+(ms>=0?.5:-.5))*10000));
        }
        const ticks=x?.ticks??0;
        if(name==='get_Ticks')return ticks;
        if(name.startsWith('get_Total'))return num(x)/units[name.slice(9)];
        if(name.startsWith('get_')){
            const key=name.slice(4);
            return Math.trunc(num(x)/units[key])%({Milliseconds:1000,Seconds:60,Minutes:60,Hours:24}[key]||Infinity);
        }
        if(name==='Add'||name==='Subtract')return span(math.op(name==='Add'?'add.ovf':'sub.ovf',ticks,a.ticks));
        if(name==='Negate'||name==='op_UnaryNegation')return span(math.op('sub.ovf',0,(x||a).ticks));
        if(name==='op_UnaryPlus')return span(a.ticks);
        if(name==='Duration')return span(math.compare(ticks,0)<0?math.op('sub.ovf',0,ticks):ticks);
        if(name==='op_Addition'||name==='op_Subtraction')return span(math.op(name==='op_Addition'?'add.ovf':'sub.ovf',a.ticks,b.ticks));
        if(name==='op_Multiply'||name==='op_Division'){
            if(a?.$type===spanType&&b?.$type===spanType)return num(a)/num(b);
            const value=a?.$type===spanType?(name==='op_Multiply'?num(a)*b:num(a)/b):num(b)*a;
            return span(math.from(Math.round(value)));
        }
        if(name==='GetHashCode')return ticks?.$i64?ticks.lo^ticks.hi:(ticks|0)^Math.floor(ticks/4294967296);
        if(name==='ToString'){
            const v=Math.abs(num(x)),p=n=>String(n).padStart(2,'0'),part=Math.trunc(v%units.Seconds);
            const days=Math.trunc(v/units.Days);
            return (num(x)<0?'-':'')+(days?days+'.':'')+p(Math.trunc(v/units.Hours)%24)+':'+p(Math.trunc(v/units.Minutes)%60)+
                ':'+p(Math.trunc(v/units.Seconds)%60)+(part?'.'+String(part).padStart(7,'0'):'');
        }
        const compare=math.compare((x||a).ticks??0,(x?a:b)?.ticks??0);
        if(name==='Compare'||name==='CompareTo')return compare;
        if(name==='Equals')return +(a?.$type===spanType&&compare===0);
        return +({op_Equality:compare===0,op_Inequality:compare!==0,op_GreaterThan:compare>0,
            op_LessThan:compare<0,op_GreaterThanOrEqual:compare>=0,op_LessThanOrEqual:compare<=0}[name]);
    }
    function watch(name,x){
        if(name==='.ctor'||name==='StartNew')return {$type:'System.Diagnostics.Stopwatch',start:name==='StartNew'?timestamp():null,elapsed:0};
        if(name==='GetTimestamp')return timestamp();
        const elapsed=x.elapsed+(x.start==null?0:timestamp()-x.start);
        switch(name){
            case 'Start':x.start??=timestamp();return;
            case 'Reset':x.elapsed=0;x.start=null;return;
            case 'Restart':x.elapsed=0;x.start=timestamp();return;
            case 'Stop':x.elapsed=elapsed;x.start=null;return;
            case 'get_Elapsed':return span(elapsed);
            case 'get_ElapsedTicks':return elapsed;
            case 'get_ElapsedMilliseconds':return Math.trunc(elapsed/10000);
            case 'get_IsRunning':return +(x.start!=null);
        }
    }

    // Capture Unity's actual default player-loop tree in Editor. Copy it on
    // get and set. A subscriber can add, remove and reorder its own delegates
    // on either side of a built-in callback without modifying other projects.
    const blank=()=>({$type:loopType,$struct:true,type:null,updateDelegate:null,subSystemList:null,updateFunction:0,loopConditionFunction:0});
    function create(node){
        const item=blank();
        item.type=node[0]||null;
        if(node.length>1)item.subSystemList=node.slice(1).map(create);
        return item;
    }
    function clone(item,active=new Set()){
        if(!item||active.has(item))fail('Invalid player loop','ArgumentException');
        active.add(item);
        const copy={...item,subSystemList:item.subSystemList?.map(node=>clone(node,active))??null};
        active.delete(item);
        return copy;
    }
    const defaults=S.doc.playerLoop?create(S.doc.playerLoop):blank();
    let loop=defaults;
    function install(tree){loop=clone(tree)}
    function walk(item){
        if(item.updateDelegate)S.broadcast(item.updateDelegate,[]);
        for(const child of item.subSystemList||[])walk(child);
    }
    let phaseStart=0;
    function phase(name,body,marker){
        for(const _ of boundaries(name,marker))body?.();
    }
    // The same iterator brackets both direct calls and a suspended script
    // phase. PlayerLoop delegates must not replay when the GPU catches up.
    function* boundaries(name,marker){
        const stages=loop.subSystemList||[],type='PlayerLoop.'+name;
        if(name==='TimeUpdate'){
            phaseStart=0;
            for(const o of Array.from(timers))if(now()>=o.due)cancel(o);
            S.tasks?.advance();
            S.workQueue?.advance();
        }
        const index=stages.findIndex(stage=>stage.type===type);
        if(index<0){yield;if(name==='Update')drain();return}
        while(phaseStart<index){
            const entry=stages[phaseStart++];
            if(!entry.type?.startsWith('PlayerLoop.'))walk(entry);
        }
        phaseStart=index+1;
        const stage=stages[index];
        if(stage.updateDelegate)S.broadcast(stage.updateDelegate,[]);
        let called=false;
        for(const child of stage.subSystemList||[]){
            if(marker&&child.type===type+'+'+marker&&!called){yield;called=true}
            walk(child);
            if(name==='Update'&&child.type===type+'+ScriptRunDelayedTasks')drain();
        }
        if(!called)yield;
        if(name==='PostLateUpdate')for(let i=phaseStart;i<stages.length;i++)walk(stages[i]);
    }
    function drain(){
        const queue=work;work=[];
        for(const [callback,state] of queue){
            try{if(typeof callback==='function')callback();else S.broadcast(callback,[state])}
            catch(e){S.reportCallback(e,'SynchronizationContext.Post')}
        }
    }
    function call(type,name,target,args,param,sig){
        const x=S.get(target),[a,b,c]=args;
        if(type===asyncType||type===valueChange)return asyncLocal(type,name,x,a,sig);
        if(S.workQueue&&(S.workQueue.owns(type)||type===threading+'ThreadPool'||type===threading+'RegisteredWaitHandle'))
            return S.workQueue.call(type,name,x,args,sig);
        if(type===tokenType||type===sourceType||type===regType)return cancellation(type,name,target,x,args,sig);
        if(type==='MonoBehaviour'&&name==='get_destroyCancellationToken')return ownerToken(x);
        if(type==='Application'&&name==='get_exitCancellationToken')return token(exit);
        if(type===spanType)return duration(name,target,x,args);
        if(type==='System.Diagnostics.Stopwatch')return watch(name,x);
        if(type==='System.Runtime.ExceptionServices.ExceptionDispatchInfo'){
            if(name==='Capture'){
                if(!a)fail('Cannot capture a null exception','ArgumentNullException');
                return {$type:type,error:a,trace:S.frames?.stackText(a)};
            }
            if(name==='get_SourceException')return x.error;
            const error=x?x.error:a;
            if(error==null)fail('Cannot throw a null exception','ArgumentNullException');
            throw S.frames?S.frames.dispatch(error,x?x.trace:S.frames.stackText(error)):error;
        }
        if(type==='System.Environment'){
            if(name==='get_CurrentManagedThreadId')return active.id;
            if(name==='get_ProcessorCount')return 1;
            if(name==='get_TickCount')return now()*1000|0;
            if(name==='GetEnvironmentVariable')return null;
            if(name==='GetCommandLineArgs')return (S.doc.host?.arguments||[S.doc.host?.identifier||'']).slice();
        }
        // No CLR finalizer queue exists in this single-threaded runtime.
        if(type==='System.GC')return;
        if(type===threading+'Thread'){
            if(name==='get_CurrentThread')return active;
            if(name==='get_ManagedThreadId')return x.id;
            if(name==='get_Name')return x.name;
            if(name==='set_Name'){
                if(x.name!=null)fail('A thread name can only be set once');
                x.name=a;return;
            }
            if(name==='get_IsThreadPoolThread')return +x.pool;
            if(name==='get_IsBackground'||name==='set_IsBackground'){
                if(x.stopped)fail('Thread has stopped','Threading.ThreadStateException');
                if(name==='set_IsBackground'){x.background=!!a;return}
                return +x.background;
            }
            if(name==='get_IsAlive')return +x.running;
            if(name==='get_ThreadState')return x.stopped?16:(x.running?0:8)|(x.background?4:0)|(x.waiting?32:0);
            if(name==='get_Priority')return x.priority;
            if(name==='set_Priority'){
                if(a<0||a>4)fail('Thread priority out of range','ArgumentOutOfRangeException');
                x.priority=a;return;
            }
            if(name!=='VolatileRead'&&name!=='VolatileWrite'&&S.workQueue)
                return S.workQueue.call(type,name,x,args,sig);
        }
        if(type===threading+'Volatile'||name==='VolatileRead'||name==='VolatileWrite'){
            if(name==='Read'||name==='VolatileRead')return S.get(a);
            S.write(a,b);return;
        }
        if(type===threading+'Monitor'||type===threading+'SpinLock')return lock(name,x,args,type===threading+'SpinLock',target);
        if(type===threading+'SynchronizationContext'){
            switch(name){
                case '.ctor':case 'CreateCopy':return context();
                case 'get_Current':return current;
                case 'SetSynchronizationContext':current=a;return;
                case 'OperationStarted':x.operations++;return;
                case 'OperationCompleted':x.operations--;return;
                case 'Send':return x===unity&&active!==main?onThread(main,capture(),()=>S.broadcast(a,[b]),unity):S.broadcast(a,[b]);
                case 'Post':work.push([a,b]);return;
            }
        }
        if(type===threading+'ExecutionContext'||type===threading+'AsyncFlowControl'){
            switch(name){
                case 'IsFlowSuppressed':return +suppressed;
                case 'SuppressFlow':
                    if(suppressed)fail('Context flow is already suppressed');
                    suppressed=true;return {$type:threading+'AsyncFlowControl',$struct:true,done:false};
                case 'Capture':return suppressed?null:{$type:type,current,flow:capture()};
                case 'CreateCopy':
                    if(x.used)fail('Execution context has been consumed');
                    return {$type:type,current:x.current,flow:x.flow};
                case 'RestoreFlow':case 'Undo':case 'Dispose':if(x?.$type!==threading+'ExecutionContext')restore(x);return;
                case 'Equals':return +(a?.done===x.done);
                case 'Run':{
                    if(!a||a.used)fail('An execution context can run only once');
                    a.used=true;
                    return runIn(a.flow,()=>S.broadcast(b,[c]),a.current);
                }
            }
        }
        if(type==='LowLevel.PlayerLoop'){
            if(name==='GetDefaultPlayerLoop')return clone(defaults);
            if(name==='GetCurrentPlayerLoop')return clone(loop);
            if(name==='SetPlayerLoop')return install(a);
        }
        if(type===loopType&&name==='ToString')return x.type?.split(/[.+]/).pop()||'null';
        fail('Unavailable scheduling call '+type+'.'+name,'NotSupportedException');
    }
    function owns(type){return S.workQueue?.owns(type)||type===sourceType||type===regType||type===threading+'AsyncFlowControl'||type===threading+'ExecutionContext'}
    // A Lens owns one execution thread. A writer can recurse, and a
    // reader acquired by the writer contributes to its recursion count.
    function readerWriter(name,x,timeout){
        if(x==null)S.nullCall();
        switch(name){
            case 'get_IsReaderLockHeld':return +(x.reads>0);
            case 'get_IsWriterLockHeld':return +(x.writes>0);
            case 'get_WriterSeqNum':return x.sequence;
            case 'AnyWritersSince':return +((x.sequence-timeout|0)>0);
            case 'AcquireReaderLock':case 'AcquireWriterLock':
                if(timeout< -1||timeout>2147483647)fail('Invalid lock timeout','ArgumentOutOfRangeException');
                if(name==='AcquireReaderLock'&&!x.writes){x.reads++;return}
                if(x.reads)fail('A reader cannot block the Lens thread waiting for itself','ApplicationException');
                if(!x.writes)x.sequence=x.sequence+1|0;
                x.writes++;
                return;
            case 'ReleaseReaderLock':
                if(x.reads){x.reads--;return}
                // A nested read entered under a write lock.
            case 'ReleaseWriterLock':
                if(!x.writes)fail('The lock is not held','ApplicationException');
                x.writes--;
                return;
        }
        fail('Unknown lock operation','NotSupportedException');
    }
    return {namedLocal,readerWriter,call,phase,boundaries,close,release,dispose,owns,span,blank,drain,register,unreg,capture,runIn,machine,continuation,
        get thread(){return active},get isMain(){return active===main},postTo,makeThread,runWorker,onThread,submit,progress,context:()=>current,post:cb=>{if(!closed)work.push([cb,null])}};
}
