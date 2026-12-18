// A Lens anchor ID is an opaque string. Unity exposes a SerializableGuid.
// Keep the association inside this Lens's private store. No transforms are
// persisted and a saved record alone never counts as successful tracking.
function polyAnchorIndex(S,V,driver) {
    const store=S.adapter.store,prefix='PolySpecs.Anchors.1/';
    let tail=Promise.resolve(),closed=false;
    const error=code=>Object.assign(Error('Anchor storage operation failed'),{code});
    function serial(fn){
        const job=tail.then(()=>{
            if(closed)throw error(-4);
            if(!driver||!store||typeof store.getAllKeys!=='function')throw error(-6);
            return fn();
        });
        tail=job.catch(()=>{});
        return job;
    }
    function rows(){
        const items=[];
        for(const key of store.getAllKeys()){
            if(!key.startsWith(prefix))continue;
            const id=key.slice(prefix.length),guid=S.guids.parse(id);
            if(!guid||guid.id!==id)continue;
            const value=store.getString(key);
            if(!/^[01]./.test(value))continue;
            items.push({key,guid:V.fromGuid(guid),native:value.slice(1),pending:value[0]==='0'});
        }
        return items;
    }
    function lookup(id){
        const found=rows().find(r=>V.equal(r.guid,id));
        if(!found)throw error(-7);
        return found;
    }
    function put(row,flag){
        try{polyStoreWrite(store,row.key,flag+row.native,S.adapter.log)}
        catch{throw error(-9)}
    }
    function save(handle){
        return serial(async()=>{
            const current=rows().find(x=>x.native===handle.id);
            if(current&&!current.pending)return current.guid;
            const id=current?null:S.guids.call('NewGuid',null,[]);
            const row=current||{key:prefix+id.id,guid:V.fromGuid(id),native:handle.id};
            if(!current){
                if(store.has(row.key))throw error(-2);
                // Reserve space before persisting anything natively. Both
                // states take the same bytes, even on a nearly full device.
                try{put(row,'0')}catch(e){
                    if(store.has(row.key))store.remove(row.key);
                    throw e;
                }
            }
            try{await driver.save(handle)}
            catch(e){if(!current)store.remove(row.key);throw e}
            put(row,'1');
            return row.guid;
        });
    }
    function load(guid){
        return serial(async()=>{
            const row=lookup(guid);
            const handle=await driver.resolve(row.native);
            if(row.pending){
                try{put(row,'1')}catch(error){driver.release(handle);throw error}
            }
            return handle;
        });
    }
    function erase(guid){
        return serial(async()=>{
            const row=lookup(guid);
            await driver.erase(row.native);
            store.remove(row.key);
            if(store.has(row.key))throw error(-1);
            return row.native;
        });
    }
    function list(){
        return serial(async()=>{
            const items=[];
            for(const row of rows()){
                if(row.pending){
                    // A previous process may have ended between native save
                    // and commit. Only recover IDs the provider can resolve.
                    let handle;
                    try{handle=await driver.resolve(row.native)}catch{continue}
                    driver.release(handle);
                    put(row,'1');
                }
                items.push(row.guid);
            }
            return items;
        });
    }
    return {save,load,erase,list,close(){closed=true}};
}
