// One cooperative task scheduler per scene. Native thread-pool work and
// blocking waits cannot run on the Lens update thread. The compiler reports
// calls which would normally target worker threads.
function polyTasks(S){
    const T='System.Threading.Tasks.',C='System.Runtime.CompilerServices.';
    const taskType=T+'Task',vtType=T+'ValueTask',cancelType=T+'TaskCanceledException';
    const aggregateType='System.AggregateException',invalid='InvalidOperationException';
    const arg='ArgumentException',nil='ArgumentNullException',range='ArgumentOutOfRangeException';
    const timer=new Set(),polls=new Map(),factories=new Map(),loop=S.scheduling,post=loop.post;
    const CREATED=0,WAITING=1,QUEUED=2,RUNNING=3,DONE=5,CANCELED=6,FAULTED=7,ASYNC=64;
    const scheduler={$type:T+'TaskScheduler',id:1},contexts=new WeakMap();
    const canceled=e=>S.catches(e,'System.OperationCanceledException');
    const owns=x=>x?.$task===true;
    const value=t=>t?.startsWith(C)&&(t.includes('Await')||t.includes('MethodBuilder')||t.includes('ConfiguredCancelableAsyncEnumerable')||t.endsWith('ConfiguredAsyncDisposable'))||t?.startsWith(vtType)||t?.startsWith(T+'Sources.ManualResetValueTaskSourceCore');
    const typed=(type,generic)=>type+(generic?'`1':'');
    const struct=(type,props)=>Object.assign({$type:type,$struct:true},props);
    const items=a=>S.collections.items(a);
    const copy=x=>S.val(x);
    const now=()=>S.time.realtimeSinceStartup;
    function fail(msg,type=invalid){throw S.exception(msg,'System.'+type)}
    function need(x,what){if(x==null)fail('Expected '+what,nil);return x}
    function check(t){
        if(!owns(t))fail('Expected a task',arg);
        return t;
    }
    let sequence=0,schedulerId=1;
    function task(generic=false,state=null,options=0){
        return {$task:true,$type:typed(taskType,generic),id:++sequence,status:WAITING,options,
            state,waiting:[],errors:null,token:null,output:null,disposed:false};
    }
    function cancelError(token,t=null){
        const ex=S.exception('A task was canceled.',cancelType);
        ex.token=token;ex.task=t;
        return ex;
    }
    function aggregate(list,text='One or more errors occurred.'){
        const e=S.exception(text,aggregateType,list[0]||null);
        e.errors=list.slice();
        return e;
    }
    function errors(input){
        need(input,'exception');
        const list=input instanceof Error?[input]:Array.from(items(input));
        if(!list.length||list.some(e=>!(e instanceof Error)))fail('Expected a non-empty exception sequence',arg);
        return list;
    }
    function listen(t,callback,defer=false){
        check(t);
        const f=defer?()=>post(callback):callback;
        if(t.status>=DONE)f();
        else t.waiting.push(f);
        return ()=>{const i=t.waiting.indexOf(f);if(i>=0)t.waiting.splice(i,1)};
    }
    function finish(t,status,payload,tryOnly=false){
        if(t.status>=DONE){
            if(tryOnly)return 0;
            fail('Task has already completed');
        }
        if(t.children){
            t.status=4;
            t.deferredFinish=[status,payload];
            return 1;
        }
        if(t.causes){
            payload=status===FAULTED?[...payload,...t.causes]:t.causes;
            status=FAULTED;t.causes=null;
        }
        if(t.detach){t.detach();t.detach=null}
        t.status=status;
        if(status===DONE)t.output=copy(payload);
        else if(status===CANCELED)t.token=payload;
        else t.errors=payload;
        if(t.registration){loop.unreg(t.registration);t.registration=null}
        timer.delete(t);
        const work=t.waiting;t.waiting=[];
        t.invoke=null;t.flow=null;
        // A continuation can attach another awaiter or release its owner.
        // Do not let a new registration replace an existing pending callback.
        for(const callback of work){
            S.step();
            if(t.options&ASYNC)post(callback);else callback();
        }
        return 1;
    }
    function resolved(generic,x,status=DONE){
        const t=task(generic);
        finish(t,status,x);
        return t;
    }
    const completed=resolved(false,undefined);
    function propagate(t,from){
        return finish(t,from.status,from.status===DONE?from.output:from.status===CANCELED?from.token:from.errors);
    }
    function adopt(t,inner){
        if(inner===t)fail('A task cannot await itself');
        if(inner==null){finish(t,CANCELED,null);return}
        listen(inner,()=>propagate(t,inner));
    }
    function unwrap(outer,generic){
        const out=task(generic);
        listen(outer,()=>{
            if(outer.status!==DONE)propagate(out,outer);
            else adopt(out,outer.output);
        });
        return out;
    }
    function result(t,awaiting){
        check(t);
        if(t.status<DONE)loop.progress(()=>t.status>=DONE);
        if(t.status<DONE)fail('A pending task cannot block the Lens thread. Await it.');
        if(t.status===DONE)return copy(t.output);
        const list=t.status===CANCELED?[cancelError(t.token,t)]:t.errors;
        throw awaiting?list[0]:aggregate(list);
    }
    function dispose(t){
        if(t.status<DONE)fail('Cannot dispose a pending task');
        if(t!==completed)t.disposed=true;
    }
    function checkDelay(arg0){
        const ms=arg0?.$type==='System.TimeSpan'?Math.trunc(S.i64.value(arg0.ticks)/10000):arg0;
        if(!Number.isFinite(ms)||ms< -1||ms>2147483647)fail('Invalid task timeout',range);
        return ms;
    }
    // A pending semaphore waiter owns its cancellation registration and
    // timeout until exactly one of release, timeout or cancellation wins.
    function semaphore(op,x,[a,b]){
        if(op==='.ctor'){
            const max=b??2147483647;
            if(max<1||a<0||a>max)fail('Invalid semaphore count',range);
            return {$type:'System.Threading.SemaphoreSlim',count:a,max,queue:new Set()};
        }
        if(!x)S.nullCall();
        if(op==='Dispose'){
            if(x.disposed)return;
            x.disposed=true;
            for(const t of Array.from(x.queue))finish(t,FAULTED,[S.exception('Semaphore disposed','System.ObjectDisposedException')]);
            return;
        }
        if(x.disposed)fail('Semaphore disposed','ObjectDisposedException');
        if(op==='get_CurrentCount')return x.count;
        if(op==='get_AvailableWaitHandle')return S.workQueue.observer(x);
        if(op==='Release'){
            const n=a??1,before=x.count;
            if(n<1)fail('Release count must be positive',range);
            if(n>x.max-x.count)fail('Semaphore already full','Threading.SemaphoreFullException');
            x.count+=n;
            while(x.count&&x.queue.size){
                const t=x.queue.values().next().value;
                x.count--;finish(t,DONE,1);
            }
            if(x.handle&&x.count)S.workQueue.wake(x.handle);
            return before;
        }
        const token=a?.$type==='System.Threading.CancellationToken'?a:b;
        const timed=a!=null&&a!==token,ms=checkDelay(timed?a:-1);
        if(token?.owner?.canceled){
            if(op==='Wait')throw cancelError(token);
            return resolved(timed,token,CANCELED);
        }
        if(op==='Wait'&&!x.count&&ms){
            loop.progress(()=>x.count||x.disposed||token?.owner?.canceled);
            if(token?.owner?.canceled)throw cancelError(token);
            if(x.disposed)fail('Semaphore disposed','ObjectDisposedException');
        }
        if(x.count||!ms){
            const taken=+(x.count>0);
            if(taken)x.count--;
            return op==='Wait'?taken:resolved(timed,taken);
        }
        if(op==='Wait')fail('A semaphore wait cannot block this Lens thread. Use WaitAsync.');
        const t=task(timed,null,ASYNC);
        x.queue.add(t);t.detach=()=>x.queue.delete(t);
        if(token?.owner)t.registration=loop.register(token.owner,()=>finish(t,CANCELED,token,true));
        if(ms>0){t.due=now()+ms/1000;t.timeoutValue=0;timer.add(t)}
        return t;
    }
    // Lazy<T> is evaluated synchronously on the VM thread. PublicationOnly
    // accepts the first result (including a recursive publication) and
    // retries failures. The other modes cache factory exceptions, but
    // construction through the parameterless activator remains retryable.
    function makeLazy(form,mode,input){
        if(form==='factory'&&input==null)fail('valueFactory',nil);
        if(!Number.isInteger(mode)||mode<0||mode>2)fail('mode',range);
        const ready=form==='value';
        return {$type:'System.Lazy`1',form,mode,ready,running:false,
            factory:ready?null:input,output:ready?copy(input):undefined};
    }
    function readLazy(name,ref){
        const x=S.get(ref);
        if(!x)fail('Lazy instance is null','NullReferenceException');
        if(name==='get_IsValueCreated')return +x.ready;
        if(name==='ToString'){
            if(!x.ready)return 'Value is not created.';
            if(x.output==null)fail('Value is null','NullReferenceException');
            return S.call('System.Object','ToString',x.output,[]);
        }
        if(x.ready)return copy(x.output);
        if(x.failed)throw x.error;
        const factory=x.form==='factory',exclusive=x.mode!==1;
        if(!x.factory)fail('The type has no public parameterless constructor','MissingMemberException');
        if(factory&&exclusive&&x.running)fail('ValueFactory attempted to access the Value property of this instance.');
        x.running=true;
        try{
            const output=factory?S.broadcast(x.factory,[]):x.factory();
            if(!x.ready){x.output=copy(output);x.ready=true;x.factory=null}
            return copy(x.output);
        }catch(error){
            if(factory&&exclusive){x.failed=true;x.error=error;x.factory=null}
            throw error;
        }finally{x.running=false}
    }
    function lazy(args,flag,create){
        const ref=args[0],existing=S.get(ref);
        if(flag?S.get(args[1]):existing!=null)return existing;
        const gate=flag?args[2]:args.length===3?args[1]:null;
        if(gate&&!S.get(gate))S.write(gate,{$type:'System.Object'});
        const item=create();
        if(!flag&&item==null)fail('The initializer must return a non-null value');
        if(flag||S.get(ref)==null)S.write(ref,item);
        if(flag)S.write(args[1],1);
        return S.get(ref);
    }
    function io(name,[x,a,b,c,callback,state],slot,end){
        if(name==='Begin'){
            const source=check(x),r=task(x.$type!==taskType,b);
            r.wasSync=+(source.status>=DONE);
            listen(source,()=>{propagate(r,source);if(a)S.broadcast(a,[r])});
            return r;
        }
        if(name==='End')return result(check(x),true);
        const reading=name.includes('Read');
        if(name.startsWith('End')){
            need(a,'asynchronous operation');
            if(a.stream!==x||a.reading!==reading||a.ended)fail('Invalid or completed stream operation',arg);
            if(a.status<DONE)fail('Pending stream I/O cannot block the Lens thread');
            a.ended=true;
            return result(a,true);
        }
        if(name.endsWith('Async')){
            const t=task(reading);
            let done=false;
            const finishIO=pending=>{
                if(done)return;
                done=true;
                try{finish(t,DONE,S.run(S.method(end,x),[x,pending]))}
                catch(e){if(canceled(e))finish(t,CANCELED,e.token);else finish(t,FAULTED,[e])}
            };
            const cb={$type:'System.AsyncCallback',args:1,id:{},receiver:null,$nativeDelegate:finishIO};
            const pending=S.run(S.method(slot,x),[x,a,b,c,cb,null]);
            if(owns(pending)&&pending.status>=DONE)finishIO(pending);
            return t;
        }
        const op=task(reading,state);
        op.stream=x;op.reading=reading;
        try{finish(op,DONE,S.run(S.method(slot,x),[x,a,b,c]))}
        catch(e){if(canceled(e))finish(op,CANCELED,e.token);else finish(op,FAULTED,[e])}
        if(callback)post(()=>S.broadcast(callback,[op]));
        return op;
    }
    function cancelled(generic,value){return resolved(generic,value?.token??value,CANCELED)}
    function delay(arg0,token){
        const ms=checkDelay(arg0);
        if(token?.owner?.canceled)return resolved(false,token,CANCELED);
        if(!ms)return completed;
        const t=task();
        if(ms>0){t.due=now()+ms/1000;timer.add(t)}
        if(token?.owner)t.registration=loop.register(token.owner,()=>finish(t,CANCELED,token,true));
        return t;
    }
    function advance(){
        for(const poll of Array.from(polls.values())){S.step();poll()}
        const clock=now();
        for(const t of Array.from(timer))if(t.due<=clock)finish(t,DONE,t.timeoutValue,true);
    }
    function close(){
        for(const t of timer)loop.unreg(t.registration);
        timer.clear();polls.clear();factories.clear();
    }
    function sequenceOf(input){
        const list=Array.from(items(need(input,'tasks')));
        for(const t of list)check(t);
        return list;
    }
    function all(input,generic){
        const list=sequenceOf(input),out=task(generic);
        function settle(){
            const causes=[];
            let stopped=null;
            for(const item of list){
                if(item.status===FAULTED)causes.push(...item.errors);
                if(item.status===CANCELED&&!stopped)stopped=item;
            }
            if(causes.length)finish(out,FAULTED,causes);
            else if(stopped)finish(out,CANCELED,stopped.token);
            else finish(out,DONE,generic?list.map(t=>copy(t.output)):undefined);
        }
        let count=list.length;
        if(!count)settle();
        for(const t of list)listen(t,()=>{if(!--count)settle()});
        return out;
    }
    function any(input){
        const list=sequenceOf(input);
        if(!list.length)fail('WhenAny needs at least one task',arg);
        const out=task(true),remove=[];
        for(const t of list){
            if(out.status===DONE)break;
            remove.push(listen(t,()=>{
                if(!finish(out,DONE,t,true))return;
                for(const off of remove)off();
                remove.length=0;
            }));
        }
        return out;
    }
    function boolWait(tasks,first,timeout,token){
        if(token?.owner?.canceled)throw cancelError(token);
        const zero=checkDelay(timeout??-1)===0;
        for(const t of tasks)check(t);
        const finished=t=>t.status>=DONE;
        if(!zero&&tasks.length){
            loop.progress(()=>token?.owner?.canceled||(first?tasks.some(finished):tasks.every(finished)));
            if(token?.owner?.canceled)throw cancelError(token);
        }
        const index=tasks.findIndex(finished);
        if(first&&(index>=0||!tasks.length||zero))return index;
        if(!first&&tasks.every(finished)){
            const causes=[];
            for(const t of tasks){
                if(t.status===FAULTED)causes.push(...t.errors);
                if(t.status===CANCELED)causes.push(cancelError(t.token,t));
            }
            if(causes.length)throw aggregate(causes);
            return 1;
        }
        if(zero)return 0;
        fail('A blocking wait cannot make progress on the Lens thread. Await it.');
    }
    function start(t,inline=false){
        if(t.status!==CREATED||!t.invoke)fail('Task cannot start twice');
        if(t.disposed)fail('Task was disposed','ObjectDisposedException');
        t.status=QUEUED;
        const execute=()=>{
            const thread=loop.thread,before=thread.task;
            thread.task=t;
            t.status=RUNNING;
            if(t.registration){loop.unreg(t.registration);t.registration=null}
            try{
                const v=t.invoke();
                if(t.flatten)adopt(t,v);
                else finish(t,DONE,v);
            }catch(e){
                if(!S.catchable(e)||t.status>=DONE)throw e;
                if(canceled(e)&&(t.apm||t.flatten||t.cancel?.owner?.canceled&&e.token?.owner===t.cancel.owner))
                    finish(t,CANCELED,e.token);
                else finish(t,FAULTED,[e]);
            }finally{thread.task=before}
        };
        const f=()=>{
            if(t.status!==QUEUED)return;
            const ctx=t.scheduler?.context;
            if(!inline&&!ctx)loop.runWorker(t.flow,execute);
            else loop.runIn(t.flow,execute,ctx??null);
        };
        if(inline)f();
        else post(t.scheduler?.context?f:loop.submit(f));
    }
    function schedulerFor(args,params,owner){
        const i=params.indexOf(T+'TaskScheduler');
        if(i<0)return owner?.scheduler||activeScheduler();
        return need(args[i],'task scheduler');
    }
    function activeScheduler(){
        const current=loop.thread.task;
        return current&&!(current.options&16)&&current.scheduler||scheduler;
    }
    function validOptions(option,continuation,group=false){
        const allowed=continuation?0xf007f:0x5f;
        if(option&~allowed||option&2&&option&0x80000||
           (option&0x70000)===0x70000||group&&option&0x70000)
            fail('Invalid task options',range);
        return option;
    }
    // Children attached by an executing delegate participate in its final
    // transition. A task started by Run explicitly denies child attachment.
    function attach(t){
        const current=loop.thread.task;
        if(!(t.options&4)||!current||current.options&8||current.status!==RUNNING)return;
        const parent=current;
        parent.children=(parent.children||0)+1;
        listen(t,()=>{
            if(t.status===FAULTED)(parent.causes??=[]).push(aggregate(t.errors));
            if(!--parent.children&&parent.deferredFinish){
                const [status,output]=parent.deferredFinish;
                parent.deferredFinish=null;
                finish(parent,status,output);
            }
        });
    }
    function observeToken(t,token,lazy=false){
        if(!token?.owner||lazy)return;
        if(token.owner.canceled)finish(t,CANCELED,token);
        else t.registration=loop.register(token.owner,()=>finish(t,CANCELED,token,true));
    }
    function schedule(type,name,receiver,args,params,flags,prior=null){
        const source=param=>args[params.indexOf(param)];
        const factory=name==='StartNew'?receiver:null;
        const token=source('System.Threading.CancellationToken')??factory?.token;
        const state=source('System.Object');
        const handler=need(args[0],'task delegate');
        const continuation=!!prior;
        const option=validOptions(source(T+(continuation?'TaskContinuationOptions':'TaskCreationOptions'))??
            factory?.options??(name==='Run'?8:0),continuation);
        const executor=name==='Run'?scheduler:schedulerFor(args,params,factory);
        const t=task(!!(flags&1),state??null,option&0x5f);
        t.status=CREATED;t.cancel=token;t.flatten=!!(flags&2);
        t.scheduler=executor;t.flow=loop.capture();
        t.invoke=()=>S.broadcast(handler,(prior?[prior]:[]).concat(params.includes('System.Object')?[state]:[]));
        attach(t);
        observeToken(t,token,!!(option&32));
        if(t.status===CANCELED)return t;
        if(prior){
            t.status=WAITING;
            const run=()=>{
                if(t.status!==WAITING)return;
                t.detach=null;
                const mask=prior.status===DONE?0x10000:prior.status===FAULTED?0x20000:0x40000;
                if(option&mask||token?.owner?.canceled)finish(t,CANCELED,token);
                else{
                    t.status=CREATED;
                    start(t,!!(option&0x80000));
                }
            };
            const detach=listen(prior,run);
            if(t.status===WAITING)t.detach=detach;
        }else if(name!=='.ctor')start(t);
        return t;
    }
    function factory(type,name,args,params){
        const source=param=>args[params.indexOf(param)];
        const preference=source(T+'TaskScheduler');
        if(params.length===1&&preference===null)fail('Missing scheduler',nil);
        return {$type:type,token:source('System.Threading.CancellationToken')||null,
            scheduler:preference||null,options:validOptions(source(T+'TaskCreationOptions')||0,false),
            continuation:validOptions(source(T+'TaskContinuationOptions')||0,true,true)};
    }
    // ContinueWhenAll observes completion, including canceled and faulted
    // antecedents. The handler receives the snapshot, never an array of results.
    function continueGroup(owner,args,params,any,generic){
        const list=sequenceOf(args[0]),handler=need(args[1],'continuation');
        if(!list.length)fail('At least one antecedent is required',arg);
        const token=args[params.indexOf('System.Threading.CancellationToken')]??owner.token;
        const option=validOptions(args[params.indexOf(T+'TaskContinuationOptions')]??owner.continuation,true,true);
        const executor=schedulerFor(args,params,owner);
        const t=task(generic,null,option&0x5f);
        t.scheduler=executor;t.flow=loop.capture();t.cancel=token;
        const remove=[];
        t.detach=()=>{while(remove.length)remove.pop()()};
        attach(t);
        observeToken(t,token,!!(option&32));
        let pending=any?1:list.length;
        for(const item of list){
            if(t.status!==WAITING)break;
            const complete=()=>{
                if(t.status!==WAITING||--pending)return;
                t.detach();t.detach=null;
                if(token?.owner?.canceled){finish(t,CANCELED,token);return}
                t.invoke=()=>S.broadcast(handler,[any?item:list]);
                t.status=CREATED;
                start(t,!!(option&0x80000));
            };
            const off=listen(item,complete);
            if(t.status===WAITING)remove.push(off);
        }
        return t;
    }
    function asyncResult(x,name,slot){
        if(!owns(x))return S.run(S.method(slot,x),[S.receiver(x)]);
        if(name==='get_IsCompleted')return +(x.status>=DONE);
        if(name==='get_CompletedSynchronously')return x.wasSync??0;
        if(name==='get_AsyncState')return x.state;
        throw Error('Unsupported async result member '+name);
    }
    // Bridge the standard begin/end delegates. Existing asynchronous results
    // can be polled on the script update instead of blocking on a wait handle.
    function fromAsync(owner,args,params,generic,slots){
        const reuse=params[0]==='System.IAsyncResult',begin=need(args[0],'operation'),end=need(args[1],'end delegate');
        const options=params.indexOf(T+'TaskCreationOptions');
        const flags=validOptions(options<0?owner.options:args[options],false);
        if(flags&~(reuse?7:4))fail('Unsupported creation options for asynchronous calls',range);
        const executor=schedulerFor(args,params,owner);
        const stateIndex=(options<0?args.length:options)-1;
        const state=reuse?null:args[stateIndex];
        const t=task(generic,state,flags);
        t.scheduler=executor;t.flow=loop.capture();
        let finished=false;
        function complete(result){
            if(finished)return;
            finished=true;
            polls.delete(t);
            t.status=CREATED;
            t.invoke=()=>S.broadcast(end,[result]);
            t.apm=true;
            start(t,true);
        }
        function observe(result){
            need(result,'async result');
            if(asyncResult(result,'get_IsCompleted',slots[0]))complete(result);
            else if(owns(result))t.detach=listen(result,()=>complete(result));
            else polls.set(t,()=>{if(asyncResult(result,'get_IsCompleted',slots[0]))complete(result)});
        }
        if(reuse){attach(t);observe(begin)}
        else{
            const cb={$type:'System.AsyncCallback',args:1,id:{},receiver:null,$nativeDelegate:complete};
            const pending=S.broadcast(begin,[...args.slice(2,stateIndex),cb,state]);
            attach(t);
            if(!finished)observe(pending);
        }
        return t;
    }
    // Configuring an async enumerable is lazy. Only GetAsyncEnumerator
    // starts the source, and disposal must itself be awaited on break.
    function stream(name,target,args,slots){
        const [a,b]=args,seed=slots?{
            slots,owner:a,token:S.zero('System.Threading.CancellationToken'),capture:true
        }:S.get(target);
        const type=C+(seed.slots.length===1?'ConfiguredAsyncDisposable':'ConfiguredCancelableAsyncEnumerable`1');
        const invoke=(index,values=[])=>{
            if(seed.owner==null)S.nullCall();
            return sourceCall(seed,index,values);
        };
        switch(name){
            case 'ConfigureAwait':return struct(type,{...seed,capture:!!(slots?b:a)});
            case 'WithCancellation':return struct(type,{...seed,token:copy(slots?b:a)});
            case 'GetAsyncEnumerator':return struct(type+'+Enumerator',{
                slots:seed.slots,owner:invoke(1,[copy(seed.token)]),capture:seed.capture
            });
            case 'get_Current':return copy(invoke(3));
            case 'MoveNextAsync':case 'DisposeAsync':{
                const move=name==='MoveNextAsync',pending=invoke(move?2:0);
                return call(typed(vtType,move),'ConfigureAwait',pending,[seed.capture],'System.Boolean',+move,0);
            }
        }
        throw Error('Unknown async stream operation '+name);
    }
    function builder(type,name,x,args,generic){
        // MoveNext and await registration compile to direct state-machine
        // calls. The iterator uses its own resettable completion source.
        if(type===C+'AsyncIteratorMethodBuilder'){
            if(name==='Create')return struct(type,{});
            if(name==='Complete')return;
            throw Error('Unknown async iterator builder operation '+name);
        }
        const isVoid=type===C+'AsyncVoidMethodBuilder',isValue=type.includes('ValueTask');
        if(name==='Create'){
            const data=struct(type,{source:task(generic),context:loop.context()});
            if(isVoid&&data.context)data.context.operations++;
            return data;
        }
        const owned=x.source||(x.source=task(generic));
        if(name==='SetStateMachine'){
            need(args[0],'state machine');
            if(x.bound)fail('Builder already initialized');
            x.bound=true;
            return;
        }
        if(name==='get_Task')return isValue?struct(typed(vtType,generic),{source:owned}):owned;
        if(name==='SetResult'){
            finish(owned,DONE,args[0]);
        }else if(name==='SetException'){
            const ex=need(args[0],'exception');
            if(!S.catchable(ex))throw ex;
            if(isVoid)post(()=>{throw ex});
            if(canceled(ex))finish(owned,CANCELED,ex.token);
            else finish(owned,FAULTED,[ex]);
        }else throw Error('Unknown builder operation '+name);
        if(isVoid&&x.context)x.context.operations--;
    }
    function exceptionApi(name,x,args){
        const [a,b]=args;
        if(name==='.ctor'){
            const text=typeof a==='string'?a:null,source=text!=null?b:a;
            const causes=source===undefined?[]:source instanceof Error?[source]:Array.from(items(need(source,'exceptions')));
            if(causes.some(e=>!(e instanceof Error)))fail('Invalid inner exception',arg);
            return aggregate(causes,text??undefined);
        }
        if(name==='get_InnerExceptions')return x.view??=S.collections.readOnly(x.errors);
        if(name==='GetBaseException'){
            let e=x;
            while(e.$type===aggregateType&&e.errors?.length===1)e=e.errors[0];
            return e;
        }
        if(name==='Flatten'){
            const work=[x],flat=[];
            for(let i=0;i<work.length;i++)
                for(const e of work[i].errors)if(e.$type===aggregateType)work.push(e);else flat.push(e);
            return aggregate(flat,x.managedMessage||x.message);
        }
        if(name==='Handle'){
            need(a,'predicate');
            const left=x.errors.filter(e=>!S.broadcast(a,[e]));
            if(left.length)throw aggregate(left,x.managedMessage||x.message);
            return;
        }
        throw Error('Unknown aggregate operation '+name);
    }
    // ManualResetValueTaskSourceCore is a value type. A new version invalidates
    // handles from the previous operation even if the owner is reused.
    function manual(name,x,args){
        const [a,b,token,flags]=args;
        const version=x.version||0;
        function valid(id){
            if(id!==version)fail('ValueTask token does not belong to this operation');
        }
        function notify(record,defer){
            const execute=()=>S.broadcast(record.callback,[record.state]);
            if(defer)post(execute);else execute();
        }
        switch(name){
            case 'get_Version':return version;
            case 'get_RunContinuationsAsynchronously':return +!!x.deferred;
            case 'set_RunContinuationsAsynchronously':x.deferred=!!a;return;
            case 'Reset':
                x.version=(version+1)<<16>>16;
                x.status=0;x.output=null;x.error=null;x.callback=null;
                return;
            case 'GetStatus':valid(a);return x.status||0;
            case 'GetResult':
                valid(a);
                if(!x.status)fail('The value source has not completed');
                if(x.error)throw x.error;
                return copy(x.output);
            case 'OnCompleted':{
                valid(token);
                need(a,'continuation');
                if(x.callback)fail('Only one continuation may be registered');
                x.callback={callback:a,state:b,flags};
                if(x.status)notify(x.callback,true);
                return;
            }
            case 'SetResult':case 'SetException':
                if(x.status)fail('The value source has already completed');
                if(name==='SetResult'){
                    x.status=1;x.output=copy(a);
                }else{
                    x.error=need(a,'exception');
                    x.status=canceled(a)?3:2;
                }
                if(x.callback)notify(x.callback,x.deferred);
                return;
        }
        throw Error('Unknown value task source operation '+name);
    }
    // User implementations are reached through their exact interface slots,
    // including explicit implementations and boxed struct receivers.
    function sourceCall(record,slot,args){
        const owner=S.receiver(record.owner);
        return S.run(S.method(record.slots[slot],record.owner),[owner,...args]);
    }
    function sourceStatus(record){return sourceCall(record,0,[record.token])}
    function sourceResult(record){return sourceCall(record,1,[record.token])}
    function sourceResume(record,fn,state,flags){
        const cb={$type:'System.Action`1',id:{},receiver:null,args:1,$nativeDelegate:fn};
        return sourceCall(record,2,[cb,state,record.token,flags]);
    }
    function sourceAsTask(record,generic){
        const t=task(generic);
        const resolve=()=>{
            let output;
            try{output=sourceResult(record)}
            catch(e){
                if(!S.catchable(e))throw e;
                if(canceled(e))finish(t,CANCELED,e.token);
                else finish(t,FAULTED,[e]);
                return;
            }
            finish(t,DONE,output);
        };
        if(sourceStatus(record)!==0)resolve();
        else sourceResume(record,resolve,t,0);
        return t;
    }
    function call(type,name,target,args,sig,flags,blank,slots){
        const x=S.get(target),[a,b]=args,params=sig?sig.split(','):[];
        const generic=!!(flags&1);
        if(type===aggregateType)return exceptionApi(name,x,args);
        if(type.startsWith(T+'Sources.ManualResetValueTaskSourceCore'))return manual(name,x,args);
        if(type==='System.Collections.ObjectModel.ReadOnlyCollection`1')
            return S.collections.call(type,name,target,args);
        if(type.startsWith(C)){
            if(type.includes('MethodBuilder'))return builder(type,name,x,args,generic);
            const yieldNow=type.includes('YieldAwait');
            if(name==='GetAwaiter')return struct(yieldNow?C+'YieldAwaitable+YieldAwaiter':
                type+'+Configured'+(type.includes('ValueTask')?'ValueTask':'Task')+'Awaiter',
                {yieldNow,source:x?.source,capture:x?.capture,inline:x?.inline,result:x?.result,custom:x?.custom});
            if(x?.custom){
                if(name==='get_IsCompleted')return +(sourceStatus(x.custom)!==0);
                if(name==='GetResult')return sourceResult(x.custom);
                if(name==='OnCompleted'||name==='UnsafeOnCompleted'){
                    const options=(x.capture?1:0)|(name==='OnCompleted'?2:0);
                    return sourceResume(x.custom,cb=>S.broadcast(cb,[]),need(a,'continuation'),options);
                }
            }
            if(name==='get_IsCompleted')return +(!yieldNow&&(x.inline||check(x.source).status>=DONE));
            if(name==='GetResult')return yieldNow?undefined:x.inline?copy(x.result):result(x.source,true);
            if(name==='OnCompleted'||name==='UnsafeOnCompleted'){
                need(a,'continuation');
                // A completed await skips registration. For asynchronous
                // completion capture the scheduling target at subscription,
                // even when the producer resolves in a different context.
                const main=x.capture!==false&&loop.isMain&&!!loop.context();
                const flow=name==='OnCompleted'?loop.capture():null;
                const resume=()=>flow?loop.runIn(flow,()=>S.broadcast(a,[])):S.broadcast(a,[]);
                if(yieldNow||x.inline||x.source?.status>=DONE)loop.postTo(main,resume);
                else listen(x.source,()=>{
                    if(main!==loop.isMain)loop.postTo(main,resume);
                    else resume();
                });
                return;
            }
        }
        if(type===T+'TaskScheduler'){
            if(name==='get_Current')return activeScheduler();
            if(name==='get_Default')return scheduler;
            if(name==='get_Id')return x.id;
            if(name==='get_MaximumConcurrencyLevel')return 1;
            if(name==='FromCurrentSynchronizationContext'){
                const ctx=loop.context();
                if(!ctx)fail('No current synchronization context');
                if(!contexts.has(ctx))contexts.set(ctx,{$type:type,id:++schedulerId,context:ctx});
                return contexts.get(ctx);
            }
        }
        if(type.startsWith(T+'TaskFactory')){
            if(name==='.ctor')return factory(type,name,args,params);
            if(name==='StartNew')return schedule(type,name,x,args,params,flags);
            if(name==='ContinueWhenAny'||name==='ContinueWhenAll')
                return continueGroup(x,args,params,name==='ContinueWhenAny',generic);
            if(name==='FromAsync')return fromAsync(x,args,params,generic,slots);
            if(name==='get_Scheduler')return x.scheduler;
            if(name==='get_CancellationToken')return x.token||S.zero('System.Threading.CancellationToken');
            if(name==='get_CreationOptions')return x.options;
            if(name==='get_ContinuationOptions')return x.continuation;
        }
        if(type===cancelType){
            if(name==='get_Task')return x.task||null;
            if(name==='.ctor'){
                const t=owns(a)?a:null;
                const error=cancelError(t?.token||args.find(i=>i?.$type==='System.Threading.CancellationToken'),t);
                if(typeof a==='string')error.message=a;
                if(b instanceof Error)error.inner=b;
                return error;
            }
        }
        if(type===T+'TaskCompletionSource`1'){
            if(name==='.ctor'){
                const options=args[params.indexOf(T+'TaskCreationOptions')]??0;
                if(options&~(ASYNC|4))fail('Invalid completion source options',range);
                return {$type:type,task:task(true,args[params.indexOf('System.Object')]??null,options)};
            }
            if(name==='get_Task')return x.task;
            const tryOnly=name.startsWith('Try');
            if(name.endsWith('SetResult'))return finish(x.task,DONE,a,tryOnly);
            if(name.endsWith('SetException'))return finish(x.task,FAULTED,errors(a),tryOnly);
            if(name.endsWith('SetCanceled'))return finish(x.task,CANCELED,a,tryOnly);
        }
        const isValue=type===vtType||type===vtType+'`1';
        if(isValue){
            if(name==='.ctor'){
                const data=slots?{custom:{owner:need(a,'value source'),token:b,slots}}:
                    params[0]===taskType||params[0]===typed(taskType,true)?{source:need(a,'task')}:{result:copy(a)};
                const v=struct(type,data);
                if(target?.$ref)S.write(target,v);
                return v;
            }
            if(x?.custom){
                const record=x.custom;
                if(name==='get_Result')return sourceResult(record);
                if(name==='AsTask'||name==='Preserve'){
                    const source=sourceAsTask(record,generic);
                    return name==='AsTask'?source:struct(type,{source});
                }
                if(name==='get_IsCompleted')return +(sourceStatus(record)!==0);
                if(name==='get_IsCompletedSuccessfully')return +(sourceStatus(record)===1);
                if(name==='get_IsFaulted')return +(sourceStatus(record)===2);
                if(name==='get_IsCanceled')return +(sourceStatus(record)===3);
                if(name==='GetAwaiter'||name==='ConfigureAwait')
                    return struct(typed(C+(name==='GetAwaiter'?'ValueTaskAwaiter':'ConfiguredValueTaskAwaitable'),generic),
                        {custom:record,capture:name==='GetAwaiter'||!!a});
            }
            const resultValue=x?.result===undefined?blank:x.result;
            if(name==='AsTask')return x?.source||(generic?resolved(true,resultValue):completed);
            if(!x?.source&&!x?.custom){
                if(name==='get_Result')return copy(resultValue);
                if(name==='get_IsCompleted'||name==='get_IsCompletedSuccessfully')return 1;
                if(name==='get_IsCanceled'||name==='get_IsFaulted')return 0;
                if(name==='GetAwaiter'||name==='ConfigureAwait')
                    return struct(typed(C+(name==='GetAwaiter'?'ValueTaskAwaiter':'ConfiguredValueTaskAwaitable'),generic),
                        {inline:true,result:copy(resultValue),capture:name==='GetAwaiter'||!!a});
            }
            if(name==='Preserve')return copy(x);
            if(name==='Equals'||name==='op_Equality'||name==='op_Inequality'){
                const l=name==='Equals'?x:a,r=name==='Equals'?a:b;
                const eq=l?.custom||r?.custom?l?.custom?.owner===r?.custom?.owner&&l?.custom?.token===r?.custom?.token:
                    l?.source||r?.source?l?.source===r?.source:S.collections.equal(l?.result??blank,r?.result??blank);
                return +(name==='op_Inequality'?!eq:eq);
            }
            if(name==='ToString')return generic&&(!x?.source||x.source.status===DONE)?String(x?.source?.output??x?.result??''):'';
            if(name==='GetHashCode')return x?.source?.id??(typeof x?.result==='number'?x.result|0:0);
        }
        const t=isValue?x.source:x;
        switch(name){
            case '.ctor':case 'Run':return schedule(type,name,x,args,params,flags);
            case 'Start':case 'RunSynchronously':
                if(!owns(t)||t.status!==CREATED||t.cancel?.owner?.canceled)fail('Cannot start this task');
                t.scheduler=schedulerFor(args,params);
                return start(t,name==='RunSynchronously');
            case 'get_Factory':{
                const key=blank||type;
                if(!factories.has(key))factories.set(key,factory(typed(T+'TaskFactory',generic),name,[],[]));
                return factories.get(key);
            }
            case 'ContinueWith':return schedule(type,name,x,args,params,flags,t);
            case 'Unwrap':return unwrap(a,generic);
            case 'get_CompletedTask':return completed;
            case 'get_CurrentId':return loop.thread.task?.id??null;
            case 'FromResult':return resolved(true,a);
            case 'FromException':return resolved(generic,errors(a),FAULTED);
            case 'FromCanceled':
                if(!a?.owner?.canceled)fail('Token must be canceled',range);
                return resolved(generic,a,CANCELED);
            case 'Delay':return delay(a,b);
            case 'Yield':return struct(C+'YieldAwaitable',{});
            case 'WhenAll':return all(a,generic);
            case 'WhenAny':return any(a);
            case 'get_Result':return result(t,false);
            case 'get_Id':return t.id;
            case 'get_Status':return t.status;
            case 'get_CreationOptions':return t.options;
            case 'get_AsyncState':return t.state;
            case 'get_IsCompleted':return +(t.status>=DONE);
            case 'get_IsCompletedSuccessfully':return +(t.status===DONE);
            case 'get_IsCanceled':return +(t.status===CANCELED);
            case 'get_IsFaulted':return +(t.status===FAULTED);
            case 'get_Exception':return t.status===FAULTED?aggregate(t.errors):null;
            case 'ConfigureAwait':return struct(typed(C+'Configured'+(isValue?'ValueTask':'Task')+'Awaitable',generic),{source:t,capture:!!a});
            case 'GetAwaiter':return struct(typed(C+(isValue?'ValueTask':'Task')+'Awaiter',generic),{source:t,capture:true});
            case 'Wait':case 'WaitAll':case 'WaitAny':{
                const token=args[params.indexOf('System.Threading.CancellationToken')];
                const timeout=args[params.findIndex(p=>p==='System.Int32'||p==='System.TimeSpan')];
                return boolWait(name==='Wait'?[t]:sequenceOf(a),name==='WaitAny',timeout,token);
            }
            case 'Dispose':return dispose(t);
        }
        throw Error('Missing task operation '+type+'.'+name);
    }
    function completion(generic=false){
        const t=task(generic,null,ASYNC);
        return {task:t,resolve:value=>finish(t,DONE,generic?value:null,true)};
    }
    return {completion,io,semaphore,cancelled,lazy,makeLazy,readLazy,call,stream,asyncResult,advance,close,dispose,owns,value};
}
