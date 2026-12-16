// Caching owns its versions, independently of loaded Unity objects.
// Session caches cannot evict game saves. An explicit persistent cache
// writes one quota-checked record and commits the in-memory change last.
function polyBundleCache(S,api,codec){
    const cap=32*1024*1024,caches=[];
    let serial=0,current,compression=1,used=0;
    const now=()=>Math.floor(Date.now()/1000);
    const hash=h=>S.hashes.text(h);
    const version=n=>S.hashes.make(0,S.i64.make(0,n));
    const key=(name,h)=>name+'\0'+hash(h);
    function basename(path){
        return (path||'').split(/[?#]/)[0].split(/[\\/]/).pop();
    }
    const error=message=>{throw S.exception(message,'System.ArgumentException')};
    function identify(input,h){
        const name=typeof input==='string'?basename(input):input?.m_Name;
        if(!name||name.length>1024||/[\0\r\n]/.test(name))error('Missing or invalid bundle name');
        return {name,hash:typeof h==='number'?version(h):h??input?.m_Hash};
    }
    const handle=c=>({$type:'Cache',$struct:true,m_Handle:c?.id||0});
    const byHandle=x=>caches.find(c=>c.id===x?.m_Handle);
    function open(path,readOnly=false){
        if(!path||caches.length>=64||caches.some(x=>x.path===path))error('Invalid or duplicate cache directory');
        path=path.replace(/\/+$/,'');
        const file=path+'/.polyspecs-versions';
        S.storage.fileKey(file);
        if(caches.some(x=>x.path===path))error('Duplicate cache directory');
        const data={readyAt:serial?S.time.frameCount+1:0,id:++serial,path,versions:new Map(),size:0,max:cap,expiry:12960000,
            readOnly:!!readOnly||path.startsWith('/data/StreamingAssets'),file:path.startsWith('/persistent')?file:null};
        if(data.file&&S.storage.rawFile('Exists',[file])){
            const text=S.storage.rawFile('ReadAllText',[file]);
            let items;
            try{items=JSON.parse(text)}catch{error('Unreadable bundle cache')}
            if(!Array.isArray(items)||items.length>4096)error('Invalid bundle cache');
            for(const [name,h,time,encoded] of items){
                if(typeof name!=='string'||!/^[0-9a-f]{32}$/.test(h)||!Number.isSafeInteger(time)||
                    typeof encoded!=='string'||encoded.length>Math.ceil(cap*4/3)+4)error('Invalid bundle cache record');
                const bytes=codec.binary(encoded),entry=identify({m_Name:name,m_Hash:S.hashes.parse(h)});
                const k=key(name,entry.hash);
                if(data.versions.has(k)||used+data.size+bytes.length>cap)error('Invalid cache size');
                data.versions.set(k,{...entry,bytes,time});data.size+=bytes.length;
            }
        }
        used+=data.size;
        caches.push(data);
        return data;
    }
    function commit(c,map){
        if(c.readOnly)return false;
        let n=0;
        for(const v of map.values())n+=v.bytes.length;
        if(n>c.max||n+used-c.size>cap||map.size>4096)return false;
        if(c.file){
            if(!map.size)S.storage.rawFile('Delete',[c.file]);
            else{
                const rows=Array.from(map.values(),x=>[x.name,hash(x.hash),x.time,codec.base64(x.bytes)]);
                S.storage.rawFile('WriteAllText',[c.file,JSON.stringify(rows)]);
            }
        }
        used+=n-c.size;c.size=n;c.versions=map;
        return true;
    }
    function clear(c,filter){
        const next=new Map(c.versions);
        for(const [k,v] of c.versions)if(filter(v))next.delete(k);
        return next.size===c.versions.size||commit(c,next);
    }
    function sweep(c,age=c.expiry){
        const time=now();
        return clear(c,x=>age<=0||time-x.time>=age);
    }
    function find(spec,touch=false){
        const k=key(spec.name,spec.hash);
        for(const c of caches){
            const value=c.versions.get(k);
            if(!value)continue;
            if(now()-value.time>=c.expiry){sweep(c);continue;}
            if(touch&&!c.readOnly){
                const next=new Map(c.versions);
                next.delete(k);next.set(k,{...value,time:now()});
                commit(c,next);
            }
            return value.bytes;
        }
        return null;
    }
    function save(spec,archive){
        const c=current,bytes=api.repack(archive,compression?2:0),next=new Map(c.versions);
        if(bytes.length>c.max||c.readOnly)return false;
        const k=key(spec.name,spec.hash);next.delete(k);
        let total=bytes.length;
        for(const value of next.values())total+=value.bytes.length;
        for(const [id,old] of next){
            if(total<=c.max&&total+used-c.size<=cap&&next.size<4096)break;
            total-=old.bytes.length;next.delete(id);
        }
        next.set(k,{...spec,bytes,time:now()});
        return commit(c,next);
    }
    const first=open('/cache/UnityCache');current=first;
    function call(type,name,x,args){
        const local=type==='Cache';
        const c=local?caches.find(cache=>cache.id===args[0]):current;
        const [a,b,h]=local?args.slice(1):args;
        const free=c?Math.max(0,Math.min(cap-used,c.max-c.size)):0;
        const clearAll=filter=>caches.map(cache=>clear(cache,filter)).every(Boolean);
        switch(name){
            case '.ctor':return {$type:'Caching'};
            case 'Cache_IsValid':return +!!c;
            case 'Cache_IsReady':case 'get_ready':return +(!!c&&S.time.frameCount>=c.readyAt);
            case 'get_compressionEnabled':return compression;
            case 'set_compressionEnabled':compression=+!!a;return;
            case 'get_cacheCount':return caches.length;
            case 'get_defaultCache':return handle(first);
            case 'get_currentCacheForWriting':return handle(current);
            case 'set_currentCacheForWriting':{
                const target=byHandle(a);
                if(!target||target.readOnly)error('Cache cannot be written');
                current=target;return;
            }
            case 'AddCache':return handle(open(a,b));
            case 'GetCacheAt':
                if(!caches[a])throw S.exception('Invalid cache index','System.ArgumentOutOfRangeException');
                return handle(caches[a]);
            case 'GetCacheByPath':return handle(caches.find(x=>x.path===a?.replace(/\/+$/,'')));
            case 'RemoveCache':{
                const target=byHandle(a);
                if(!target||target===first)return 0;
                used-=target.size;caches.splice(caches.indexOf(target),1);
                if(target===current)current=first;return 1;
            }
            case 'MoveCacheBefore':case 'MoveCacheAfter':{
                const from=byHandle(a),to=byHandle(b);
                if(!from||!to)error('Invalid cache');
                if(from===to)return;
                caches.splice(caches.indexOf(from),1);
                caches.splice(caches.indexOf(to)+(name==='MoveCacheAfter'?1:0),0,from);
                return;
            }
            case 'IsVersionCached':case 'MarkAsUsed':
                return +!!find(identify(b?{m_Name:b}:a,h),name==='MarkAsUsed');
            case 'GetCachedVersions':{
                const result=[];
                for(const cache of caches)for(const entry of cache.versions.values())
                    if(entry.name===a&&now()-entry.time<cache.expiry)result.push(S.val(entry.hash));
                return result;
            }
            case 'ClearCachedVersionInternal':return +clearAll(v=>v.name===a&&hash(v.hash)===hash(b));
            case 'ClearCachedVersions':return +clearAll(v=>v.name===a&&(!h||hash(v.hash)!==hash(b)));
            case 'Cache_ClearCache':case 'Cache_ClearCache_Expiration':
            case 'ClearCache':case 'ClearCache_Int':case 'CleanCache':
                return +((local?[c]:caches).map(item=>!!item&&sweep(item,a??0)).every(Boolean));
        }
        if(!c)error('Invalid cache handle');
        switch(name){
            case 'Cache_IsReadonly':return +c.readOnly;
            case 'Cache_GetPath':return c.path;
            case 'Cache_GetIndex':return caches.indexOf(c);
            case 'Cache_GetCachingDiskSpaceUsed':case 'get_spaceOccupied':return c.size;
            case 'Cache_GetSpaceFree':case 'get_spaceFree':return free;
            case 'Cache_GetMaximumDiskSpaceAvailable':case 'get_maximumAvailableDiskSpace':return c.max;
            case 'Cache_GetExpirationDelay':case 'get_expirationDelay':return c.expiry;
            case 'Cache_SetExpirationDelay':case 'set_expirationDelay':
                if(a<0)error('Negative cache expiration');
                c.expiry=a;return;
            case 'Cache_SetMaximumDiskSpaceAvailable':case 'set_maximumAvailableDiskSpace':{
                const n=S.i64.value(a);
                if(n<0)error('Negative cache size');
                const old=c.max;
                c.max=Math.min(cap,n);
                let total=c.size;
                try{clear(c,item=>{if(total<=c.max)return false;total-=item.bytes.length;return true;});}
                catch(e){c.max=old;throw e;}
                return;
            }
        }
        error('Unsupported cache operation '+name);
    }
    return {call,identify,find,save};
}
