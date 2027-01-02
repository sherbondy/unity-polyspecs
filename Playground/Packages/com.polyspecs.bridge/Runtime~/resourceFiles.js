// Local resources ship inside the signed Lens. Defer request notifications to
// the next game frame and preserve object identity across all loading paths.
function polyResourceFiles(S){
    const pending=[],files=S.doc.textAssets.map(r=>asset(r,false));
    let codec;
    function decode(data){
        codec=codec||polyByteText(S);
        return codec.assetText(data);
    }
    function asset(record,runtime){
        return {$type:'TextAsset',$asset:true,$clone:runtime,name:record.name,record,
            toString(){return call('get_text',this)}};
    }
    function imported(r){
        return r.bytes|| (r.raw?raw(r.raw):polyUtf8(r.source??r.text));
    }
    function fromSpan(span){
        // Internal_CreateInstanceFromBytes copies the supplied range, including
        // embedded NULs. There is no dependency on the caller's span lifetime.
        const data=new Uint8Array(span.length);
        for(let i=0;i<data.length;i++){
            S.step();
            data[i]=span.values[span.first+i];
        }
        const obj=asset({name:'',size:data.length},true);
        obj.storage=data;
        return obj;
    }
    function borrow(x){
        if(!x.storage)x.storage=new Uint8Array(imported(x.record));
        if(!x.address){
            const bytes=x.storage;
            x.address=S.pointers.borrow(bytes,x,write=>{
                if(!x.record||x.$dead||x.storage!==bytes)
                    throw S.exception('The TextAsset was released.','System.ObjectDisposedException');
                if(write)x.decoded=undefined;
            });
        }
        return x.address;
    }
    function raw(text){
        if(typeof Base64!=='undefined')return Array.from(Base64.decode(text));
        // The exported script also runs in the offline comparison harness.
        const chars='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
        const out=[];
        for(let i=0,bits=0,value=0;i<text.length&&text[i]!=='=';i++){
            value=value<<6|chars.indexOf(text[i]);bits+=6;
            if(bits>=8)out.push((value>>(bits-=8))&255);
        }
        return out;
    }
    function call(name,x,text){
        if(name==='.ctor'){
            if(text?.$type==='System.ReadOnlySpan`1'||text?.$type==='System.Span`1')return fromSpan(text);
            // The player consumes one UTF-16 pair after a high surrogate,
            // even if that pair is malformed. A leading BOM stays in bytes.
            const source=(text??'').replace(/[\ud800-\udbff][\s\S]?|[\udc00-\udfff]/g,
                p=>p.length===2&&p.charCodeAt(1)>=0xdc00&&p.charCodeAt(1)<=0xdfff?p:'\ufffd');
            const body=source.charCodeAt(0)===0xfeff?source.slice(1):source;
            return asset({name:'',text:body,source,size:polyUtf8(source).length},true);
        }
        // Editor assemblies keep the AtomicSafetyHandle for GetData<T>.
        // All typed views borrow one asset lifetime. Player builds can
        // still update the bytes, but a view cannot release its owner.
        if(name==='GetSafetyHandle'){
            const owner=text;
            if(!owner?.record||owner.$dead)
                throw S.exception('The TextAsset was released.','System.ObjectDisposedException');
            if(!owner.access){
                owner.access=S.buffers.safety('Create',[]);
                owner.access.state.owner=owner;
                S.buffers.safety('PrepareUndisposable',[owner.access]);
            }
            return {...owner.access};
        }
        if(!x||x.$dead)throw S.exception('TextAsset is missing or destroyed');
        if(name==='get_asset')return x.$type==='AssetBundleRequest'?
            S.bundles.call(x.$type,name,x,[]):x.asset;
        const r=x.record;
        if(name==='get_text'||name==='ToString'){
            if(!x.storage){
                if(r.text!=null)return r.text;
                if(x.decoded===undefined)x.decoded=decode(imported(r));
                return x.decoded;
            }
            if(x.decoded===undefined)x.decoded=decode(x.storage);
            return x.decoded;
        }
        if(name==='get_bytes')return Array.from(x.storage||imported(r));
        if(name==='GetDataPtr')return borrow(x);
        if(name==='get_dataSize'||name==='GetDataSize')return r.size;
        throw S.exception('Unsupported file operation '+name);
    }
    function request(value,run=null){
        const op={$type:run?'AsyncOperation':'ResourceRequest',run,progress:0,isDone:0,priority:0,allowSceneActivation:1,
            asset:value,frame:S.time.frameCount};
        pending.push(op);return op;
    }
    function tick(){
        if(!pending.length)return;
        // Callbacks may queue a new request. Never retire those in this frame.
        let end=0;
        while(end<pending.length&&pending[end].frame<S.time.frameCount)end++;
        const ready=pending.splice(0,end).sort((a,b)=>b.priority-a.priority);
        for(const op of ready){
            if(op.run){op.run();op.run=null}
            op.isDone=1;op.progress=1;
            const listeners=op.completed;op.completed=null;
            if(listeners)S.broadcast(listeners,[op]);
        }
    }
    const clone=original=>{
        const result=asset(original.record,true);
        if(original.storage)result.storage=original.storage.slice();
        result.name=original.name+'(Clone)';
        return result;
    };
    function unload(x){
        const i=files.indexOf(x);
        if(i>=0){
            files[i]=asset(S.doc.textAssets[i],false);
            if(x.access)x.access.state.alive=false;
            x.address=x.storage=x.decoded=x.record=x.access=null;
        }
    }
    return {call,asset,files,clone,request,tick,unload};
}

// Object indices only exist when the build calls a lookup or release API.
// They share Object.GetInstanceID's lifetime and never map a destroyed object
// to a later instance, including after a scene change.
function polyResourceIndex(S,cache,lookup,identity){
    const index=new Map(),weak=typeof WeakRef==='function';
    const track=(obj,id)=>index.set(id,weak?new WeakRef(obj):obj);
    const live=obj=>obj&&!obj.$dead&&!obj.$node?.dead;
    const get=id=>{
        const key=id?.m_rawData??id?.m_Data??id;
        const ref=index.get(key),obj=weak?ref?.deref():ref;
        if(live(obj))return obj;
        if(ref)index.delete(key);
        return null;
    };
    function prune(){for(const key of index.keys())get(key)}
    function all(type){
        const out=new Set();
        function add(obj){
            if(!live(obj))return;
            if(type==='Object'||type===obj.$type||S.matches(obj,type)||type==='Texture'&&
               (obj.$type==='Texture2D'||obj.$type==='RenderTexture')||
               type==='ScriptableObject'&&obj.$asset&&S.doc.types?.[obj.$type])out.add(obj);
        }
        function group(pool){if(pool)for(const obj of pool)add(obj)}
        for(const node of S.nodes)if(!node.dead){
            if(type==='Object'){
                add(S.component(node,'GameObject'));add(S.component(node,'Transform'));
                group(node.scripts);group(node.speakers);
                group(Object.values(node.components||{}));
            }else for(const item of lookup(node,type,false,false,true))if(live(item))out.add(item);
        }
        group(S.assets);group(S.files?.files);group(S.sounds?.clips);group(S.sounds?.groups);
        group(S.visual?.sprites);group(S.typography?.fonts);group(S.meshes?.pool);
        for(const pool of [S.visual?.textures,S.visual?.shared,S.pixels?.pool,S.targets?.pool])
            if(pool)group(Object.values(pool));
        for(const row of Object.values(cache))if(Array.isArray(row))group(row);else add(row);
        for(const key of index.keys())add(get(key));
        return Array.from(out);
    }
    const invalid=reason=>{throw S.exception(reason,'System.ArgumentException')};
    function batch(a,b,list){
        if(a?.$buffer&&!a.block?.live||b?.$buffer&&!b.block?.live)invalid('Unallocated native array');
        if(!a||!b)throw S.exception('Missing ID list or destination','System.ArgumentNullException');
        const size=a.$buffer?S.buffers.count(a):a.length;
        if(list){b.length=0;b.$version=(b.$version||0)+1}
        else if((b.$buffer?S.buffers.count(b):b.length)!==size)invalid('Input and output lengths must match');
        for(let i=0;i<size;i++){
            const value=a.$buffer?S.buffers.get(a,i):a.values[a.first+i];
            const obj=get(value);
            if(list)b.push(obj);
            else if(b.$buffer)S.buffers.put(b,i,+!!obj);
            else b.values[b.first+i]=+!!obj;
        }
    }
    function evict(obj){
        for(const key of Object.keys(cache)){
            const cached=cache[key];
            if(cached===obj||Array.isArray(cached)&&cached.includes(obj))delete cache[key];
        }
    }
    function unload(obj){
        if(!live(obj))return;
        if(obj.$node)invalid('Cannot unload a GameObject or Component');
        // Only stored assets have a source from which a fresh instance can
        // be loaded. Destroy runtime instances through Object.Destroy.
        if(obj.$clone||obj.$runtime||obj.$downloaded)return;
        const at=S.assets.indexOf(obj);
        if(at>=0)S.reloadAsset(at);
        else if(obj.$type==='TextAsset'&&S.files.files.includes(obj))S.files.unload(obj);
        else if(obj.$type==='AudioClip'&&S.sounds?.clips.includes(obj))S.sounds.unload(obj);
        else if(obj.$type==='Mesh'&&S.meshes?.pool.includes(obj))S.meshes.unload(obj);
        else if(!S.visual?.unload(obj))return;
        obj.$dead=true;evict(obj);
    }
    function trim(){
        // Keep the signed catalog and any mutable data. Drop derived views
        // and clean PCM pages. The next read rehydrates them from the Lens.
        for(const k of Object.keys(cache))delete cache[k];
        S.sounds?.trim();
        S.adapter.trimResources?.();
        prune();
    }
    function call(name,a,b,type){
        switch(name){
            case 'EntityIdToObject':case 'InstanceIDToObject':return get(a);
            case 'InstanceIDIsValid':case 'EntityIdIsValid':return +!!get(a);
            case 'InstanceIDToObjectList':case 'EntityIdsToObjectList':return batch(a,b,true);
            case 'InstanceIDsToValidArray':case 'EntityIdsToValidArray':return batch(a,b,false);
            case 'FindObjectsOfTypeAll':return all(type||a);
            case 'UnloadAsset':return unload(a);
            case 'UnloadUnusedAssets':return S.files.request(null,trim);
        }
        throw Error('Unknown resource operation '+name);
    }
    return {track,call,prune,register:identity};
}
