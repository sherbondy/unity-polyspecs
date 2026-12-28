// Unity awaitables are single-consumer. A completion source invokes its
// continuation synchronously. Frame requests are partitioned by phase to
// avoid an extra editor frame or an accidental re-entry into the same queue.
function polyAwaitables(S){
    const loop=S.scheduling,typed='Awaitable`1';
    const queues={fixed:new Set(),update:new Set(),end:new Set()};
    const operations=new Set();
    const fail=(message,type='InvalidOperationException')=>{throw S.exception(message,'System.'+type)};
    function cancellation(token){
        const e=S.exception('The operation was canceled.','System.OperationCanceledException');
        e.token=token;
        return e;
    }
    const make=generic=>({$type:generic?typed:'Awaitable',done:false,consumed:false});
    const awaiter=source=>({$type:source.$type+'+Awaiter',$struct:true,source});
    function detach(a){
        if(a.queue instanceof Map)deferred.delete(a);
        a.queue?.delete(a);
        if(a.registration)loop.unreg(a.registration);
        if(a.operation){
            a.operation.completed=S.combine(a.operation.completed,a.handler,true);
            operations.delete(a);
        }
        a.operation=a.handler=a.queue=a.registration=null;
    }
    // A method returning an Awaitable completes for its caller on the
    // kind of thread it started on. The body can switch in either direction.
    // A plain AwaitableCompletionSource has no such affinity.
    const ready=a=>a.done&&(a.affinity==null||a.affinity===loop.isMain);
    const method=generic=>({...make(generic),affinity:loop.isMain});
    function dispatch(a,callback){
        if(ready(a))S.broadcast(callback,[]);
        else loop.postTo(a.affinity,()=>S.broadcast(callback,[]));
    }
    function finish(a,output,error,attempt=false){
        if(a.done){
            if(attempt)return 0;
            fail('The awaitable has already completed');
        }
        a.done=true;
        a.output=S.val(S.get(output));
        a.error=error;
        detach(a);
        const pending=a.pending;
        a.pending=null;
        if(pending)dispatch(a,pending);
        return 1;
    }
    function usable(a){
        if(!a||a.consumed)fail('An Awaitable may only be consumed once');
        return a;
    }
    function result(a){
        usable(a);
        if(!a.done)fail('The awaitable is still pending');
        a.consumed=true;
        if(a.error)throw a.error;
        const value=a.output;a.output=null;
        return S.val(value);
    }
    // Some hosts have an explicit readiness signal rather than a frame
    // deadline. Store each observer independently so cancellation or
    // teardown detaches only that observer, including pre-canceled tokens.
    const deferred=new Set();
    function wait(queue,generic,token,read){
        const a=make(generic);
        a.queue=queue;queue.set(a,read);deferred.add(a);
        wire(a,token);
        return a;
    }
    function release(queue){
        for(const [a,read] of Array.from(queue)){
            if(a.done)continue;
            let value,error;
            try{value=read()}catch(ex){error=ex}
            try{finish(a,value,error,true)}
            catch(ex){S.reportCallback(ex,'Awaitable completion')}
        }
    }
    function wire(a,token){
        if(token?.owner)a.registration=loop.register(token.owner,()=>finish(a,null,cancellation(token),true));
    }
    function delayed(kind,token,seconds){
        if(!loop.isMain)fail('Switch to the Unity main thread before requesting a player-loop phase.');
        if(token?.owner?.canceled)throw cancellation(token);
        const a=make(false);
        a.queue=queues[kind];
        a.frame=S.time.frameCount+(kind==='update'?1:0);
        a.due=seconds==null?null:S.time.time+Math.max(0,seconds);
        a.queue.add(a);
        wire(a,token);
        return a;
    }
    function operation(op,token){
        if(!op)fail('An AsyncOperation is required','ArgumentNullException');
        if(token?.owner?.canceled)throw cancellation(token);
        const a=make(false);
        if(op.isDone){finish(a,null,null);return a}
        a.operation=op;
        a.handler={id:{},receiver:null,args:1,$nativeDelegate:()=>finish(a,null,null,true)};
        op.completed=S.combine(op.completed,a.handler);
        operations.add(a);
        wire(a,token);
        return a;
    }
    function phase(kind){
        // A callback can cancel a later entry, add a new wait or destroy
        // its owner. Only resume the registrations present at phase entry.
        const list=queues[kind];
        if(!list.size)return;
        for(const a of Array.from(list)){
            if(a.done||a.frame>S.time.frameCount||a.due!==null&&S.time.time<a.due)continue;
            try{finish(a,null,null)}
            catch(e){S.reportCallback(e,'Awaitable.'+kind)}
        }
    }
    function close(){
        for(const queue of [...Object.values(queues),operations,deferred])for(const a of queue)detach(a);
    }
    function call(type,name,target,args){
        const x=S.get(target),[a,b]=args;
        const generic=type.endsWith('`1');
        if(type.startsWith('Awaitable+AwaitableAsyncMethodBuilder')){
            if(name==='Create')return {$type:type,$struct:true,source:method(generic)};
            const source=x.source||(x.source=method(generic));
            if(name==='get_Task')return source;
            if(name==='SetException')return finish(source,null,a);
            if(name==='SetResult')return finish(source,a,null);
            if(name==='SetStateMachine'){x.owner=a;return}
        }
        if(type.startsWith('AwaitableCompletionSource')){
            if(name==='.ctor')return {$type:type,source:make(generic)};
            if(name==='get_Awaitable')return x.source;
            if(name==='Reset'){x.source=make(generic);return}
            const attempt=name.startsWith('Try');
            if(name.endsWith('SetResult'))return finish(x.source,a,null,attempt);
            if(name.endsWith('SetCanceled'))return finish(x.source,null,cancellation(null),attempt);
            if(name.endsWith('SetException')){
                if(a==null)fail('An exception is required','ArgumentNullException');
                return finish(x.source,null,a,attempt);
            }
        }
        if(type==='AsyncOperationAwaitableExtensions')return awaiter(operation(a,null));
        if(type==='MainThreadAwaitable'||type==='BackgroundThreadAwaitable'){
            if(name==='GetAwaiter')return x;
            const toMain=type==='MainThreadAwaitable';
            if(name==='get_IsCompleted')return +(loop.isMain===toMain);
            if(name==='GetResult')return;
            if(name==='OnCompleted'){
                if(!a)fail('Missing continuation','ArgumentNullException');
                loop.postTo(toMain,()=>S.broadcast(a,[]));return;
            }
        }
        if(type.endsWith('+Awaiter')){
            const source=usable(x.source);
            if(name==='get_IsCompleted')return +ready(source);
            if(name==='GetResult')return result(source);
            if(name==='OnCompleted'){
                if(!a)fail('Missing continuation','ArgumentNullException');
                if(source.pending)fail('Awaitable already has a continuation');
                if(source.done)dispatch(source,a);else source.pending=a;
                return;
            }
        }
        switch(name){
            case 'GetAwaiter':return awaiter(usable(x));
            case 'get_IsCompleted':return +ready(usable(x));
            case 'Cancel':finish(usable(x),null,cancellation(null),true);return;
            case 'FromAsyncOperation':return operation(a,b);
            case 'NextFrameAsync':return delayed('update',a);
            case 'FixedUpdateAsync':return delayed('fixed',a);
            case 'EndOfFrameAsync':return delayed('end',a);
            case 'WaitForSecondsAsync':return delayed('update',b,a);
            case 'MainThreadAsync':return {$type:'MainThreadAwaitable',$struct:true};
            case 'BackgroundThreadAsync':return {$type:'BackgroundThreadAwaitable',$struct:true};
        }
        throw Error('Unknown Unity awaitable operation '+type+'.'+name);
    }
    return {call,phase,close,make,finish,wait,release};
}
