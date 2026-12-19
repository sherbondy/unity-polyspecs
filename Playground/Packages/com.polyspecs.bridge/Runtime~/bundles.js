// AssetBundle and UnityWebRequest share the UnityFS reader, object table,
// asynchronous completion queue, version cache and ownership rules.
function polyBundles(M,S){
    const codec=polyByteText(S),fail=message=>{throw S.exception(message,'UnityException')};
    const api=polyUnityArchive(S.adapter.archive,codec.decode,fail),{require}=api;
    const files=polySerializedFile(api,codec.decode,fail,polyArchiveSchemas());
    const assets=polyBundleAssets(M,S,codec,require),cache=polyBundleCache(S,api,codec);
    const loaded=new Set(),mounted=new Map(),pending=[],completed=[];
    const handler='Networking.DownloadHandlerAssetBundle';
    const clean=path=>String(path??'').replace(/\\/g,'/').toLowerCase();
    const tail=path=>clean(path).split('/').pop();
    const limit=32*1024*1024;
    let blocks=16,perFile=4,used=0;
    function operation(type,action){
        const op={$type:type,$bundleRequest:true,action,frame:S.time.frameCount,priority:0,
            progress:0,allowSceneActivation:1,isDone:0,asset:null,assetBundle:null,allAssets:[]};
        pending.push(op);return op;
    }
    function finish(op){
        if(op.isDone||op.activating)return;
        op.activating=true;
        try{op.action?.(op);}
        finally{
            op.progress=1;op.isDone=1;op.action=null;op.activating=false;
            if(op.completed)completed.push(op);
        }
    }
    function tick(){
        if(!pending.length)return;
        const ready=pending.filter(op=>op.frame<S.time.frameCount).sort((a,b)=>b.priority-a.priority);
        for(const op of ready){
            if(!op.allowSceneActivation&&!op.isDone){op.progress=.9;continue;}
            pending.splice(pending.indexOf(op),1);finish(op);
        }
    }
    function notify(){
        for(const op of completed.splice(0)){
            const listeners=op.completed;op.completed=null;
            if(listeners)S.broadcast(listeners,[op]);
        }
    }
    function readStream(stream,slots,size){
        const call=(i,...args)=>S.run(S.method(slots[i],stream),[stream,...args]);
        const length=S.i64.value(call(0));
        require(Number.isSafeInteger(length)&&length>=0&&length<=limit,'Stream exceeds the AssetBundle limit');
        call(1,0,0);
        const result=new Uint8Array(length);
        const scratch=S.array(Math.min(size||32768,1000000,length),0);
        S.boxes?.tag(scratch,'System.Byte[]');
        for(let i=0;i<length;){
            const n=Math.min(length-i,scratch.length),count=call(2,scratch,0,n);
            require(Number.isInteger(count)&&count>0&&count<=n,'Incomplete bundle stream');
            result.set(count===scratch.length?scratch:scratch.slice(0,count),i);i+=count;
        }
        return result;
    }
    function readData(archive){
        const tables=new Map();
        let owner=null,body=null;
        for(const file of archive.files){
            if(!(file.kind&4))continue;
            const name=tail(file.path);
            require(!tables.has(name),'Duplicate serialized files');
            const table=files.metadata(archive.extract(file));
            require(table.little,'Expected a little-endian player bundle');
            tables.set(name,table);
            for(const row of table.objects.values()){
                row.table=table;
                if(row.info.id===142){
                    require(!owner,'More than one AssetBundle record');
                    owner=table;body=files.readObject(row);
                }
            }
        }
        require(owner&&body,'Missing AssetBundle record');
        return {tables,owner,body,archive};
    }
    function mount(data,path=null){
        const {tables,owner,body,archive}=data;
        require(used+archive.data.length<=limit,'Loaded AssetBundles exceed the 32 MiB working set');
        for(const name of tables.keys())require(!mounted.has(name),'Bundle with the same files is already loaded');
        const b={$type:'AssetBundle',$asset:true,name:body.m_Name,path,tables,archive,owner,body,
            entries:new Map(),aliases:new Map(),objects:new Set(),scenes:[],names:[]};
        for(const {first,second} of body.m_Container){
            require(typeof first==='string'&&first.length<=4096,'Invalid bundle asset name');
            const key=clean(first);
            if(!b.entries.has(key)){
                b.entries.set(key,[]);b.names.push(first);
                const leaf=tail(first);
                const flags=body.m_PathFlags??7;
                if(flags&2&&!b.aliases.has(leaf))b.aliases.set(leaf,key);
                const short=leaf.replace(/\.[^.]+$/,'');
                if(flags&4&&!b.aliases.has(short))b.aliases.set(short,key);
            }
            b.entries.get(key).push(second.asset);
        }
        if(body.m_IsStreamedSceneAssetBundle)b.scenes=(body.m_SceneHashes||[]).map(pair=>pair.first);
        for(const [name,table] of tables){table.owner=b;mounted.set(name,table);}
        loaded.add(b);used+=archive.data.length;
        return b;
    }
    function find(table,p){
        if(!p||p.m_PathID==='0:0')return null;
        if(p.m_FileID){
            const link=table.files[p.m_FileID];
            require(link,'Invalid external file ID');
            // Built-in resources have their own Unity file IDs. Keep
            // default materials local and never map names to host paths.
            if(/^(?:library\/unity default resources|resources\/unity_builtin_extra)$/i.test(link.name))return null;
            table=mounted.get(tail(link.name));
            require(table,'Load the dependency for '+link.name+' first');
        }
        const row=table.objects.get(p.m_PathID);
        require(row,'Unresolved AssetBundle object');
        return row;
    }
    function stream(b,ref,inline){
        if(!ref?.size)return inline;
        const file=b.archive.files.find(f=>tail(f.path)===tail(ref.path));
        require(file&&ref.offset<=file.len&&ref.size<=file.len-ref.offset,'Invalid streamed asset data');
        return b.archive.extract(file).subarray(ref.offset,ref.offset+ref.size);
    }
    const scripts=S.doc?.types?.$archives?polyBundleData(M,S,require):null;
    function scriptInfo(row){
        if(row.script)return row.script;
        const raw=files.readObject(row),link=find(row.table,raw.m_Script);
        require(raw.m_GameObject&&link?.info.id===115,'Expected a MonoScript reference');
        const script=files.readObject(link);
        const component=raw.m_GameObject.m_PathID!=='0:0';
        return row.script={raw,script,component,kind:scripts?.typeOf(script,component)};
    }
    // A Unity prefab owns its child objects and components. Store aliases
    // by serialized row, never by name or by component type alone.
    const handles=new WeakMap();
    function prefabBinding(root,graph,resolve){
        return {
            root,
            describe(row){
                const {script,kind,raw,component}=scriptInfo(row);
                require(kind&&component,'No linked prefab behaviour for '+script.m_ClassName);
                const factory=S.doc.types.$factory?.[kind];
                require(factory?.kind==='script'&&!factory.graphic&&!factory.control,'Unsupported bundled behaviour '+kind);
                return {type:kind,enabled:!!raw.m_Enabled,order:factory.order||0,fields:{}};
            },
            link(row,value){
                require(row.table===root.table&&!handles.has(row),'Invalid or repeated prefab member');
                handles.set(row,value);
                graph.handles.push(row);
            },
            assign(row,host){
                const {raw}=scriptInfo(row);
                S.invoke(host,'$init');
                scripts.hydrate(host,raw,resolve,graph,files.references(raw));
                graph.components.push(host);
            }
        };
    }
    // An external pointer may address a child or a component directly.
    // In that case Unity still creates the owning hierarchy only once.
    function prefabOwner(row){
        const id=row.info.id;
        if(id!==1&&!assets.component(id))return null;
        if(id===114&&!scriptInfo(row).component)return null;
        const table=row.table;
        let current=id===1?row:find(table,files.readObject(row).m_GameObject);
        const visited=new Set();
        while(current){
            require(current.info.id===1&&current.table===table&&visited.size<128&&!visited.has(current),
                'Invalid prefab parent chain');
            visited.add(current);
            const go=files.readObject(current);
            const tr=go.m_Component.map(p=>find(table,p.component)).find(item=>item?.info.id===4);
            require(tr,'Missing Transform');
            const parent=find(table,files.readObject(tr).m_Father);
            if(!parent)return current===row?null:current;
            require(parent.info.id===4&&parent.table===table,'Invalid parent Transform');
            current=find(table,files.readObject(parent).m_GameObject);
        }
        fail('Missing prefab owner');
    }
    function materialize(row,graph){
        if(!row)return null;
        if(row.asset&&!row.asset.$dead&&!row.asset.$node?.dead)return row.asset;
        const linked=handles.get(row);
        if(linked&&!linked.$node.dead)return linked;
        require(!row.loading,'Cyclic serialized object reference');
        const root=prefabOwner(row);
        if(root){
            materialize(root,graph);
            const handle=handles.get(row);
            require(handle&&!handle.$node.dead,'Object is not part of its advertised prefab');
            return handle;
        }
        const table=row.table,b=table.owner;
        require(++graph.depth<=192,'Asset reference chain is too long');
        row.loading=true;
        try{
            const record=p=>{
                const linked=find(table,p);
                require(linked,'Missing referenced component');
                return {id:linked.info.id,value:files.readObject(linked),row:linked};
            };
            const resolve=p=>materialize(find(table,p),graph);
            let value;
            if(row.info.id===114){
                const {kind,raw,script}=scriptInfo(row);
                require(kind,'No compiled ScriptableObject for '+(script.m_Namespace||'')+'.'+script.m_ClassName);
                // Publish identity before traversing PPtrs. A cycle to a
                // shell is valid, observing a partially loaded graph is not.
                value=scripts.allocate(kind,raw.m_Name);
                row.asset=value;
                graph.rows.push(row);
                scripts.hydrate(value,raw,resolve,graph,files.references(raw));
                graph.assets.push(value);
            }else{
                value=assets.make(row.info.id,files.readObject(row),
                    (ref,inline)=>stream(b,ref,inline),record,resolve,
                    row.info.id===1?prefabBinding(row,graph,resolve):null);
                if(!value.$node){value.$asset=true;value.$clone=false;}
                row.asset=value;
                graph.rows.push(row);
            }
            b.objects.add(value);
            return value;
        }finally{row.loading=false;graph.depth--;}
    }
    function readAsset(row){
        const graph={rows:[],assets:[],components:[],handles:[],callbacks:[],depth:0};
        let item;
        try{item=materialize(row,graph);}
        catch(error){
            // A failed dependency must not leave a partial graph in the
            // cache. Pre-existing objects are owned by their original load.
            for(const row of graph.handles)handles.delete(row);
            for(const linked of graph.rows.reverse()){
                const value=linked.asset;
                linked.table.owner.objects.delete(value);
                linked.asset=null;
                if(linked.info.id===114)value.$dead=true;
                else assets.release(value);
            }
            throw error;
        }
        if(graph.assets.length||graph.components.length)scripts.finish(graph);
        return item;
    }
    function lookup(b,path){
        const key=clean(path);
        return b.entries.get(key)||b.entries.get(b.aliases.get(key));
    }
    function select(b,path,type,one=false){
        require(loaded.has(b),'The AssetBundle has been unloaded');
        const items=path===''?b.entries.values():[lookup(b,path)||[]],result=[];
        for(const refs of items)for(const ref of refs){
            const row=find(b.owner,ref);
            if(!row)continue;
            if(row.info.id===114){
                const {kind}=scriptInfo(row);
                if(type&&type!=='Object'&&type!=='System.Object'&&type!=='ScriptableObject'&&
                    (!kind||!scripts.matches(kind,type)))continue;
            }else{
                const kind=assets.types[row.info.id];
                if(type&&type!=='Object'&&type!=='System.Object'&&type!==kind&&
                    !(kind==='Texture2D'&&type==='Texture'))continue;
            }
            const item=readAsset(row);
            if(item){result.push(item);if(one)return result;}
        }
        return result;
    }
    function unload(b,destroy){
        if(!loaded.delete(b))return;
        for(const name of b.tables.keys())mounted.delete(name);
        if(destroy)for(const asset of b.objects)assets.release(asset);
        used-=b.archive.data.length;
        b.objects.clear();b.entries.clear();b.aliases.clear();b.tables.clear();
        b.archive=b.owner=b.body=null;b.$dead=true;
    }
    function load(name,args,slots){
        const [source,crc,param]=args;
        try{
            let bytes,path=null,offset=0;
            if(name.includes('FromStream'))bytes=readStream(source,slots,param);
            else if(name.includes('FromFile')){
                path=source;offset=S.i64.value(param??0,true);
                bytes=S.storage.bytes(source);
            }else{
                require(source?.length>0&&source.length<=limit,'Invalid AssetBundle memory size');
                bytes=new Uint8Array(source);
            }
            return mount(readData(api.read(bytes,crc,offset)),path);
        }catch(e){
            if(!S.catchable(e))throw e;
            S.adapter.log?.('AssetBundle: '+e.message);
            return null;
        }
    }
    function repack(op,from,to,config,crc){
        op.inputPath=from;op.outputPath=to;
        function result(code,reason){op.success=+(code===0);op.result=code;op.humanReadableResult=reason;}
        if(Array.from(loaded).some(b=>b.path===from))return result(7,'Input bundle is loaded');
        if(Array.from(loaded).some(b=>b.path===to))return result(12,'Output bundle is loaded');
        let at=8;
        try{
            const input=S.storage.bytes(from);
            at=4;
            const source=api.read(input);
            if(crc&&api.checksum(source.data)!==(crc>>>0))return result(2,'CRC mismatch');
            at=5;readData(source);
            if(from!==to&&S.storage.file('Exists',[to])){
                at=13;api.read(S.storage.bytes(to));
            }
            at=6;
            const bytes=api.repack(source,config._compression);
            at=10;
            S.storage.file('WriteAllBytes',[to,bytes]);
            result(0,'Success');
        }catch(e){
            if(!S.catchable(e))throw e;
            result(at,e.message);
        }
    }
    function manifest(value,name,key){
        const labels=new Map(value.AssetBundleNames.map(p=>[p.first,p.second]));
        if(name==='GetAllAssetBundles')return Array.from(labels.values());
        if(name==='GetAllAssetBundlesWithVariant')return value.AssetBundlesWithVariant.map(id=>labels.get(id));
        const table=new Map(value.AssetBundleInfos.map(p=>[p.first,p.second]));
        const id=Array.from(labels.keys()).find(i=>labels.get(i)===key);
        if(name==='GetAssetBundleHash'){
            const data=table.get(id)?.AssetBundleHash;
            if(!data)return S.hashes.make();
            const bytes=new Uint8Array(16);
            for(let i=0;i<16;i++)bytes[i]=data['bytes['+i+']'];
            return S.hashes.read(bytes);
        }
        const queue=[id],seen=new Set(queue),result=[];
        for(let i=0;i<queue.length;i++){
            const info=table.get(queue[i]);
            for(const dependency of info?.AssetBundleDependencies||[]){
                if(seen.has(dependency))continue;
                seen.add(dependency);result.push(dependency);
                if(name==='GetAllDependencies')queue.push(dependency);
            }
        }
        // Unity returns the transitive set in manifest index order.
        if(name==='GetAllDependencies')result.sort((a,b)=>a-b);
        return result.map(i=>labels.get(i));
    }
    function download(h,args,overload){
        const [url,a,b,c]=args;
        h.crc=args[args.length-1]>>>0;
        h.autoLoadAssetBundle=0;h.isDownloadComplete=0;h.bundle=null;h.parsed=null;
        if(args.length>2){
            h.spec=overload==='String'?cache.identify({m_Name:a,m_Hash:b}):
                overload==='CachedAssetBundle'?cache.identify(a):cache.identify(url,a);
        }
        return h;
    }
    function cached(h){return h?.kind===handler&&h.spec?cache.find(h.spec,true):null;}
    function activate(h){
        if(h.parsed){h.bundle=mount(h.parsed);h.parsed=null;}
        return h.bundle;
    }
    function receive(h,bytes,fromCache){
        const archive=api.read(bytes,h.crc);
        h.parsed=readData(archive);
        if(h.spec&&!fromCache)require(cache.save(h.spec,archive),'Could not store AssetBundle in cache');
        h.isDownloadComplete=1;h.bytes=null;
        if(h.autoLoadAssetBundle)activate(h);
    }
    function web(name,h,args,overload){
        if(name==='.ctor')return download(S.requests.download(handler),args,overload);
        if(name==='GetContent'){
            const r=args[0];
            require(r?.isDone&&r.result!==3&&r.downloadHandler?.kind===handler,'Expected a completed AssetBundle request');
            h=r.downloadHandler;
        }
        require(!h.disposed,'Download handler disposed');
        if(name==='get_assetBundle'||name==='GetContent')return activate(h);
        if(name==='set_autoLoadAssetBundle'){h.autoLoadAssetBundle=+!!args[0];return;}
        if(name==='get_autoLoadAssetBundle')return h.autoLoadAssetBundle;
        if(name==='get_isDownloadComplete')return h.isDownloadComplete;
        fail('Unsupported AssetBundle handler operation '+name);
    }
    function call(type,name,target,args,slots){
        const x=S.get(target),[a,b]=args;
        if(type===handler)return web(name,x,args,slots);
        if(type==='Cache'||type==='Caching')return cache.call(type,name,x,args);
        if(type==='AssetBundleManifest')return manifest(x.manifest,name,a);
        if(type!=='AssetBundle'&&type!=='AssetBundleLoadingCache'){
            if(name==='.ctor')return operation(type,null);
            if(name==='WaitForCompletion'){finish(x);return;}
            if(!x.isDone&&['get_asset','get_allAssets','get_assetBundle'].includes(name))finish(x);
            if(name.startsWith('get_'))return x[name.slice(4)];
            fail('Unsupported bundle operation '+name);
        }
        if(name.startsWith('LoadFrom')){
            if(name.includes('Async'))return operation('AssetBundleCreateRequest',op=>{op.assetBundle=load(name,args,slots);});
            return load(name,args,slots);
        }
        if(name.startsWith('LoadAsset')){
            const one=!name.includes('WithSubAssets');
            if(name.includes('Async'))return operation('AssetBundleRequest',op=>{
                op.allAssets=select(x,a,b,one);op.asset=op.allAssets[0]??null;
            });
            const list=select(x,a,b,one);
            return one?list[0]??null:list;
        }
        switch(name){
            case 'returnMainAsset':return readAsset(find(a.owner,a.body.m_MainAsset.asset));
            case 'GetAllAssetNames':return x.body.m_IsStreamedSceneAssetBundle?[]:x.names.slice();
            case 'GetAllScenePaths':return x.scenes.slice();
            case 'GetAllLoadedAssetBundles_Native':return Array.from(loaded);
            case 'get_isStreamedSceneAssetBundle':return +!!x.body.m_IsStreamedSceneAssetBundle;
            // The managed memoryBudgetKB property converts its argument to
            // blocks. Archive decoding has a separate hard allocation limit.
            case 'get_blockSize':return 65536;
            case 'get_blockCount':return blocks;
            case 'set_blockCount':blocks=a;return;
            case 'get_maxBlocksPerFile':return perFile;
            case 'set_maxBlocksPerFile':perFile=a;return;
            case 'Contains':return +!!lookup(x,a);
            case 'Unload':return unload(x,a);
            case 'UnloadAllAssetBundles':for(const bundle of Array.from(loaded))unload(bundle,a);return;
            case 'UnloadAsync':return operation('AssetBundleUnloadOperation',()=>unload(x,a));
            case 'RecompressAssetBundleAsync_Internal':{
                const op=operation('AssetBundleRecompressOperation',request=>repack(request,...args));
                op.inputPath=a;op.outputPath=b;return op;
            }
        }
        fail('Unknown AssetBundle operation '+name);
    }
    return {call,tick,notify,cached,receive,handler};
}
