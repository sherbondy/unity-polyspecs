// In-memory CLR collections. Object keys retain identity. Vector and colour keys
// are canonicalized by component so a newly computed grid cell can find a record.
function polyCollections(M,S) {
    const {copy}=M;
    const prefix='System.Collections.Generic.';
    function key(a){
        if(a?.$box)return S.boxes.key(a);
        if(a?.$type==='Hash128'&&S.hashes)return 'hash128:'+S.hashes.text(a);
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
    function equal(a,b){return a===b||S.curves&&(a?.$type==='AnimationCurve'||a?.$type==='Gradient')&&!!S.curves.call(a.$type,'Equals',a,[b])||(a?.$box||b?.$box||a?.$codec?S.boxes.equal(a,b):key(a)===key(b))}
    const pair=(k,v)=>({$type:'System.Collections.Generic.KeyValuePair`2',Key:copy(k),Value:copy(v)});
    const modified=z=>{z.$version=(z.$version||0)+1};
    const assertIndex=(arr,start,count)=>{
        if(!Number.isInteger(start)||start<0||!Number.isInteger(count)||count<0||start+count>arr.length)
            throw S.exception('Collection range out of bounds');
    };
    const compare=(a,b)=>a===b?0:a==null||a<b?-1:1;
    // Use the managed enumerator only for consumers that require items.
    // Keep the original object when the receiver uses a native collection.
    function sequence(source,create,step,current){
        if(!S.overridden(create,source))return source;
        const invoke=(slot,x)=>S.run(S.method(slot,x),[S.receiver(x)]);
        return {$sequence(){
            const cursor=invoke(create,source),values=[];
            if(cursor==null)S.nullCall();
            try{
                const advance=S.overridden(step,cursor)?()=>invoke(step,cursor):()=>S.nextItem(cursor);
                const read=S.overridden(current,cursor)?()=>invoke(current,cursor):()=>S.currentItem(cursor);
                while(advance())values.push(copy(read()));
                return values;
            }finally{S.release(cursor)}
        }};
    }
    function items(x){
        if(x==null)throw S.exception('Null collection');
        // Read-only array structs passed through IEnumerable<T> are boxed.
        if(x.$box&&Array.isArray(x.value))x=x.value;
        if(Array.isArray(x))return x;
        if(typeof x==='string')return Array.from(x,c=>c.charCodeAt(0));
        if(x.$box&&x.value?.$type==='System.ArraySegment`1')x=x.value;
        if(x.$type==='System.ArraySegment`1')return S.spans(x.$type,'ToArray',x,[]);
        if(x.$readOnly)return items(x.source);
        if(x.$view)return Array.from(x.source.map.values(),entry=>entry[x.$view]);
        if(x.map instanceof Map)return Array.from(x.map.values(),entry=>x.isSet?entry.Key:entry);
        if(x.values&&Array.isArray(x.values))return x.stack?x.values.slice().reverse():x.values;
        if(x.$sequence)return x.$sequence();
        throw S.exception('Expected an in-memory collection');
    }
    function token(x,value,create=false){
        if(x.$index)return x.$index.locate(value,create);
        return key(x.$ignoreCase&&typeof value==='string'?value.toLowerCase():value);
    }
    function erase(x,id){
        x.map.delete(id);
        if(x.$index)x.$index.remove(id);
        modified(x);
    }
    function merge(x,name,other){
        if(!other)throw S.exception('Set is required','System.ArgumentNullException');
        const incoming=create('HashSet',items(other),false,x.$index?.type,x.$index?.comparer);
        const has=(set,value)=>set.map.has(token(set,value));
        const contains=(set,part)=>{
            for(const entry of part.map.values())if(!has(set,entry.Key))return false;
            return true;
        };
        switch(name){
            case 'SetEquals':return +(x.map.size===incoming.map.size&&contains(x,incoming));
            case 'IsSubsetOf':return +(x.map.size<=incoming.map.size&&contains(incoming,x));
            case 'IsProperSubsetOf':return +(x.map.size<incoming.map.size&&contains(incoming,x));
            case 'IsSupersetOf':return +(x.map.size>=incoming.map.size&&contains(x,incoming));
            case 'IsProperSupersetOf':return +(x.map.size>incoming.map.size&&contains(x,incoming));
            case 'Overlaps':
                for(const entry of incoming.map.values())if(has(x,entry.Key))return 1;
                return 0;
            case 'UnionWith':case 'SymmetricExceptWith':
                for(const entry of incoming.map.values()){
                    const k=token(x,entry.Key,true);
                    if(!x.map.has(k)){x.map.set(k,entry);modified(x)}
                    else if(name==='SymmetricExceptWith')erase(x,k);
                }
                return;
            default:
                for(const [k,entry] of x.map)if(has(incoming,entry.Key)===(name==='ExceptWith'))erase(x,k);
        }
    }
    function create(kind,source,isData=false,keyType,comparer){
        const input=source!=null&&typeof source!=='number'?items(source):[];
        if(typeof source==='number'&&(source<0||source>1000000))throw S.exception('Collection capacity out of range','System.ArgumentOutOfRangeException');
        if(kind==='List'){
            const list=input.map(copy);
            if(typeof source==='number'&&source>0)list.$capacity=source;
            return list;
        }
        if(kind==='Queue'||kind==='Stack')return {stack:kind==='Stack',values:kind==='Stack'&&isData?input.map(copy).reverse():input.map(copy)};
        const x={isSet:kind==='HashSet',map:new Map()};
        if(keyType&&S.comparisons)x.$index=S.comparisons.index(keyType,comparer);
        for(const value of input){
            const entry=x.isSet?pair(value,null):isData?pair(...value):pair(value.Key,value.Value);
            if(!x.isSet&&entry.Key==null)throw S.exception('Dictionary key cannot be null','System.ArgumentNullException');
            const k=token(x,entry.Key,true);
            if(x.map.has(k)){
                if(x.isSet)continue;
                throw S.exception('Duplicate key','System.ArgumentException');
            }
            x.map.set(k,entry);
        }
        return x;
    }
    // Deserialization clears the field initializer and refills that same
    // dictionary. The comparer and any aliases to the container survive.
    function restore(entries,keyType,prior){
        const x=prior?.isSet===false&&prior.map instanceof Map?prior:create('Dictionary',null,false,keyType);
        x.map.clear();
        x.$index?.clear();
        modified(x);
        let invalid=0;
        for(const [k,v] of entries){
            if(k==null){invalid++;continue}
            try{
                const id=token(x,k,true);
                if(x.map.has(id)){invalid++;continue}
                x.map.set(id,pair(k,v));
            }catch(error){
                if(!error?.managed)throw error;
                invalid++;
            }
        }
        if(invalid)S.adapter.log?.('Skipped '+invalid+' duplicate or invalid serialized dictionary entries');
        return x;
    }
    function indexOf(x,a,from=0,n=x.length-from,same=equal){
        assertIndex(x,from,n);
        for(let i=from;i<from+n;i++)if(same(x[i],a))return i;
        return -1;
    }
    // Use identity here even for game objects with value equality. Checked
    // release tracks only objects currently held in the inactive list.
    const pools=new Map();
    function pool(type,name,x,args,container){
        if(type==='Pool.CollectionPool`2'&&!x){
            const kind=container.slice(prefix.length).split('`')[0];
            if(!pools.has(container))pools.set(container,{$type:type,kind,free:[],max:10000,check:true,all:0});
            x=pools.get(container);
        }
        if(name==='.ctor'){
            const [create,onGet,onRelease,destroy,check]=args;
            const max=args[type==='Pool.ObjectPool`1'?6:5]??10000;
            if(!create||max<=0)throw S.exception('Invalid pool factory or maximum size');
            return {$type:type,create,onGet,onRelease,destroy,check,max,free:[],all:0};
        }
        function release(item){
            if(x.check&&x.free.includes(item))throw S.exception('Object has already been returned to the pool');
            if(x.kind)call(prefix+x.kind,'Clear',item,[]);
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
                else{item=x.kind?create(x.kind):S.broadcast(x.create,[]);x.all++}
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
    function readOnly(source){
        if(source==null)throw S.exception('Collection must not be null','System.ArgumentNullException');
        return {$readOnly:true,source:source.$readOnly?source.source:source};
    }
    // Shared by directly compiled Dictionary lookups and interface dispatch.
    // Respect the dictionary's comparer and always write the out parameter.
    function tryGetValue(x,key,result,missing){
        if(x==null)S.nullCall();
        if(!x.isSet&&key==null)throw S.exception('Dictionary key cannot be null','System.ArgumentNullException');
        const entry=x.map.get(token(x,key));
        S.write(result,entry?(x.isSet?entry.Key:entry.Value):missing);
        return +!!entry;
    }
    // A direct List<T> call has no comparer, key, interface or enumerator
    // dispatch. Share storage, ownership and version updates with IList.
    function appendList(x,value){
        const count=x.length+1,cap=x.$capacity??x.length;
        if(count>1000000)throw S.exception('Collection capacity exceeded');
        if(count>cap)x.$capacity=Math.max(count,cap?cap*2:4);
        x.push(copy(value));
        modified(x);
    }
    function addList(x,value){
        // Keep the full checks for references and read-only or fixed views.
        if(!Array.isArray(x)||x.$readOnly||x.$view!=null||S.boxes?.name(x)?.endsWith(']'))
            return call('System.Collections.Generic.List`1','Add',x,[value]);
        appendList(x,value);
    }
    // Equality for the two integer grid types is component-wise. The
    // caller supplies the declared dimension, including for default values.
    // Dictionary<TKey,TValue> has a known layout. Keep the shared token
    // path so custom equality, key identity and missing-value rules still
    // agree with calls through IDictionary or a generic interface.
    function entryFor(x,key){
        if(x==null)S.nullCall();
        if(key==null)throw S.exception('Dictionary key cannot be null','System.ArgumentNullException');
        return x.map.get(token(x,key));
    }
    function readMap(x,key){
        const entry=entryFor(x,key);
        if(!entry)throw S.exception('Key not present in dictionary','System.Collections.Generic.KeyNotFoundException');
        return copy(entry.Value);
    }
    function listCursor(x,description){
        return {$enumerator:true,$struct:true,shape:description.shape,initial:description.initial,
            finishOnDispose:false,strict:false,values:x,source:x,index:-1,objects:false,version:x.$version||0};
    }
    function containsGrid(x,point,third){
        const a=point.x,b=point.y,c=third?point.z:0;
        for(let i=0;i<x.length;i++){
            const entry=x[i];
            if(entry.x===a&&entry.y===b&&(!third||entry.z===c))return 1;
        }
        return 0;
    }
    function call(type,name,target,args,defaultValue,param,comparison){
        const keyType=comparison?.[0],cmpIndex=comparison?.[1]??-1,cmp=cmpIndex>=0?args[cmpIndex]:null;
        const same=keyType?(l,r)=>S.comparisons.equal(keyType,cmp,l,r):equal;
        const concurrent=type.startsWith('System.Collections.Concurrent.');
        let x=S.get(target);
        const [a,b,c,d]=args,kind=concurrent?type.split('.').pop().split('`')[0].slice(10):type.slice(prefix.length).split('`')[0];
        const receiver=x?.$box?x.value:x;
        if(receiver?.$enumerator)x=receiver;
        if(receiver?.$type==='System.ArraySegment`1'||receiver?.$type==='System.ArraySegment`1+Enumerator')
            return S.spans(receiver.$type,name,receiver,args,keyType);
        if(name==='AsReadOnly'||name==='.ctor'&&type==='System.Collections.ObjectModel.ReadOnlyCollection`1')
            return readOnly(name==='AsReadOnly'&&type!=='System.Array'?x:a);
        const array=Array.isArray(x)&&S.boxes?.name(x)?.endsWith(']');
        if(name==='get_IsReadOnly'||name==='get_IsFixedSize')return +(!!array||!!x?.$readOnly||x?.$view!=null);
        if(name==='get_IsSynchronized')return 0;
        if(name==='get_SyncRoot')return x.source||x;
        if((x?.$readOnly||x?.$view!=null||array)&&
            (['Add','Clear','Insert','Remove','RemoveAt'].includes(name)||name==='set_Item'&&!array))
            throw S.exception('This collection does not support the requested change','System.NotSupportedException');
        if(x?.$readOnly)x=x.source;
        if(concurrent&&name==='get_IsEmpty')return +(x.values.length===0);
        if(concurrent&&name==='GetEnumerator')return {$enumerator:true,values:items(x).map(copy),index:-1,version:0};
        if(type==='System.Linq.Enumerable')return query(name,args,defaultValue,keyType,cmpIndex,cmp);
        if(kind==='KeyValuePair'){
            if(name==='Deconstruct'){S.write(a,x.Key);S.write(b,x.Value);return}
            if(name==='.ctor'){const p=pair(a,b);if(target?.$ref)S.write(target,p);return p}
            return copy(name==='get_Key'?x.Key:x.Value);
        }
        if(name==='.ctor'){
            if(args.length&&cmpIndex!==0&&a==null)throw S.exception('Collection must not be null','System.ArgumentNullException');
            return create(kind,cmpIndex===0?null:a,false,keyType,cmp);
        }
        // A concrete List<T>.Enumerator (and its peers) is a mutable
        // value type. Copies have independent indices. An interface
        // reference shares the one cursor stored inside its box.
        if(name==='GetEnumerator'){
            // An IEnumerable<T> call loses the declaring collection type.
            // Queue and Stack share this storage, including the end state
            // set by Dispose. Arrays share the strict Current contract only.
            const finishOnDispose=typeof x?.stack==='boolean';
            return {$enumerator:true,$struct:defaultValue?.valueType??(type.startsWith(prefix)&&!kind.startsWith('I')),
                shape:defaultValue?.shape,initial:defaultValue?.initial,finishOnDispose,
                strict:finishOnDispose||array||type==='System.Array',
                values:items(x),source:x.source||x,index:-1,
                objects:type==='System.Array'||type==='System.Collections.IEnumerable',version:(x.source||x).$version||0};
        }
        if(name==='MoveNext')return S.nextItem(x);
        if(name==='get_Current')return S.currentItem(x,type==='System.Collections.IEnumerator');
        if(name==='Reset'){
            if(x.$next>=0)throw S.exception('Compiled C# iterators cannot be reset');
            if(((x.source||x.values).$version||0)!==x.version)throw S.exception('Collection was modified during enumeration','System.InvalidOperationException');
            x.index=-1;delete x.current;return;
        }
        if(name==='Dispose'){if(x?.$enumerator)S.release(x);return}
        if(name==='get_Count')return x.map instanceof Map?x.map.size:x.$view?x.source.map.size:Array.isArray(x)?x.length:x.values.length;
        if(name==='ToArray')return items(x).map(copy);
        if(name==='CopyTo'){
            const source=items(x),from=typeof a==='number'?a:0,dst=typeof a==='number'?b:a,at=(typeof a==='number'?c:b)||0,count=d??source.length;
            assertIndex(source,from,count);assertIndex(dst,at,count);
            source.slice(from,from+count).forEach((value,i)=>{dst[i+at]=copy(value)});return;
        }
        if(name==='Clear'){
            modified(x);
            if(x.map instanceof Map){x.map.clear();x.$index?.clear()}else if(Array.isArray(x))x.length=0;else x.values.length=0;
            return;
        }
        if(x.map instanceof Map){
            if(name==='get_Keys'||name==='get_Values')return {$view:name==='get_Keys'?'Key':'Value',source:x};
            if(name==='get_Comparer')return x.$index?.comparer||S.comparisons.standard(x.$index?.type||keyType,'equality');
            if(name==='ContainsValue')return +Array.from(x.map.values()).some(item=>same(item.Value,a));
            if(name==='RemoveWhere'){
                if(!a)throw S.exception('Predicate is required','System.ArgumentNullException');
                let n=0;
                for(const [id,entry] of x.map)if(S.broadcast(a,[copy(entry.Key)])){erase(x,id);n++}
                return n;
            }
            if(x.isSet&&['UnionWith','IntersectWith','ExceptWith','SymmetricExceptWith','SetEquals','Overlaps',
                'IsSubsetOf','IsProperSubsetOf','IsSupersetOf','IsProperSupersetOf'].includes(name))return merge(x,name,a);
            if(name==='TryGetValue')return tryGetValue(x,a,b,defaultValue);
            if(!x.isSet&&a==null)throw S.exception('Dictionary key cannot be null','System.ArgumentNullException');
            const adding=name==='TryAdd'||name==='Add'||name==='set_Item';
            const k=token(x,a,adding),entry=x.map.get(k);
            switch(name){
                case 'ContainsKey':case 'Contains':return +!!entry;
                case 'get_Item':
                    if(!entry)throw S.exception('Key not present in dictionary','System.Collections.Generic.KeyNotFoundException');
                    return copy(entry.Value);
                case 'Remove':
                    if(b?.$ref)S.write(b,entry?entry.Value:defaultValue);
                    if(!entry)return 0;
                    erase(x,k);return 1;
                case 'TryAdd':case 'Add':case 'set_Item':
                    if(entry&&name!=='set_Item'){
                        if(x.isSet||name==='TryAdd')return 0;
                        throw S.exception('Duplicate key','System.ArgumentException');
                    }
                    if(x.map.size>=1000000&&!entry)throw S.exception('Collection capacity exceeded');
                    x.map.set(k,pair(entry?entry.Key:a,x.isSet?null:b));modified(x);return 1;
            }
        }
        if(name==='Contains'){
            if(x.$view==='Key')return +x.source.map.has(token(x.source,a));
            return +(indexOf(items(x),a,0,undefined,same)>=0);
        }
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
            case 'IndexOf':return indexOf(x,a,b,c,same);
            case 'LastIndexOf':{
                const start=b??(x.length-1),count=c??(start+1);
                assertIndex(x,start-count+1,count);
                for(let i=start;i>start-count;i--)if(same(x[i],a))return i;return -1;
            }
            case 'Add':appendList(x,a);return type==='System.Collections.IList'?x.length-1:undefined;
            case 'AddRange':case 'InsertRange':{
                const added=items(name==='AddRange'?a:b).map(copy),i=name==='AddRange'?x.length:a;
                assertIndex(x,i,0);
                reserve(x.length+added.length);
                for(let j=0;j<added.length;j+=2048)x.splice(i+j,0,...added.slice(j,j+2048));
                modified(x);return;
            }
            case 'Insert':assertIndex(x,a,0);reserve(x.length+1);x.splice(a,0,copy(b));modified(x);return;
            case 'Remove':{
                const index=indexOf(x,a,0,x.length,same);
                if(index<0)return 0;
                x.splice(index,1);modified(x);return 1;
            }
            case 'RemoveAt':case 'RemoveRange':assertIndex(x,a,b??1);x.splice(a,b??1);modified(x);return;
            case 'GetRange':assertIndex(x,a,b);return x.slice(a,a+b).map(copy);
            case 'BinarySearch':{
                const range=args.length>2,start=range?a:0,count=range?b:x.length,item=range?c:a;
                assertIndex(x,start,count);
                let low=start,high=start+count-1;
                while(low<=high){
                    const middle=(low+high)>>>1;
                    const result=keyType?S.comparisons.compare(keyType,cmp,x[middle],item):compare(x[middle],item);
                    if(result===0)return middle;
                    if(result<0)low=middle+1;else high=middle-1;
                }
                return ~low;
            }
            case 'Sort':case 'Reverse':{
                const range=typeof a==='number',start=range?a:0,count=range?b:x.length,fn=range?c:a;
                assertIndex(x,start,count);
                if(S.ordering&&name==='Sort'){
                    const order=keyType&&(cmpIndex>=0||!fn)?(l,r)=>S.comparisons.compare(keyType,cmp,l,r):
                        fn?(l,r)=>S.broadcast(fn,[copy(l),copy(r)]):compare;
                    S.ordering.sort(x,null,start,count,order);
                    modified(x);return;
                }
                const values=x.slice(start,start+count);
                if(name==='Reverse')values.reverse();
                else if(keyType&&(cmpIndex>=0||!fn))values.sort((l,r)=>S.comparisons.compare(keyType,cmp,l,r));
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
    function query(name,args,zero,keyType,cmpIndex,cmp){
        const same=keyType?(l,r)=>S.comparisons.equal(keyType,cmp,l,r):equal;
        const [a,b,c]=args;
        function later(fn){return {$sequence:fn}}
        const evaluate=(fn,item,i)=>S.broadcast(fn,fn.args===2?[copy(item),i]:[copy(item)]);
        switch(name){
            case 'Empty':return later(()=>[]);
            case 'Range':case 'Repeat':
                if(b<0||b>1000000||name==='Range'&&a+b-1>2147483647)throw S.exception('Sequence length out of range');
                return later(()=>Array.from({length:b},(_,i)=>name==='Range'?a+i:copy(a)));
            case 'SelectMany':{
                if(a==null||b==null||args.length===3&&c==null)
                    throw S.exception('Missing sequence or selector','System.ArgumentNullException');
                return later(()=>{
                    const result=[];
                    items(a).forEach((outer,i)=>{
                        const subset=evaluate(b,outer,i);
                        if(subset==null)S.nullCall();
                        for(const inner of items(subset)){
                            S.step();
                            if(result.length>=1000000)throw S.exception('Sequence length out of range');
                            result.push(c?S.broadcast(c,[copy(outer),copy(inner)]):copy(inner));
                        }
                    });
                    return result;
                });
            }
            case 'Select':return later(()=>items(a).map((z,i)=>evaluate(b,z,i)));
            case 'Where':return later(()=>items(a).filter((z,i)=>evaluate(b,z,i)));
            case 'Distinct':return later(()=>items(create('HashSet',a,false,keyType,cmp)));
            case 'Reverse':return later(()=>items(a).slice().reverse());
            case 'Concat':return later(()=>items(a).concat(items(b)));
            case 'Append':return later(()=>[...items(a),copy(b)]);
            case 'Prepend':return later(()=>[copy(b),...items(a)]);
            case 'Take':return later(()=>items(a).slice(0,Math.max(b,0)));
            case 'Skip':return later(()=>items(a).slice(Math.max(b,0)));
            case 'OrderBy':case 'OrderByDescending':case 'ThenBy':case 'ThenByDescending':{
                if(!a||!b)throw S.exception('Expected a source and a key selector','System.ArgumentNullException');
                const next=name.startsWith('Then');
                if(next&&!a.$order)throw S.exception('An ordered sequence is required','System.ArgumentException');
                const source=next?a.$order.source:a;
                // Do not consume a previous sequence or mutate it. Each
                // enumeration evaluates each selector exactly once per item,
                // in criterion order, retaining the source order for ties.
                const entries=next?a.$order.entries.slice():[];
                const sign=name.endsWith('Descending')?-1:1;
                entries.push({select:b,compare:(l,r)=>sign*(keyType?S.comparisons.compare(keyType,cmp,l,r):compare(l,r))});
                return {$order:{source,entries},$sequence:()=>{
                    const list=items(source).map(copy);
                    const keys=entries.map(e=>list.map((item,i)=>evaluate(e.select,item,i)));
                    const order=list.map((_,i)=>i);
                    order.sort((i,j)=>{
                        for(let k=0;k<entries.length;k++){
                            const cmp=entries[k].compare(keys[k][i],keys[k][j]);
                            if(cmp)return cmp;
                        }
                        return i-j;
                    });
                    return order.map(i=>list[i]);
                }};
            }
            case 'ToList':case 'ToArray':return items(a).map(copy);
            case 'ToHashSet':return create('HashSet',a,false,keyType,cmp);
        }
        const source=items(a);
        const predicate=(value,i)=>!b||evaluate(b,value,i);
        switch(name){
            case 'Any':return +(b?source.some(predicate):source.length>0);
            case 'All':return +source.every(predicate);
            case 'Count':return b?source.filter(predicate).length:source.length;
            case 'Contains':return +(indexOf(source,b,0,source.length,same)!==-1);
            case 'SequenceEqual':{const other=items(b);return +(source.length===other.length&&source.every((l,i)=>same(l,other[i])))}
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
                const result=create('Dictionary',null,false,keyType,cmp);
                source.forEach((item,i)=>{
                    const k=evaluate(b,item,i),v=c&&cmpIndex!==2?evaluate(c,item,i):item;
                    call(prefix+'Dictionary`2','Add',result,[k,v]);
                });
                return result;
            }
        }
        throw Error('Missing sequence operation '+name);
    }
    return {call,create,restore,items,equal,key,pool,readOnly,tryGetValue,sequence,addList,containsGrid,readMap,listCursor};
}
