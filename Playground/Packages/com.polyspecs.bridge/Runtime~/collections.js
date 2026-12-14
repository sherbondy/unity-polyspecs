// In-memory CLR collections. Object keys retain identity. Vector and colour keys
// are canonicalized by component so a newly computed grid cell can find a record.
function polyCollections(M,S) {
    const {copy}=M;
    const prefix='System.Collections.Generic.';
    function key(a){
        if(a?.$i64)return 'long:'+a.hi+':'+a.lo;
        if(typeof a==='string')return 's:'+a;
        if(!a||typeof a!=='object'||a.$node||a.$asset||a.$type&&!a.$struct)return a;
        if(a.x!==undefined&&a.y!==undefined){
            if(a.width!==undefined)return 'r:'+a.x+','+a.y+','+a.width+','+a.height;
            return 'v:'+M.ar(a).join(',');
        }
        if(a.r!==undefined&&a.g!==undefined)return 'c:'+M.ar(a).join(',');
        if(a.$struct){
            const keys=Object.keys(a).filter(k=>k[0]!=='$').sort();
            if(keys.every(k=>a[k]==null||typeof a[k]!=='object'))return 't:'+a.$type+':'+JSON.stringify(keys.map(k=>a[k]));
        }
        return a;
    }
    function equal(a,b){return a===b||key(a)===key(b)}
    const pair=(k,v)=>({$type:'System.Collections.Generic.KeyValuePair`2',Key:copy(k),Value:copy(v)});
    const modified=z=>{z.$version=(z.$version||0)+1};
    const assertIndex=(arr,start,count)=>{
        if(!Number.isInteger(start)||start<0||!Number.isInteger(count)||count<0||start+count>arr.length)
            throw S.exception('Collection range out of bounds');
    };
    const compare=(a,b)=>a===b?0:a==null||a<b?-1:1;
    function items(x){
        if(x==null)throw S.exception('Null collection');
        if(Array.isArray(x))return x;
        if(typeof x==='string')return Array.from(x,c=>c.charCodeAt(0));
        if(x.$view)return Array.from(x.source.map.values(),entry=>entry[x.$view]);
        if(x.map instanceof Map)return Array.from(x.map.values(),entry=>x.isSet?entry.Key:entry);
        if(x.values&&Array.isArray(x.values))return x.stack?x.values.slice().reverse():x.values;
        if(x.$sequence)return x.$sequence();
        throw S.exception('Expected an in-memory collection');
    }
    function create(kind,source,isData=false){
        const input=source!=null&&typeof source!=='number'?items(source):[];
        if(typeof source==='number'&&(source<0||source>1000000))throw S.exception('Collection capacity out of range');
        if(kind==='List'){
            const list=input.map(copy);
            if(typeof source==='number'&&source>0)list.$capacity=source;
            return list;
        }
        if(kind==='Queue'||kind==='Stack')return {stack:kind==='Stack',values:kind==='Stack'&&isData?input.map(copy).reverse():input.map(copy)};
        const x={isSet:kind==='HashSet',map:new Map()};
        for(const value of input){
            const entry=x.isSet?pair(value,null):isData?pair(...value):pair(value.Key,value.Value);
            x.map.set(key(entry.Key),entry);
        }
        return x;
    }
    function indexOf(x,a,from=0,n=x.length-from){
        assertIndex(x,from,n);
        for(let i=from;i<from+n;i++)if(equal(x[i],a))return i;
        return -1;
    }
    // Use identity here even for game objects with value equality. Checked
    // release tracks only objects currently held in the inactive list.
    function pool(type,name,x,args){
        if(name==='.ctor'){
            const [create,onGet,onRelease,destroy,check]=args;
            const max=args[type==='Pool.ObjectPool`1'?6:5]??10000;
            if(!create||max<=0)throw S.exception('Invalid pool factory or maximum size');
            return {$type:type,create,onGet,onRelease,destroy,check,max,free:[],all:0};
        }
        function release(item){
            if(x.check&&x.free.includes(item))throw S.exception('Object has already been returned to the pool');
            if(x.onRelease)S.broadcast(x.onRelease,[item]);
            if(x.free.length<x.max)x.free.push(item);
            else{
                x.all--;
                if(x.destroy)S.broadcast(x.destroy,[item]);
            }
        }
        switch(name){
            case 'Get':{
                let item;
                if(x.free.length)item=x.free.pop();
                else{item=S.broadcast(x.create,[]);x.all++}
                if(x.onGet)S.broadcast(x.onGet,[item]);
                if(args.length){
                    S.write(args[0],item);
                    return {$type:'Pool.PooledObject`1',$pool:x,item};
                }
                return item;
            }
            case 'Release':return release(args[0]);
            case 'get_CountAll':return x.all;
            case 'get_CountActive':return x.all-x.free.length;
            case 'get_CountInactive':return x.free.length;
            case 'Dispose':case 'Clear':
                if(x.$pool)return pool(x.$pool.$type,'Release',x.$pool,[x.item]);
                if(x.destroy)for(const item of x.free)S.broadcast(x.destroy,[item]);
                x.free.length=x.all=0;return;
        }
        throw Error('Unsupported pool operation '+name);
    }
    function call(type,name,target,args,defaultValue,param){
        const [a,b,c,d]=args,x=S.get(target),kind=type.slice(prefix.length).split('`')[0];
        if(type==='System.Linq.Enumerable')return query(name,args,defaultValue);
        if(kind==='KeyValuePair'){
            if(name==='Deconstruct'){S.write(a,x.Key);S.write(b,x.Value);return}
            if(name==='.ctor'){const p=pair(a,b);if(target?.$ref)S.write(target,p);return p}
            return copy(name==='get_Key'?x.Key:x.Value);
        }
        if(name==='.ctor')return create(kind,a);
        if(name==='GetEnumerator')return {$enumerator:true,values:items(x),source:x.source||x,index:-1,version:(x.source||x).$version||0};
        if(name==='MoveNext')return S.nextItem(x);
        if(name==='get_Current')return S.currentItem(x);
        if(name==='Reset'){
            if(x.$next>=0)throw S.exception('Compiled C# iterators cannot be reset');
            x.index=-1;return;
        }
        if(name==='Dispose')return;
        if(name==='get_Count')return x.map instanceof Map?x.map.size:x.$view?x.source.map.size:Array.isArray(x)?x.length:x.values.length;
        if(name==='ToArray')return items(x).map(copy);
        if(name==='CopyTo'){
            const source=items(x),from=typeof a==='number'?a:0,dst=typeof a==='number'?b:a,at=(typeof a==='number'?c:b)||0,count=d??source.length;
            assertIndex(source,from,count);assertIndex(dst,at,count);
            source.slice(from,from+count).forEach((value,i)=>{dst[i+at]=copy(value)});return;
        }
        if(name==='Clear'){
            modified(x);
            if(x.map instanceof Map)x.map.clear();else if(Array.isArray(x))x.length=0;else x.values.length=0;
            return;
        }
        if(x.map instanceof Map){
            if(name==='get_Keys'||name==='get_Values')return {$view:name==='get_Keys'?'Key':'Value',source:x};
            if(!x.isSet&&a==null)throw S.exception('Dictionary key cannot be null');
            const k=key(a),entry=x.map.get(k);
            switch(name){
                case 'ContainsKey':case 'Contains':return +!!entry;
                case 'ContainsValue':return +Array.from(x.map.values()).some(item=>equal(item.Value,a));
                case 'get_Item':
                    if(!entry)throw S.exception('Key not present in dictionary');
                    return copy(entry.Value);
                case 'Remove':
                    if(!entry)return 0;
                    if(b?.$ref)S.write(b,entry.Value);
                    x.map.delete(k);modified(x);return 1;
                case 'TryGetValue':S.write(b,entry?(x.isSet?entry.Key:entry.Value):defaultValue);return +!!entry;
                case 'TryAdd':case 'Add':case 'set_Item':
                    if(entry&&name!=='set_Item'){
                        if(x.isSet||name==='TryAdd')return 0;
                        throw S.exception('Duplicate key');
                    }
                    if(x.map.size>=1000000&&!entry)throw S.exception('Collection capacity exceeded');
                    x.map.set(k,pair(a,x.isSet?null:b));modified(x);return 1;
                case 'UnionWith':case 'ExceptWith':case 'IntersectWith':case 'SetEquals':case 'Overlaps':{
                    const incoming=new Map(items(a).map(item=>[key(item),item]));
                    if(name==='SetEquals')return +(incoming.size===x.map.size&&Array.from(x.map.keys()).every(i=>incoming.has(i)));
                    if(name==='Overlaps')return +Array.from(x.map.keys()).some(i=>incoming.has(i));
                    if(name==='UnionWith')for(const [id,item] of incoming)x.map.set(id,pair(item,null));
                    else for(const id of x.map.keys())if(incoming.has(id)===(name==='ExceptWith'))x.map.delete(id);
                    modified(x);return;
                }
            }
        }
        if(name==='Contains')return +(indexOf(items(x),a)>=0);
        if(!Array.isArray(x)){
            const values=x.values;
            if(name==='Push'||name==='Enqueue'){modified(x);values.push(copy(a));return}
            if(name==='Peek'||name==='Pop'||name==='Dequeue'||name.startsWith('Try')){
                if(!values.length){
                    if(name.startsWith('Try')){S.write(a,defaultValue);return 0}
                    throw S.exception('Collection empty');
                }
                const peek=name.endsWith('Peek');
                const value=peek?values[x.stack?values.length-1:0]:x.stack?values.pop():values.shift();
                if(!peek)modified(x);
                if(name.startsWith('Try')){S.write(a,value);return 1}
                return copy(value);
            }
        }
        const capacity=x.$capacity??x.length;
        if(name==='get_Capacity')return capacity;
        if(name==='set_Capacity'){
            if(a<x.length||a>1000000)throw S.exception('List capacity out of range');
            x.$capacity=a;return;
        }
        if(name==='TrimExcess'){if(x.length<Math.floor(capacity*.9))x.$capacity=x.length;return}
        function reserve(count){
            if(count>1000000)throw S.exception('Collection capacity exceeded');
            if(count>capacity)x.$capacity=Math.max(count,capacity?capacity*2:4);
        }
        switch(name){
            case 'get_Item':return S.at(x,a);
            case 'set_Item':S.put(x,a,b);modified(x);return;
            case 'IndexOf':return indexOf(x,a,b,c);
            case 'LastIndexOf':{
                const start=b??(x.length-1),count=c??(start+1);
                assertIndex(x,start-count+1,count);
                for(let i=start;i>start-count;i--)if(equal(x[i],a))return i;return -1;
            }
            case 'Add':reserve(x.length+1);x.push(copy(a));modified(x);return type==='System.Collections.IList'?x.length-1:undefined;
            case 'AddRange':case 'InsertRange':{
                const added=items(name==='AddRange'?a:b).map(copy),i=name==='AddRange'?x.length:a;
                assertIndex(x,i,0);
                reserve(x.length+added.length);
                for(let j=0;j<added.length;j+=2048)x.splice(i+j,0,...added.slice(j,j+2048));
                modified(x);return;
            }
            case 'Insert':assertIndex(x,a,0);reserve(x.length+1);x.splice(a,0,copy(b));modified(x);return;
            case 'Remove':{
                const index=indexOf(x,a);
                if(index<0)return 0;
                x.splice(index,1);modified(x);return 1;
            }
            case 'RemoveAt':case 'RemoveRange':assertIndex(x,a,b??1);x.splice(a,b??1);modified(x);return;
            case 'GetRange':assertIndex(x,a,b);return x.slice(a,a+b).map(copy);
            case 'Sort':case 'Reverse':{
                const range=typeof a==='number',start=range?a:0,count=range?b:x.length,fn=range?c:a;
                assertIndex(x,start,count);
                const values=x.slice(start,start+count);
                if(name==='Reverse')values.reverse();
                else values.sort(fn?(l,r)=>S.broadcast(fn,[copy(l),copy(r)]):compare);
                for(let i=0;i<count;i++)x[start+i]=values[i];
                modified(x);return;
            }
            case 'FindIndex':case 'FindLastIndex':case 'Find':case 'FindLast':case 'FindAll':
            case 'TrueForAll':case 'Exists':case 'ForEach':case 'RemoveAll':case 'ConvertAll':{
                const fn=args[args.length-1],reverse=name.startsWith('FindLast');
                const initial=args.length>1?a:reverse?x.length-1:0;
                const length=args.length>2?b:reverse?initial+1:x.length-initial;
                assertIndex(x,reverse?initial-length+1:initial,length);
                const version=x.$version,values=[];
                for(let n=0;n<length;n++){
                    const i=initial+(reverse?-n:n),item=copy(x[i]),r=S.broadcast(fn,[item]);
                    if(version!==x.$version)throw S.exception('Collection was modified during enumeration');
                    if(name==='ConvertAll')values.push(copy(r));
                    if(name==='TrueForAll'&&!r)return 0;
                    if(name==='RemoveAll'&&!r)values.push(x[i]);
                    if(!r)continue;
                    if(name==='FindIndex'||name==='FindLastIndex')return i;
                    if(name==='Find'||name==='FindLast')return item;
                    if(name==='Exists')return 1;
                    if(name==='FindAll')values.push(item);
                }
                if(name==='ForEach')return;
                if(name==='TrueForAll')return 1;
                if(name==='Exists')return 0;
                if(name==='FindAll'||name==='ConvertAll')return values;
                if(name==='RemoveAll'){
                    const count=x.length-values.length;
                    if(count){x.length=values.length;for(let i=0;i<x.length;i++)x[i]=values[i];modified(x)}
                    return count;
                }
                return name.endsWith('Index')?-1:copy(defaultValue);
            }
        }
        throw Error('Missing collection binding '+type+'.'+name);
    }
    // Preserve deferred enumeration. The source and callbacks are evaluated
    // each time a terminal operation or foreach consumes the sequence.
    function query(name,args,zero){
        const [a,b,c]=args;
        function later(fn){return {$sequence:fn}}
        const evaluate=(fn,item,i)=>S.broadcast(fn,fn.args===2?[copy(item),i]:[copy(item)]);
        switch(name){
            case 'Empty':return later(()=>[]);
            case 'Range':case 'Repeat':
                if(b<0||b>1000000||name==='Range'&&a+b-1>2147483647)throw S.exception('Sequence length out of range');
                return later(()=>Array.from({length:b},(_,i)=>name==='Range'?a+i:copy(a)));
            case 'Select':return later(()=>items(a).map((z,i)=>evaluate(b,z,i)));
            case 'Where':return later(()=>items(a).filter((z,i)=>evaluate(b,z,i)));
            case 'Distinct':return later(()=>{
                const seen=new Set();
                return items(a).filter(z=>{const k=key(z);if(seen.has(k))return false;seen.add(k);return true});
            });
            case 'Reverse':return later(()=>items(a).slice().reverse());
            case 'Concat':return later(()=>items(a).concat(items(b)));
            case 'Append':return later(()=>[...items(a),copy(b)]);
            case 'Prepend':return later(()=>[copy(b),...items(a)]);
            case 'Take':return later(()=>items(a).slice(0,Math.max(b,0)));
            case 'Skip':return later(()=>items(a).slice(Math.max(b,0)));
            case 'OrderBy':case 'OrderByDescending':return later(()=>items(a).map((item,i)=>({item,k:evaluate(b,item,i)}))
                .sort((l,r)=>(name==='OrderBy'?1:-1)*compare(l.k,r.k)).map(z=>z.item));
            case 'ToList':case 'ToArray':return items(a).map(copy);
            case 'ToHashSet':return create('HashSet',a);
        }
        const source=items(a);
        const predicate=(value,i)=>!b||evaluate(b,value,i);
        switch(name){
            case 'Any':return +(b?source.some(predicate):source.length>0);
            case 'All':return +source.every(predicate);
            case 'Count':return b?source.filter(predicate).length:source.length;
            case 'Contains':return +(indexOf(source,b)!==-1);
            case 'SequenceEqual':{const other=items(b);return +(source.length===other.length&&source.every((l,i)=>equal(l,other[i])))}
            case 'ElementAt':case 'ElementAtOrDefault':
                if(name.endsWith('OrDefault')&&(b<0||b>=source.length))return copy(zero);
                return S.at(source,b);
            case 'First':case 'FirstOrDefault':case 'Last':case 'LastOrDefault':case 'Single':case 'SingleOrDefault':{
                let found=-1;
                for(let i=0;i<source.length;i++)if(predicate(source[i],i)){
                    if(found!==-1&&name.startsWith('Single'))throw S.exception('More than one matching element');
                    found=i;
                    if(name.startsWith('First'))break;
                }
                if(found>=0)return copy(source[found]);
                if(name.endsWith('OrDefault'))return copy(zero);
                throw S.exception('No matching element');
            }
            case 'Sum':case 'Min':case 'Max':case 'Average':{
                if(!source.length&&name!=='Sum')throw S.exception('Sequence is empty');
                let total=0;
                for(let i=0;i<source.length;i++){
                    const z=b?evaluate(b,source[i],i):source[i];
                    if(name==='Sum'||name==='Average')total+=z;
                    else total=i===0?z:name==='Min'?Math.min(total,z):Math.max(total,z);
                }
                return name==='Average'?total/source.length:total;
            }
            case 'ToDictionary':{
                const result=create('Dictionary');
                source.forEach((item,i)=>{
                    const k=evaluate(b,item,i),v=c?evaluate(c,item,i):item;
                    call(prefix+'Dictionary`2','Add',result,[k,v]);
                });
                return result;
            }
        }
        throw Error('Missing sequence operation '+name);
    }
    return {call,create,items,equal,key,pool};
}
