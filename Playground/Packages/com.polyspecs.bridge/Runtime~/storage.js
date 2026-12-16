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
    const stream={
        has:k=>files.has(k.slice(7)),
        getString:k=>marker+S.doc.streamBlocks[files.get(k.slice(7))],
        putString:readonly,remove:readonly
    };
    function readonly(){throw S.exception('StreamingAssets is read-only')}
    const volume=k=>k.startsWith('cache/')?cache:k.startsWith('stream/')?stream:store;
    function fileKey(path){
        if(S.volumes&&typeof path==='string'&&!path.startsWith('/'))path=S.volumes.relative(path);
        if(typeof path!=='string'||/[\u0000-\u001f\\:]/.test(path)||path.endsWith('/'))
            throw S.exception('Invalid game file path');
        const base=path.startsWith('/cache/')?'/cache':path.startsWith('/data/StreamingAssets/')?'/data/StreamingAssets':root;
        if(!path.startsWith(base+'/'))throw S.exception('Use persistentDataPath, temporaryCachePath or streamingAssetsPath');
        const parts=path.slice(base.length+1).split('/').filter(x=>x!==''&&x!=='.');
        if(!parts.length||parts.includes('..')||path.endsWith('/.'))throw S.exception('Invalid game file path');
        return (base===root?prefix:base==='/cache'?'cache/':'stream/')+parts.join('/');
    }
    function read(k){
        const store=volume(k);
        if(!store.has(k))throw S.exception('Save file does not exist');
        return store.getString(k);
    }
    // Native Lens stores reject resetting onStoreFull to null even though
    // a newly created store returns null from the property getter.
    function warn(){if(S.adapter.log)S.adapter.log('Persistent storage quota reached')}
    function write(k,value){
        const store=volume(k);
        value=value??'';
        if(store===stream)readonly();
        if(typeof value!=='string')throw S.exception('Invalid save file');
        const previous=store.has(k)?store.getString(k):null;
        let full=false;
        const quota=typeof store.getMaxSizeInBytes==='function'&&typeof store.getSizeInBytes==='function';
        const handler=quota?store.onStoreFull:null;
        try{
            if(quota)store.onStoreFull=()=>{full=true};
            store.putString(k,value);
            if(full||!store.has(k)||store.getString(k)!==value||
                quota&&store.getSizeInBytes()>store.getMaxSizeInBytes())throw Error('storage quota exceeded');
        }catch(err){
            if(previous==null)store.remove(k);
            else store.putString(k,previous);
            throw S.exception('Cannot write save file: '+err.message);
        }finally{if(quota)store.onStoreFull=typeof handler==='function'?handler:warn}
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
    const numeric={
        Vector2:['x','y'],Vector2Int:['x','y'],Vector3:['x','y','z'],Vector3Int:['x','y','z'],
        Color:['r','g','b','a'],Quaternion:['x','y','z','w'],Vector4:['x','y','z','w'],Rect:['x','y','width','height']
    };
    function transfer(type,value,writing,base,depth=0){
        S.step();
        if(depth>20)throw S.exception('JSON contains a cycle or exceeds nesting limit');
        if(type[0]==='['){
            if(value==null)return [];
            if(!Array.isArray(value)||value.length>100000)throw S.exception('Invalid JSON array');
            return value.map(v=>transfer(type.slice(1),v,writing,null,depth+1));
        }
        if(type==='str')return value==null?'':String(value);
        if(type==='bool')return writing?!!value:+!!value;
        if(own(numeric,type)){
            const out=Object.create(null);
            for(const k of numeric[type]){
                const n=value&&own(value,k)?value[k]:base?.[k];
                out[k]=Number.isFinite(n)?n:0;
            }
            return out;
        }
        if(!own(schema,type)){
            if(value?.$i64||((type==='Int64'||type==='UInt64')&&value!=null&&!Number.isSafeInteger(value)))
                throw S.exception('Use a string for JSON integers larger than 53 bits');
            const n=Number.isFinite(value)?value:0;
            if(type==='Single'||type==='Double')return n;
            if(type==='Int32')return n|0;
            if(type==='UInt32')return n>>>0;
            return Math.trunc(n);
        }
        const spec=schema[type],out=base||Object.create(null);
        if(!writing&&!base){
            out.$type=type;
            if(spec.value)out.$struct=true;
            if(spec.ctor!=null)S.run(spec.ctor,[out]);
        }
        if(value!=null&&(typeof value!=='object'||Array.isArray(value)))throw S.exception('Expected a JSON object');
        for(const [field,child] of spec.fields){
            const provided=value!=null&&own(value,field);
            if(!writing&&!provided)continue;
            const data=provided?value[field]:null;
            out[field]=transfer(child,data,writing,writing?null:out[field],depth+1);
        }
        if(!writing){
            const after=S.doc.types?.$data?.[type]?.$after;
            if(after!=null)S.run(after,[out]);
        }
        return out;
    }
    function call(type,name,args,generic){
        const [a,b]=args;
        if(type==='System.IO.File')return file(name,args);
        if(type==='System.IO.Path')return path(name,args);
        const writing=name==='ToJson',over=name==='FromJsonOverwrite',key=writing?a?.$type:over?b?.$type:generic||b;
        if(a==null||!writing&&!a)return writing?'':over?undefined:null;
        if(!key||!own(schema,key))throw S.exception('Missing serializable JSON schema for '+(key||'object'));
        // JsonUtility takes object, so a struct is boxed at the call site.
        // Serialize its payload and overwrite the same boxed value in place.
        // Unboxing into a fresh copy would discard FromJsonOverwrite edits.
        const source=writing?a:b;
        const value=source?.$box?source.value:source;
        if(writing)return JSON.stringify(transfer(key,value,true),null,b?4:0);
        let input;
        try{input=JSON.parse(a)}catch(_){throw S.exception('Invalid JSON')}
        if(!input||typeof input!=='object'||Array.isArray(input))throw S.exception('Expected a JSON object');
        const result=transfer(key,input,false,over?value:null);
        if(!over)return result;
    }
    // Enumerate only our game-file namespace. The metadata record has
    // its own key, outside File access and outside the PlayerPrefs space.
    function paths(){
        const result=[];
        for(const key of store.getAllKeys?.()||[])if(key.startsWith(prefix))result.push(root+'/'+key.slice(prefix.length));
        for(const key of temporary.keys())result.push('/cache/'+key.slice(6));
        for(const key of files.keys())result.push('/data/StreamingAssets/'+key);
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
