// Local catalog entries are compiled to ordinary scene assets. Leases keep
// resolved assets shared while loaded. The underlying Lens bundle is immutable.
function polyAddressables(S){
    const basic='ResourceManagement.AsyncOperations.AsyncOperationHandle',typed=basic+'`1';
    const keys=new Map(),cache=new Map(),pending=new Set(),delayed=new Set();
    const tracked=new Map(),pins=new Map(),active=new Set(),resolved=new Map();
    for(const row of S.doc.addresses)for(const key of row.keys)keys.set(key,row);
    const handles=type=>type===typed||type===basic;
    const handle=(op,type=typed)=>({$struct:true,$type:type,$addressOp:op});
    const empty=type=>handle(null,type);
    const reference=value=>({$type:value.kind,$address:value.$address,operation:null});
    const waiting=h=>!!h?.$addressOp?.valid&&!h.$addressOp.done;
    const invalid=()=>{throw S.exception('Attempting to use an invalid operation handle')};
    let initializing=true;
    function operation(kind,type,row){
        const op={kind,type,row,valid:true,refs:1,done:false,failed:null,result:null,child:null,
            handlers:[],destroyed:null};
        pending.add(op);active.add(op);
        return op;
    }
    function track(op){
        const found=tracked.get(op.result);
        if(found)found.add(op);
        else tracked.set(op.result,new Set([op]));
    }
    function forget(op){
        const found=tracked.get(op.result);
        if(found){
            found.delete(op);
            if(!found.size)tracked.delete(op.result);
        }
    }
    function retire(op){
        if(!op.valid||op.retiring||op.refs>0||!op.done||op.busy||delayed.has(op))return;
        op.retiring=true;
        // A destroyed callback may acquire the same key again. That load
        // must create a new generation instead of returning the dying handle.
        active.delete(op);
        forget(op);
        if(op.kind==='load'&&cache.get(op.key)===op)cache.delete(op.key);
        try{
            if(op.destroyed)S.broadcast(op.destroyed,[handle(op,basic)]);
        }finally{
            op.valid=false;
            if(op.kind==='instance'&&op.result&&!op.result.$node.dead)
                S.destroyObject(op.result,false);
            if(op.leased){
                for(const id of op.row.dependencies){
                    const n=pins.get(id)-1;
                    if(n)pins.set(id,n);else pins.delete(id);
                }
                const lease=resolved.get(op.row);
                if(!--lease.refs)resolved.delete(op.row);
            }
            if(op.child)drop(op.child);
            op.child=op.result=op.args=op.handlers=op.destroyed=op.failed=null;
        }
    }
    function drop(op){
        if(!op?.valid||op.refs<=0)return false;
        op.refs--;
        retire(op);
        return true;
    }
    function release(value,instance){
        let op=value?.$addressOp;
        if(!op){
            const list=tracked.get(value);
            if(list)for(const item of list)if(item.refs){op=item;break}
        }
        if(!op||instance&&op.kind!=='instance')return 0;
        return +drop(op);
    }
    function notify(op){
        const handlers=op.handlers;
        if(!handlers.length){retire(op);return}
        op.handlers=[];
        op.busy=true;
        try{
            for(const {fn,type} of handlers)S.broadcast(fn,[handle(op,type)]);
        }finally{op.busy=false;retire(op)}
    }
    function complete(op){
        if(!op?.valid||op.done||op.busy)return;
        op.busy=true;pending.delete(op);
        if(!op.row)op.failed=S.exception('No local entry for this Addressables key and type');
        else if(op.kind==='load'){
            let lease=resolved.get(op.row);
            if(!lease){
                lease={result:S.decode(op.row.asset),refs:0};
                if(lease.result)resolved.set(op.row,lease);
            }
            if(!lease.result)op.failed=S.exception('Addressable asset is unavailable');
            else{
                op.leased=true;op.result=lease.result;lease.refs++;
                for(const id of op.row.dependencies)pins.set(id,(pins.get(id)||0)+1);
            }
        }else{
            complete(op.child);
            op.failed=op.child.failed;
            if(!op.failed){
                const template=op.child.result;
                op.result=op.kind==='instance'?S.duplicate(template.$node,op.args,null,template):template;
            }
        }
        op.done=true;op.busy=false;
        if(op.result&&op.track)track(op);
        notify(op);
    }
    function tick(){
        if(!pending.size&&!delayed.size)return;
        initializing=false;
        const queued=Array.from(delayed),work=Array.from(pending);
        for(const op of queued){delayed.delete(op);notify(op)}
        // A completion callback can schedule more work, including another
        // callback on this handle. Process additions on the next frame.
        for(const op of work)complete(op);
    }
    function acquire(row,type){
        if(!row?.types.includes(type))return operation('load',type,null);
        const key=row.keys[0]+'\u0000'+type;
        let op=cache.get(key);
        if(op){op.refs++;return op}
        op=operation('load',type,row);
        op.key=key;cache.set(key,op);
        return op;
    }
    function load(key,type){
        const row=keys.get(key?.$address??key);
        let op=acquire(row,type);
        if(initializing&&op.row){
            const outer=operation('startup',type,row);
            outer.child=op;
            op=outer;
        }
        op.track=true;
        if(op.done&&op.result)track(op);
        return handle(op);
    }
    function spawn(key,args,trackHandle){
        const entry=keys.get(key?.$address??key);
        const row=entry?.types.includes('GameObject')?entry:null;
        const child=row&&acquire(row,'GameObject');
        const op=operation('instance','GameObject',row);
        op.args=args;op.track=!!trackHandle;
        op.child=child;
        return handle(op);
    }
    function handleCall(type,name,target,x,a,generic){
        const op=x?.$addressOp;
        if(name==='op_Implicit')return handle(a?.$addressOp,basic);
        if(name==='IsValid')return +!!op?.valid;
        if(name==='get_IsDone')return +(!op?.valid||op.done);
        if(name==='Equals')return +((op??null)===(a?.$addressOp??null));
        if(name==='WaitForCompletion'){
            if(!op?.valid)return null;
            if(op.busy&&!op.done)throw S.exception('Reentrant asset load');
            initializing=false;complete(op);
            return op.valid?op.result:null;
        }
        if(!op?.valid)invalid();
        if(name==='Convert'){
            if(op.type!==generic)throw S.exception('Mismatched Addressables handle type');
            return handle(op);
        }
        if(name==='Release'){
            drop(op);
            if(target?.$ref)S.write(target,empty(type));
            else x.$addressOp=null;
            return;
        }
        if(name==='get_Status')return op.failed?2:op.done?1:0;
        if(name==='get_Result')return op.result;
        if(name==='get_PercentComplete')return +op.done;
        if(name==='get_OperationException')return op.failed;
        if(name.startsWith('add_')||name.startsWith('remove_')){
            const remove=name.startsWith('remove_');
            if(name.endsWith('_Destroyed')){
                op.destroyed=S.combine(op.destroyed,a,remove);
                return;
            }
            const kind=type===basic||name.endsWith('Typeless')?basic:typed;
            if(!remove)op.handlers.push({fn:a,type:kind});
            // In the 2.7.6 player the typeless event uses a distinct delegate
            // wrapper for each subscription. Only the typed removal matches it.
            else if(kind!==basic||S.doc.addressablesVersion!=='2.7.6'){
                for(let i=op.handlers.length-1;i>=0;i--){
                    const item=op.handlers[i];
                    if(item.type!==kind)continue;
                    const rest=S.combine(item.fn,a,true);
                    if(!rest){op.handlers.splice(i,1);break}
                    if(rest!==item.fn&&(!rest.chain||rest.chain.length<(item.fn.chain?.length||1))){
                        item.fn=rest;break;
                    }
                }
            }
            if(op.done&&op.handlers.length)delayed.add(op);
            return;
        }
        throw Error('Unknown Addressables handle call '+name);
    }
    function call(type,name,target,args,generic){
        const x=S.get(target),a=args[0];
        if(handles(type))return handleCall(type,name,target,x,a,generic);
        if(type==='AddressableAssets.Addressables'){
            if(name==='LoadAssetAsync')return load(a,generic);
            if(name==='InstantiateAsync')return spawn(a,args.slice(1,-1),args[args.length-1]);
            if(name==='ReleaseInstance')return release(a,true);
            if(name==='Release')return release(a,false);
        }
        if(!x)throw S.exception('Missing Addressables reference');
        const op=x.operation;
        switch(name){
            case 'get_AssetGUID':case 'get_RuntimeKey':return x.$address;
            case 'get_OperationHandle':return handle(op,basic);
            case 'get_Asset':return op?.valid?op.result:null;
            case 'get_IsDone':return +(!op?.valid||op.done);
            case 'IsValid':return +!!op?.valid;
            case 'RuntimeKeyIsValid':return +/^[0-9a-f]{32}$/i.test(x.$address);
            case 'ReleaseAsset':drop(op);x.operation=null;return;
            case 'ReleaseInstance':release(a,true);return;
            case 'InstantiateAsync':return spawn(x,args,true);
            case 'LoadAssetAsync':{
                if(op?.valid)return empty(typed);
                const h=load(x,generic);
                x.operation=h.$addressOp;
                return h;
            }
        }
        throw Error('Unknown Addressables call '+name);
    }
    return {tick,call,reference,handles,waiting,empty,
        count:()=>active.size+resolved.size+tracked.size+pins.size+cache.size+pending.size+delayed.size};
}
