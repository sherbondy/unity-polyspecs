// Custom Unity job producers run through the same managed delegate path
// as other C# callbacks. Registration tokens are local to this runtime.
// A token is never an address and cannot be passed to a native worker.
function polyJobProducers(M,S){
    const ns='Unity.Jobs.LowLevel.Unsafe.',registry=new Map();
    const known=new Map();
    const invalid=(message,kind='InvalidOperationException')=>{throw S.exception(message,'System.'+kind)};
    function integer(n,lo,hi){
        if(!Number.isSafeInteger(n)||n<lo||n>hi)invalid('Invalid job range','ArgumentOutOfRangeException');
        return n;
    }
    function register(args,first){
        const fn=args[first];
        if(!fn||typeof fn!=='object'||fn.missing||fn.id==null&&!fn.$nativeDelegate)
            invalid('A job producer needs a retained managed delegate');
        if(fn.args!==undefined&&fn.args!==5)invalid('Expected the Unity producer delegate signature','NotSupportedException');
        if(args.slice(first+1).some(Boolean))invalid('Multiple job entrances require a platform scheduler','NotSupportedException');
        const wrapper=args[0],user=first>1&&typeof args[1]!=='number'?args[1]:wrapper;
        const key=!fn.receiver&&fn.id!=null?JSON.stringify([wrapper,user,fn.id]):null;
        if(key&&known.has(key))return known.get(key);
        if(registry.size>=65536)invalid('Job registration limit exceeded','OutOfMemoryException');
        const id=registry.size+1;
        registry.set(id,{fn,wrapper,user});
        if(key)known.set(key,id);
        return id;
    }
    function registration(id){
        const job=registry.get(id);
        if(!job)invalid('Job producer is not registered');
        return job;
    }
    function range(name,args){
        const ranges=S.get(args[0]),index=args[1],items=ranges.TotalIterationCount;
        if(!ranges.active||index!==0)invalid('Range is not active on this worker');
        let first=0,last=items;
        if(name==='GetWorkStealingRange'){
            first=ranges.next;
            last=Math.min(items,first+ranges.batch);
            ranges.next=last;
        }
        S.write(args[2],first);S.write(args[3],last);
        if(name==='GetWorkStealingRange')return +(first<last);
    }
    function schedule(params,length,batch){
        const entry=registration(params.ReflectionData);
        integer(length,0,1000000);integer(batch,1,2147483647);
        const address=params.JobDataPtr;
        const target=address?.region?.reference;
        if(!target||address.offset!==0)invalid('Pass the address of the job data value to the scheduler');
        if(address.region.type&&address.region.type!==entry.wrapper)invalid('Job data does not match its registration');
        const data=M.copy(S.get(target));
        if(data==null)invalid('Missing job data');
        const cursor={$type:ns+'JobRanges',$struct:true,TotalIterationCount:length,batch,next:0,active:true};
        const frame={data,cursor},releases=S.jobs.enter(data);
        const job=S.ref(frame,'data'),ranges=S.ref(frame,'cursor');
        try{
            if(length)S.jobs.scope(()=>S.broadcast(entry.fn,[job,0,0,ranges,0]));
        }finally{cursor.active=false;S.jobs.finish(releases)}
        return S.jobs.done(params.ScheduleMode===0?0:undefined);
    }
    function call(name,self,args,first){
        const [a,b,c,d]=args;
        switch(name){
            case 'CreateJobReflectionData':return register(args,first);
            case 'CheckReflectionDataCorrect':
                if(registration(a).user!==first)invalid('Incorrect reflection data for the job');
                return;
            case '.ctor':{
                registration(b);
                const value={$type:ns+'JobsUtility+JobScheduleParameters',$struct:true,
                    JobDataPtr:a,ReflectionData:b,Dependency:M.copy(c),ScheduleMode:d};
                if(self?.$ref)S.write(self,value);
                return value;
            }
            case 'GetJobRange':case 'GetWorkStealingRange':return range(name,args);
            case 'Schedule':return schedule(S.get(a),1,1);
            case 'ScheduleParallelFor':return schedule(S.get(a),b,c);
            case 'ScheduleParallelForDeferArraySize':{
                if(!c)invalid('Missing deferred list data');
                const n=c.region?.deferredList?S.buffers.count(c.region.deferredList):S.pointers.load(S.pointers.add(c,8),'Int32');
                return schedule(S.get(a),n,b);
            }
            case 'get_IsExecutingJob':return +!!S.executingJob;
            // One executing thread, no background worker pool.
            case 'get_JobWorkerMaximumCount':case 'get_JobWorkerCount':case 'get_ThreadIndex':
            case 'get_JobDebuggerEnabled':case 'get_JobCompilerEnabled':return 0;
            case 'get_ThreadIndexCount':return 1;
            case 'set_JobWorkerCount':integer(a,0,0);return;
            case 'ResetJobWorkerCount':return;
        }
        invalid('Unsupported scheduler operation '+name,'NotSupportedException');
    }
    return {call};
}
