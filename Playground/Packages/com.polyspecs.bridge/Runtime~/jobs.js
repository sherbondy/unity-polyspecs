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
    function run(kind,name,id,args){
        const scheduled=name.startsWith('Schedule');
        // Even RunByRef leaves ordinary input fields untouched in Unity
        // 6000.2. NativeContainer data is the shared result channel.
        const job=M.copy(S.get(args[0]));
        if(kind==='IJob')S.run(id,[job]);
        else{
            const n=args[1];
            if(!Number.isInteger(n)||n<0||n>1000000)throw S.exception('Invalid job array length');
            if(scheduled&&(kind==='IJobParallelFor'||name.includes('Parallel'))&&!(args[2]>0))
                throw S.exception('Expected a positive job batch size');
            for(let i=0;i<n;i++)S.run(id,[job,i]);
        }
        if(scheduled)return done();
    }
    return {handle,run,done};
}
