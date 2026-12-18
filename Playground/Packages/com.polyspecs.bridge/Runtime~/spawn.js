// Object.Instantiate and InstantiateAsync share the ordinary hierarchy
// cloner. This queue owns submission snapshots, not live scene objects.
// Lens script execution is cooperative. Integration is interruptible only
// between roots, never halfway through a hierarchy's Awake callbacks.
function polySpawn(M,S){
    const operation='AsyncInstantiateOperation`1';
    const jobs=new Set();
    let milliseconds=2;
    const fail=(message,type='ArgumentException')=>{throw S.exception(message,'System.'+type)};
    function values(span){
        const result=[];
        for(let i=0;i<span.length;i++){
            S.step();
            result.push(M.copy(span.values[span.first+i]));
        }
        return result;
    }
    function create(args,signature,async,element){
        const source=args[0];
        if(source==null||source.$dead||source.$node?.dead)
            fail('The object to instantiate is missing');
        if(!source.$node)fail('Instantiate requires a GameObject or Component');
        let params={worldSpace:async},positions=[],rotations=[],count=1,token;
        let firstSpan=true;
        const names=signature?signature.split('|'):[];
        for(let i=0;i<names.length;i++){
            const value=args[i+1];
            switch(names[i]){
                case 'Int32':count=value;break;
                case 'Transform':params.parent=value;break;
                case 'Scene':params.scene=value;break;
                case 'Vector3':positions=[M.copy(value)];break;
                case 'Quaternion':rotations=[M.copy(value)];break;
                case 'ReadOnlySpan`1':
                    if(firstSpan)positions=values(value);
                    else rotations=values(value);
                    firstSpan=false;break;
                case 'InstantiateParameters':params=value;break;
                case 'CancellationToken':token=value;break;
                default:throw Error('Unexpected instantiate parameter '+names[i]);
            }
        }
        if(count<1||!Number.isInteger(count))fail('Instance count must be positive');
        const placement={parent:params.parent,worldSpace:!!params.worldSpace,scene:params.scene};
        if(placement.scene?.handle&&!placement.scene.loaded)fail('Cannot instantiate in an unloaded scene');
        if(!async)return S.duplicate(source.$node,{...placement,p:positions[0],r:rotations[0]},null,source);
        const op={$type:operation,$instantiation:true,source,placement,rotations,positions,
            isDone:0,progress:0,allowSceneActivation:1,result:null,cursor:0,waiting:false,
            // The Unity 6 instantiate queue reports zero even after a
            // priority assignment. Its time slice is configured globally.
            get priority(){return 0},set priority(value){}};
        op.pending=S.array(count,null);
        if(element){
            S.boxes?.tag(op,operation+'<'+element+'>');
            S.boxes?.tag(op.pending,element+'[]');
        }
        if(token?.owner)op.registration=S.scheduling.register(token.owner,()=>cancel(op));
        if(!op.canceled)op.packet=S.captureClone(source.$node);
        jobs.add(op);
        return op;
    }
    function finish(op){
        jobs.delete(op);
        if(op.registration)S.scheduling.unreg(op.registration);
        op.isDone=1;op.progress=1;op.waiting=false;
        op.result=op.canceled?null:op.pending;
        op.source=op.packet=op.placement=op.positions=op.rotations=op.pending=op.registration=null;
        const cb=op.completed;
        op.completed=null;
        S.broadcast(cb,[op]);
    }
    function cancel(op){
        if(op.isDone||op.integrating||op.cursor)return;
        op.canceled=true;
        op.packet=null;
    }
    function integrate(op,end,force){
        if(op.isDone||op.integrating)return;
        if(op.canceled){finish(op);return}
        if(!op.waiting){
            op.waiting=true;op.progress=Math.fround(.9);
            if(!force&&!op.allowSceneActivation)return;
        }
        if(!force&&!op.allowSceneActivation)return;
        const {source,packet,placement,positions,rotations,pending}=op;
        if(placement.parent?.$node.dead)placement.parent=null;
        if(placement.scene?.handle&&!placement.scene.loaded&&!op.cursor){
            cancel(op);finish(op);return;
        }
        S.requireCapacity((pending.length-op.cursor)*packet.count);
        op.integrating=true;
        try{
            while(op.cursor<pending.length){
                S.step();
                const i=op.cursor;
                placement.p=positions.length?positions[i%positions.length]:null;
                placement.r=rotations.length?rotations[i%rotations.length]:null;
                pending[i]=S.duplicate(null,placement,null,source,packet);
                op.cursor++;
                if(!force&&Date.now()>=end)break;
            }
        }finally{op.integrating=false}
        if(op.cursor===pending.length)finish(op);
        else op.progress=Math.fround(.9+.1*op.cursor/pending.length);
    }
    function tick(){
        if(!jobs.size)return;
        const end=Date.now()+milliseconds;
        for(const job of Array.from(jobs)){
            integrate(job,end,false);
            if(Date.now()>=end)break;
        }
    }
    function call(type,name,x,args,element,signature){
        if(type==='Object')return create(args,signature,name==='InstantiateAsync',element);
        if(type===operation+'+Awaiter'){
            const result=S.awaits.call('Awaitable+Awaiter',name,x.inner,args);
            return name==='GetResult'?x.operation.result:result;
        }
        switch(name){
            case 'SetIntegrationTimeMS':
                if(!(args[0]>0))fail('Integration time must be positive','ArgumentOutOfRangeException');
                milliseconds=args[0];return;
            case 'GetIntegrationTimeMS':return milliseconds;
            case 'GetAwaiter':return {$type:operation+'+Awaiter',$struct:true,operation:x,
                inner:S.awaits.call('AsyncOperationAwaitableExtensions','GetAwaiter',null,[x])};
            case 'get_Result':return x.result;
            case 'Cancel':cancel(x);return;
            case 'IsWaitingForSceneActivation':return +(x.waiting&&!x.canceled&&!x.cursor&&!x.integrating);
            case 'WaitForCompletion':integrate(x,Infinity,true);return;
        }
        throw Error('Unknown instantiate operation '+name);
    }
    return {call,tick};
}
