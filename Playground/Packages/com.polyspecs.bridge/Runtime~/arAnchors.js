// Finish native promises at the next Unity update. A closed Lens, destroyed
// manager, consumed awaitable or canceled token cannot publish a late pose.
function polyARAnchors(M,S,C){
    const {values:V,lists,host,manager,live,enabled,objects,spawn,identifier,scenePose,register,update,remove,setPose}=C;
    const {status,result,ar,sub,guid}=V,driver=host.anchors,index=polyAnchorIndex(S,V,driver);
    // Resolve creates a native identity before it has a measured pose.
    // Continue running the game scripts, but don't draw an unlocated
    // restore at its prefab coordinates in front of the user.
    const unlocated=new Set();
    function located(n){
        if(!unlocated.size)return true;
        let remaining=S.nodes.length+1;
        for(let current=n;current;current=S.map[current.parent])
            if(--remaining<0||unlocated.has(current))return false;
        return true;
    }
    const jobs=new Set(),storage='System.Collections.Generic.List`1';
    let dead=false,generation=0;
    const fail=(name,reason)=>{throw S.exception(reason,'System.'+name+'Exception')};
    const validPose=p=>p?.position&&p.rotation&&[...M.ar(p.position),...M.ar(p.rotation)].every(Number.isFinite)
        &&Math.hypot(p.rotation.x,p.rotation.y,p.rotation.z,p.rotation.w)>1e-6;
    const invalid=code=>({code});
    const cancelled=j=>!!(j.token?.owner?.canceled||j.wait?.done);
    const stale=j=>dead||j.epoch!==generation||!enabled(j.owner)||cancelled(j)||j.existing&&!live(j.existing);
    function release(row){
        if(row.handle){driver.release(row.handle);row.handle=null}
    }
    function detach(c){
        unlocated.delete(c.$node);
        if(c.handle){driver.release(c.handle);c.handle=null}
        c.pending=false;
    }
    async function execute(job,input){
        if(stale(job))return invalid(-4);
        if(!driver)return invalid(-6);
        if(job.action==='add'&&!C.tracking())return invalid(-8);
        try{
            switch(job.action){
                case 'add':
                    if(!validPose(input))return invalid(-5);
                    return {code:0,handle:await driver.create(input),pose:input};
                case 'save':
                    if(input?.manager!==job.owner||!input.handle)return invalid(-5);
                    return {code:0,saved:await index.save(input.handle)};
                case 'load':
                    return {code:0,handle:await index.load(input)};
                case 'erase':
                    return {code:0,erased:await index.erase(input)};
                case 'list':
                    return {code:0,ids:await index.list()};
            }
        }catch(e){
            return invalid(Number.isInteger(e?.code)&&e.code<0&&e.code>=-9?e.code:-2);
        }
        return invalid(-6);
    }
    function start(owner,action,input,token,output,callback,existing,raw=false,allocator=0){
        const batch=output!=null;
        const wait=existing?null:S.awaits.make(raw||!batch);
        const j={owner,action,token,wait,output,callback,existing,raw,allocator:raw?allocator:input,epoch:generation,rows:[],ready:false};
        if(batch&&raw&&(!input?.block?.live||![2,3,4].includes(allocator))){
            const err=S.exception('Use an initialized array and a supported allocator','System.ArgumentException');
            S.awaits.finish(wait,null,err,true);
            return wait;
        }
        const inputs=batch?(raw?S.buffers.toArray(input):S.collections.items(input).slice()):[input];
        if(batch&&action==='save'){
            S.collections.call(storage,'Clear',output,[]);
            if(inputs.some(a=>!a)||new Set(raw?inputs.map(V.format):inputs).size!==inputs.length){
                const error=S.exception('Anchors must be non-null and unique','System.ArgumentException');
                S.awaits.finish(wait,null,error,true);
                return wait;
            }
        }
        if(!inputs.length){
            S.awaits.finish(wait,raw?S.zero('Unity.Collections.NativeArray`1'):null,null,true);
            return wait;
        }
        jobs.add(j);
        for(let i=0;i<inputs.length;i++){
            const item=inputs[i];
            const request=raw&&action==='save'?owner.rows.get(V.format(item)):item;
            execute(j,request).then(row=>{
                if(!jobs.has(j)){
                    if(row.erased&&!dead)clearRemoved(row.erased);
                    release(row);
                    return;
                }
                row.input=item;row.ordinal=i;j.rows.push(row);
                if(j.rows.length===inputs.length)j.ready=true;
            });
        }
        return wait;
    }
    function sample(c,initial=false){
        let next;
        try{next=driver.read(c.handle)}catch{next={state:'error'}}
        const before=c.trackingState;
        c.trackingState=next.state==='tracking'&&validPose(next.pose)?2:next.state==='lost'?1:0;
        if(!initial&&before!==c.trackingState)update(c);
        if(c.trackingState===2){
            unlocated.delete(c.$node);
            const p=next.pose,prior=c.lastPose;
            if(!prior||M.len(M.sub(p.position,prior.position))>.000001||
                Math.abs(p.rotation.x-prior.rotation.x)+Math.abs(p.rotation.y-prior.rotation.y)+
                Math.abs(p.rotation.z-prior.rotation.z)+Math.abs(p.rotation.w-prior.rotation.w)>.000001){
                setPose(c,p);c.lastPose=M.copy(p);
                if(!initial)update(c);
            }
        }
    }
    function placed(j,row){
        const previous=Array.from(j.owner.rows.values()).find(c=>c.handle?.id===row.handle.id);
        if(previous){release(row);return previous}
        function adopt(c){
            c.handle=row.handle;row.handle=null;
            c.pending=false;c.sessionId=identifier();c.removed=false;
            if(j.action==='load')unlocated.add(c.$node);
            sample(c,true);
        }
        if(j.existing){
            register(j.owner,j.existing);adopt(j.existing);return j.existing;
        }
        return spawn(j.owner,row.pose,adopt);
    }
    function clearRemoved(native){
        for(const c of objects)if(c.handle?.id===native)remove(c);
    }
    function single(j,row){
        switch(j.action){
            case 'add':case 'load':{
                const c=row.code===0?placed(j,row):null;
                return result(row.code,j.raw?(c?C.records.capture(c):C.records.initial(sub+'XRAnchor',true)):c);
            }
            case 'save':return result(row.code,row.saved||guid());
            case 'erase':return status(row.code);
            case 'list':return result(row.code,row.code===0?V.array(row.ids,j.allocator,guid(),16):S.zero('Unity.Collections.NativeArray`1'));
        }
    }
    function batch(j,row){
        const item={resultStatus:status(row.code),savedAnchorGuid:j.action==='save'?row.saved||guid():row.input};
        if(j.raw&&j.action==='load'){
            item.xrAnchor=row.code===0?C.records.capture(placed(j,row)):C.records.initial(sub+'XRAnchor',true);
            return V.value(sub+'XRLoadAnchorResult',item);
        }
        if(j.raw&&j.action==='save'){
            item.trackableId=M.copy(row.input);
            return V.value(sub+'XRSaveAnchorResult',item);
        }
        if(j.action!=='erase')item.anchor=j.action==='save'?row.input:row.code===0?placed(j,row):null;
        return V.value(j.action==='erase'?sub+'XREraseAnchorResult':ar+'ARSaveOrLoadAnchorResult',item);
    }
    // Publish a successful subset on the Unity thread as soon as it is
    // available. Failed IDs follow all successes in the completed list.
    function progress(j){
        const start=j.output.length;
        for(const row of j.rows){
            if(row.delivered||row.code&&!j.raw)continue;
            S.collections.addList(j.output,batch(j,row));
            row.delivered=true;
            if(j.callback&&j.raw)S.broadcast(j.callback,[nativeBatch(j,[j.output[j.output.length-1]],2)]);
        }
        if(!j.raw&&j.callback&&j.output.length>start)
            S.broadcast(j.callback,[lists.view(j.output,start,j.output.length-start)]);
    }
    function complete(j){
        jobs.delete(j);
        const {wait,output,existing}=j;
        try{
            if(existing)existing.pending=false;
            if(!dead)for(const row of j.rows)if(row.erased)clearRemoved(row.erased);
            if(dead||wait?.done)return;
            if(j.error){S.awaits.finish(wait,null,j.error,true);return}
            if(cancelled(j)){
                const err=S.exception('The operation was canceled.','System.OperationCanceledException');
                err.token=j.token;S.awaits.finish(wait,null,err,true);return;
            }
            if(stale(j)){
                if(existing)return;
                if(output)throw S.exception('Anchor manager stopped','System.InvalidOperationException');
                S.awaits.finish(wait,single(j,invalid(-4)),null,true);return;
            }
            if(output){
                // A rejected input can finish synchronously while storage
                // writes run in series. Only loads stream completion order.
                if(j.action!=='load')j.rows.sort((a,b)=>a.ordinal-b.ordinal);
                if(j.action==='erase')S.collections.call(storage,'Clear',output,[]);
                for(const row of j.rows)if(!row.delivered)S.collections.addList(output,batch(j,row));
                S.awaits.finish(wait,j.raw?nativeBatch(j,output,j.allocator):null,null,true);
            }else{
                const r=single(j,j.rows[0]);
                if(existing){if(r.status.statusCode<0&&r.status.statusCode!==-8)existing.failed=true}
                else S.awaits.finish(wait,r,null,true);
            }
        }catch(e){
            if(wait&&!wait.done)S.awaits.finish(wait,null,e,true);
            else throw e;
        }finally{for(const row of j.rows)release(row)}
    }
    function tick(on){
        const m=on&&manager('Anchor');
        for(const item of objects){
            if(item.kind!=='Anchor')continue;
            if(item.manager){
                if(enabled(item.manager)&&!live(item)){
                    remove(item);
                    continue;
                }
                if(!enabled(item.manager)){
                    if(item.trackingState!==0){item.trackingState=0;update(item)}
                    continue;
                }
                if(item.handle)sample(item);
            }else if(m&&C.tracking()&&live(item)&&!item.removed&&!item.pending&&!item.failed){
                item.pending=true;
                start(m,'add',scenePose(item.$node),null,null,null,item);
            }
        }
        for(const j of Array.from(jobs)){
            if(j.action==='load'&&j.output&&!stale(j)){
                try{progress(j)}catch(error){j.error=error}
            }
            if(j.ready||j.error||stale(j))complete(j);
        }
    }
    function reset(){
        generation++;
        for(const c of objects)if(c.kind==='Anchor'&&!c.manager)c.failed=false;
    }
    function close(){
        if(dead)return;
        dead=true;generation++;
        for(const j of jobs)for(const row of j.rows)release(row);
        jobs.clear();unlocated.clear();index.close();
        driver?.close();
    }
    function nativeBatch(j,rows,allocator){
        const type=sub+({load:'XRLoadAnchorResult',save:'XRSaveAnchorResult',erase:'XREraseAnchorResult'}[j.action]);
        return V.array(rows,allocator,V.zero(type),C.records.strides[type]);
    }
    function provider(m,name,args){
        const [a,b,c,d]=args;
        switch(name){
            case 'TryAddAnchor':case 'TryAttachAnchor':
                // Only asynchronous world anchors are supported. Never
                // return an invented ID for a synchronous attachment.
                S.write(name==='TryAddAnchor'?b:c,V.zero(sub+'XRAnchor'));
                return 0;
            case 'TryAddAnchorAsync':{
                const space=C.parent(m.$node);
                const pose={position:S.unityProject(space,a.position),
                    rotation:M.product(S.unityWorld(space).q,a.rotation)};
                return start(m,'add',pose,null,null,null,null,true);
            }
            case 'TryRemoveAnchor':{
                const anchor=m.rows.get(V.format(a));
                if(!enabled(m)||!anchor)return 0;
                remove(anchor);
                return 1;
            }
            case 'TrySaveAnchorAsync':return start(m,'save',M.copy(a),b,null,null,null,true);
            case 'TryLoadAnchorAsync':return start(m,'load',M.copy(a),b,null,null,null,true);
            case 'TryGetSavedAnchorIdsAsync':case 'TryEraseAnchorAsync':return call(sub+'XRAnchorSubsystem',name,m,args);
            case 'TrySaveAnchorsAsync':case 'TryLoadAnchorsAsync':case 'TryEraseAnchorsAsync':{
                const which=name==='TrySaveAnchorsAsync'?'save':name==='TryLoadAnchorsAsync'?'load':'erase';
                return start(m,which,a,which==='load'?d:c,[],which==='load'?c:null,null,true,b);
            }
        }
        throw Error('XRAnchorSubsystem.'+name);
    }
    function call(type,name,target,args){
        const m=S.get(target),[a,b,c,d]=args;
        switch(name){
            case 'AttachAnchor':
                if(!enabled(m))fail('InvalidOperation','Anchor manager disabled');
                if(!a)fail('ArgumentNull','Plane required');
                // The provider offers asynchronous world anchors only.
                return null;
            case 'TryRemoveAnchor':
                if(!enabled(m))fail('InvalidOperation','Anchor manager disabled');
                if(!a)fail('ArgumentNull','Anchor required');
                if(a.manager!==m)return 0;
                remove(a);return 1;
            case 'TryAddAnchorAsync':return start(m,'add',M.copy(a));
            case 'TrySaveAnchorAsync':
                if(!a)fail('ArgumentNull','Anchor required');
                return start(m,'save',a,b);
            case 'TryLoadAnchorAsync':return start(m,'load',M.copy(a),b);
            case 'TryEraseAnchorAsync':return start(m,'erase',M.copy(a),b);
            case 'TryGetSavedAnchorIdsAsync':return start(m,'list',a,b);
            case 'TrySaveAnchorsAsync':case 'TryLoadAnchorsAsync':case 'TryEraseAnchorsAsync':
                if(!a||!b)fail('ArgumentNull','Source and destination required');
                if(name==='TryLoadAnchorsAsync')return start(m,'load',a,d,b,c);
                return start(m,name==='TrySaveAnchorsAsync'?'save':'erase',a,c,b);
        }
        throw Error(type+'.'+name);
    }
    return {tick,call,provider,located,detach,reset,close};
}
