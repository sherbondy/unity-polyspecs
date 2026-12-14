// Per-Lens text files and a compiler-generated JsonUtility schema. Data on
// disk never selects a constructor, component, type, or JavaScript member.
function polyStorage(M,S){
    const root='/persistent',prefix='PolySpecs.File/',schema=S.doc.storage;
    const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
    const memory=new Map();
    const store=S.adapter.store||{
        has:k=>memory.has(k),getString:k=>memory.get(k),
        putString:(k,v)=>memory.set(k,v),remove:k=>memory.delete(k)
    };
    const temporary=new Map();
    const cache={has:k=>temporary.has(k),getString:k=>temporary.get(k),
        putString(k,v){
            if(!temporary.has(k)&&temporary.size>=128)throw Error('Cache file limit exceeded');
            let size=v.length;
            for(const [key,s] of temporary)if(k!==key)size+=s.length;
            if(size>1048576)throw Error('Cache quota exceeded');
            temporary.set(k,v);
        },remove:k=>temporary.delete(k)};
    const volume=k=>k.startsWith('cache/')?cache:store;
    function fileKey(path){
        const base=typeof path==='string'&&path.startsWith('/cache/')?'/cache':root;
        if(typeof path!=='string'||!path.startsWith(base+'/')||path.length>246||
            /[\u0000-\u001f\\:]/.test(path)||path.endsWith('/'))throw S.exception('Use a file under Application.persistentDataPath or Application.temporaryCachePath');
        const parts=path.slice(base.length+1).split('/').filter(x=>x!==''&&x!=='.');
        if(!parts.length||parts.includes('..')||path.endsWith('/.'))throw S.exception('Invalid save path');
        return (base===root?prefix:'cache/')+parts.join('/');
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
        if(typeof value!=='string'||value.length>1048576)throw S.exception('Save file exceeds the text limit');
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
    function file(name,args){
        const [a,b,c]=args;
        if(name==='Exists'){try{const k=fileKey(a);return +volume(k).has(k)}catch(_){return 0}}
        const k=fileKey(a),store=volume(k);
        if(name==='ReadAllText')return read(k);
        if(name==='Delete'){if(store.has(k))store.remove(k);return}
        if(name==='WriteAllText')return write(k,b);
        if(name==='AppendAllText')return write(k,(store.has(k)?read(k):'')+(b??''));
        const dest=fileKey(b);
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
        if(writing)return JSON.stringify(transfer(key,a,true),null,b?4:0);
        let input;
        try{input=JSON.parse(a)}catch(_){throw S.exception('Invalid JSON')}
        if(!input||typeof input!=='object'||Array.isArray(input))throw S.exception('Expected a JSON object');
        const result=transfer(key,input,false,over?b:null);
        if(!over)return result;
    }
    return {root,prefix,call};
}
