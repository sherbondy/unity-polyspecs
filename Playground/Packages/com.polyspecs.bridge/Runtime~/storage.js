// Per-Lens files and a compiler-generated JsonUtility schema. Data on
// disk never selects a constructor, component, type, or JavaScript member.
function polyStorage(M,S){
    const root='/persistent',prefix='PolySpecs.File/',schema=S.doc.storage;
    const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
    const memory=new Map();
    const store=S.adapter.store||{
        has:k=>memory.has(k),getString:k=>memory.get(k),getAllKeys:()=>Array.from(memory.keys()),
        putString:(k,v)=>memory.set(k,v),remove:k=>memory.delete(k)
    };
    // Cache files live only for this Lens session. StreamingAssets are
    // immutable, deduplicated build data, never host filesystem paths.
    const temporary=new Map(),files=new Map(S.doc.streamFiles||[]);
    const cache={has:k=>temporary.has(k),getString:k=>temporary.get(k),
        putString:(k,v)=>temporary.set(k,v),remove:k=>temporary.delete(k)};
    const fonts=S.fontEngine?.files;
    const fontKey=k=>'/data/Fonts/'+k.slice(6);
    const stream={
        has:k=>k.startsWith('fonts/')?!!fonts?.has(fontKey(k)):files.has(k.slice(7)),
        getString:k=>marker+(k.startsWith('fonts/')?fonts.get(fontKey(k)).bytes:S.doc.streamBlocks[files.get(k.slice(7))]),
        putString:readonly,remove:readonly
    };
    function readonly(){throw S.exception('Packaged files are read-only','System.UnauthorizedAccessException')}
    const volume=k=>k.startsWith('cache/')?cache:k.startsWith('stream/')||k.startsWith('fonts/')?stream:store;
    function fileKey(path){
        if(S.volumes&&typeof path==='string'&&!path.startsWith('/'))path=S.volumes.relative(path);
        if(typeof path!=='string'||/[\u0000-\u001f\\:]/.test(path)||path.endsWith('/'))
            throw S.exception('Invalid game file path');
        const base=path.startsWith('/cache/')?'/cache':path.startsWith('/data/StreamingAssets/')?'/data/StreamingAssets':
            fonts?.size&&path.startsWith('/data/Fonts/')?'/data/Fonts':root;
        if(!path.startsWith(base+'/'))throw S.exception('Use persistentDataPath, temporaryCachePath or streamingAssetsPath');
        const parts=path.slice(base.length+1).split('/').filter(x=>x!==''&&x!=='.');
        if(!parts.length||parts.includes('..')||path.endsWith('/.'))throw S.exception('Invalid game file path');
        return (base===root?prefix:base==='/cache'?'cache/':base==='/data/Fonts'?'fonts/':'stream/')+parts.join('/');
    }
    function read(k){
        const store=volume(k);
        if(!store.has(k))throw S.exception('Save file does not exist');
        return store.getString(k);
    }
    function write(k,value){
        const store=volume(k);
        value=value??'';
        if(store===stream)readonly();
        if(typeof value!=='string')throw S.exception('Invalid save file');
        try{polyStoreWrite(store,k,value,S.adapter.log)}
        catch(err){throw S.exception('Cannot write save file: '+err.message)}
    }
    // PersistentStorageSystem exposes strings. Keep normal UTF-8 saves
    // readable and preserve arbitrary binary bytes, including embedded NUL.
    const codec=polyByteText(S),marker='\x1ePolySpecs.Bytes:';
    const readBytes=value=>value.startsWith(marker)?codec.binary(value.slice(marker.length)):codec.encode(value);
    const readText=value=>value.startsWith(marker)?codec.decode(readBytes(value),'utf-8',true):value;
    const storeBytes=value=>marker+codec.base64(value);
    const storeText=value=>value.startsWith(marker)||value.includes('\x00')?storeBytes(codec.encode(value)):value;
    function file(name,args){
        if(S.fileStreams)return S.fileStreams.file(name,args);
        return rawFile(name,args);
    }
    function rawFile(name,args){
        return S.volumes?S.volumes.file(name,args,basicFile):basicFile(name,args);
    }
    function basicFile(name,args){
        const [a,b,c]=args;
        if(name==='Exists'){try{const k=fileKey(a);return +volume(k).has(k)}catch(_){return 0}}
        const k=fileKey(a),store=volume(k);
        if(name==='ReadAllText')return readText(read(k));
        if(name==='ReadAllBytes')return Array.from(readBytes(read(k)));
        if(store===stream&&name!=='Copy')readonly();
        if(name==='WriteAllBytes'){
            if(b==null)throw S.exception('Expected file bytes');
            return write(k,storeBytes(b));
        }
        if(name==='Delete'){if(store.has(k))store.remove(k);return}
        if(name==='WriteAllText')return write(k,storeText(b??''));
        if(name==='AppendAllText'){
            const old=store.has(k)?read(k):'';
            if(old.startsWith(marker))return write(k,storeBytes(Array.from(readBytes(old)).concat(codec.encode(b??''))));
            return write(k,storeText(old+(b??'')));
        }
        const dest=fileKey(b);
        if(volume(dest)===stream)readonly();
        if(k===dest||volume(dest).has(dest)&&!c)throw S.exception('Destination already exists');
        write(dest,read(k));
        if(name==='Move')store.remove(k);
    }
    function path(name,args){
        if(name==='Combine'){
            let combined='';
            for(const part of Array.isArray(args[0])?args[0]:args){
                if(part==null)throw S.exception('Null path');
                if(part)combined=part.startsWith('/')||!combined?part:combined+(combined.endsWith('/')?'':'/')+part;
            }
            return combined;
        }
        const full=args[0];
        if(full==null)return null;
        const slash=full.lastIndexOf('/'),base=full.slice(slash+1),dot=base.lastIndexOf('.');
        if(name==='GetFileName')return base;
        if(name==='GetDirectoryName')return full==='/'||!full?null:slash===0?'/':slash<0?'':full.slice(0,slash);
        if(name==='GetExtension')return dot<0||dot===base.length-1?'':base.slice(dot);
        return dot<0?base:base.slice(0,dot);
    }
    let json;
    function call(type,name,args,generic){
        if(type==='System.IO.File')return file(name,args);
        if(type==='System.IO.Path')return path(name,args);
        if(!json)json=polyJsonData(M,S,schema);
        return json(name,args,generic);
    }
    // Enumerate only our game-file namespace. The metadata record has
    // its own key, outside File access and outside the PlayerPrefs space.
    function paths(){
        const result=[];
        for(const key of store.getAllKeys?.()||[])if(key.startsWith(prefix))result.push(root+'/'+key.slice(prefix.length));
        for(const key of temporary.keys())result.push('/cache/'+key.slice(6));
        for(const key of files.keys())result.push('/data/StreamingAssets/'+key);
        if(fonts)for(const path of fonts.keys())result.push(path);
        return result;
    }
    function catalogue(source){
        const key='PolySpecs.FileIndex';
        if(source===undefined)return store.has(key)?store.getString(key):'';
        if(source)return write(key,source);
        if(store.has(key))store.remove(key);
    }
    // Keep the previous encoded values alive until a multi-file operation
    // has committed. Rollback removes new keys before restoring old data.
    function transaction(names,action){
        const before=new Map();
        for(const path of names){
            const k=fileKey(path),v=volume(k);
            if(v===stream)readonly();
            before.set(k,v.has(k)?v.getString(k):null);
        }
        try{return action(basicFile);}
        catch(e){
            for(const k of before.keys())volume(k).remove(k);
            for(const [k,old] of before)if(old!==null)write(k,old);
            throw e;
        }
    }
    return {root,prefix,call,file,rawFile,fileKey,paths,catalogue,transaction,
        bytes:path=>readBytes(read(fileKey(path)))};
}
