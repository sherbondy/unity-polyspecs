// A standalone Lens executes supported jobs to completion, synchronously.
// Schedule copies a job struct and shared containers remain live. A completed
// dependency needs no worker or polling. Keep the same script work budget.
function polyJobs(M,S){
    const type='Unity.Jobs.JobHandle';
    let ticket=0;
    const done=(id=++ticket)=>({$type:type,$struct:true,job:id});
    function handle(name,self,args){
        const [a,b]=args;
        function complete(item){
            const h=S.get(item);
            if(!h||h.$type!==type)throw S.exception('Expected a JobHandle');
            h.job=0;
        }
        switch(name){
            case '.ctor':{const h=done(0);if(self?.$ref)S.write(self,h);return h}
            case 'GetHashCode':return S.get(self).job|0;
            case 'ToString':return String(S.get(self).job||0);
            case 'CheckFenceIsDependencyOrDidSyncFence':return +(a?.$type===type&&b?.$type===type&&a.job<=ticket&&b.job<=ticket);
            case 'Complete':return complete(self);
            case 'CompleteAll':
                if(args.length===1)S.buffers.toArray(a).forEach(complete);
                else args.forEach(complete);
                return;
            case 'get_IsCompleted':return 1;
            case 'CombineDependencies':{
                const handles=args.length===1?S.buffers.toArray(a):args;
                const live=handles.filter(v=>v?.job);
                return live.length>1?done():done(live[0]?.job||0);
            }
            case 'Equals':return +(a?.$type===type&&S.get(self).job===a.job);
            case 'op_Equality':return +(a.job===b.job);
            case 'op_Inequality':return +(a.job!==b.job);
            case 'ScheduleBatchedJobs':return;
        }
        throw Error('Unknown JobHandle operation '+name);
    }
    const early=[];
    function init(name,args){
        if(name==='AddEarlyInitFunction'){early.push(args[0]);return}
        if(name==='JobReflectionDataCreationFailed'){
            S.adapter.log?.('Job registration failed: '+(args[0]?.message||'unknown job'));return;
        }
        if(name!=='FlushEarlyInits')throw Error('Unknown job initializer '+name);
        while(early.length){
            const pending=early.splice(0);
            for(const fn of pending){
                S.step();
                try{
                    if(!fn)throw S.exception('Null job initializer');
                    S.broadcast(fn,[]);
                }catch(error){
                    if(!S.catchable(error))throw error;
                    S.adapter.log?.('Job initializer: '+error.message);
                }
            }
        }
    }
    function length(n){
        if(!Number.isInteger(n)||n<0||n>1000000)throw S.exception('Invalid job array length');
        return n;
    }
    function filter(id,job,list,append,n){
        const buffers=S.buffers;
        let write=0;
        for(let i=0;i<n;i++){
            const index=append?i:buffers.get(list,i);
            if(execute(id,[job,index])){
                if(append)buffers.call(list.$type,'Add',list,[index]);
                else buffers.put(list,write++,index);
            }
        }
        if(!append)buffers.call(list.$type,'set_Length',list,[write]);
    }
    // Enter only after schedule arguments have passed validation. A job
    // owns the original allocations even if Execute overwrites the fields.
    function enter(job){
        const attributes=S.doc.types?.$jobFields;
        if(!attributes)return;
        let releases;
        function visit(value){
            const rules=attributes[value.$type];
            if(rules)for(const key of Object.keys(rules)){
                const op=rules[key];
                if(op==='index'){
                    // There is one logical thread. A job may use this
                    // slot to address per-worker scratch memory.
                    value[key]=0;
                    continue;
                }
                const storage=value[key];
                if(op!=='release'||!storage?.owns||storage.$type!=='Unity.Collections.NativeArray`1')
                    throw S.exception('Invalid job field '+key,'System.InvalidOperationException');
                const block=S.buffers.check(storage);
                if(releases?.some(x=>x.block===block))
                    throw S.exception('A job cannot release an array twice','System.InvalidOperationException');
                (releases??=[]).push({...storage});
            }
            for(const key of Object.keys(value)){
                const field=value[key];
                if(field?.$struct&&!field.$fixed&&!field.$buffer&&!field.$ptr)visit(field);
            }
        }
        visit(job);
        return releases;
    }
    function finish(releases){
        if(!releases)return;
        for(const x of releases)if(x.block?.live)S.buffers.dispose(x);
    }
    function run(kind,name,id,args){
        const scheduled=name.startsWith('Schedule');
        const job=M.copy(S.get(args[0]));
        const single=kind==='IJob',filtering=kind==='IJobFilter',batch=kind==='IJobParallelForBatch';
        const append=filtering&&name.includes('Append');
        let n=1;
        if(filtering){
            const list=S.get(args[1]);
            S.buffers.check(list,true);
            n=length(append?args[2]:S.buffers.count(list));
        }else if(!single){
            const deferred=kind==='IJobParallelForDefer';
            n=length(!deferred?args[1]:args[1]?.$ptr?S.pointers.load(args[1],'Int32'):S.buffers.count(S.get(args[1])));
            const grouped=scheduled&&(deferred||batch||kind==='IJobParallelFor'||name.includes('Parallel'));
            if(grouped&&(!Number.isInteger(args[2])||args[2]<=0))
                throw S.exception('Expected a positive job batch size');
        }
        const releases=enter(job);
        try{
            if(single)execute(id,[job]);
            else if(filtering)filter(id,job,S.get(args[1]),append,n);
            else if(batch){
                const size=scheduled&&/Parallel|Batch/.test(name)?args[2]:n;
                for(let i=0;i<n;i+=size)execute(id,[job,i,Math.min(size,n-i)]);
            }else for(let i=0;i<n;i++)execute(id,[job,i]);
        }finally{finish(releases)}
        if(scheduled)return done();
    }
    function execute(id,args){return scope(()=>S.run(id,args))}
    function scope(callback){
        const previous=S.executingJob;
        S.executingJob=true;
        try{return callback()}
        finally{S.executingJob=previous}
    }
    return {handle,run,done,execute,init,scope,enter,finish};
}
