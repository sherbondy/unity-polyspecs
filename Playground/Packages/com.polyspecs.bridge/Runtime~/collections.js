// In-memory CLR collections. Object keys retain identity. Vector and colour keys
// are canonicalized by component so a newly computed grid cell can find a record.
function polyCollections(M,S) {
    const {copy}=M;
    const prefix='System.Collections.Generic.';
    function key(a){
        if(S.ar?.records?.owns(a?.$type))return S.ar.records.key(a);
        if(a?.$box)return S.boxes.key(a);
        if(S.ar&&(a?.$type===S.ar.values.track||a?.$type===S.ar.values.saved))return a.$type+':'+S.ar.values.format(a);
        if(a?.$type==='Hash128'&&S.hashes)return 'hash128:'+S.hashes.text(a);
        if(a?.$type==='BoundsInt')return 'bounds:'+key(a.position)+'/'+key(a.size);
        if(a?.$i64)return 'long:'+a.hi+':'+a.lo;
        if(typeof a==='string')return 's:'+a;
        if(!a||typeof a!=='object'||a.$node||a.$asset||a.$type&&!a.$struct)return a;
        if(a.x!==undefined&&a.y!==undefined){
            if(a.width!==undefined)return 'r:'+a.x+','+a.y+','+a.width+','+a.height;
            return 'v:'+M.ar(a).join(',');
        }
        if(a.r!==undefined&&a.g!==undefined)return 'c:'+M.ar(a).join(',');
        if(!a.$type&&a.position?.x!==undefined&&a.rotation?.w!==undefined)
            return 'pose:'+M.ar(a.position).join(',')+'/'+M.ar(a.rotation).join(',');
        if(a.$struct){
            const keys=Object.keys(a).filter(k=>k[0]!=='$').sort();
            if(keys.every(k=>a[k]==null||typeof a[k]!=='object'))return 't:'+a.$type+':'+JSON.stringify(keys.map(k=>a[k]));
        }
        return a;
    }
    function equal(a,b){return a===b||S.isDelegate(a)&&S.isDelegate(b)&&S.equalDelegates(a,b)||S.curves&&(a?.$type==='AnimationCurve'||a?.$type==='Gradient')&&!!S.curves.call(a.$type,'Equals',a,[b])||(a?.$box||b?.$box||a?.$codec?S.boxes.equal(a,b):key(a)===key(b))}
    const pair=(k,v)=>({$type:'System.Collections.Generic.KeyValuePair`2',Key:copy(k),Value:copy(v)});
    const modified=z=>{z.$version=(z.$version||0)+1};
    function badRange(){
        throw S.exception('Collection range out of bounds','System.ArgumentOutOfRangeException');
    }
    function assertIndex(arr,start,count,offset=false){
        if(!Number.isInteger(start)||start<0||!Number.isInteger(count)||count<0)badRange();
        if(start+count>arr.length){
            if(offset)throw S.exception('Collection range out of bounds','System.ArgumentException');
            badRange();
        }
    }
    function assertBack(arr,start,count){
        if(!Number.isInteger(start)||(arr.length?start<0||start>=arr.length:start!==-1)||
           !Number.isInteger(count)||count<0||count>start+1)badRange();
    }
    function grown(capacity,required,multiple=false){
        if(required>1000000)throw S.exception('Collection capacity exceeded');
        if(required<=capacity)return capacity;
        let next=capacity?capacity*2:4;
        if(multiple)while(next<required)next*=2;
        return Math.max(next,required);
    }
    const nativeValues=x=>S.buffers?.iterable(x?.$box?x.value:x);
    const enumerable=source=>source?.$sequence||typeof source==='string'||typeof source?.stack==='boolean'||nativeValues(source);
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
        if(S.ar&&(x.$box?x.value:x)?.$type?.startsWith('Unity.XR.CoreUtils.Collections.ReadOnlyList'))
            return S.ar.lists.items(x.$box?x.value:x);
        const unboxed=x.$box?x.value:x;
        // Materialize at the consumer, while a borrowed view is live.
        // The buffer layer checks safety handles, versions and slice bounds.
        if(S.buffers?.iterable(unboxed))return S.buffers.toArray(unboxed);
        if(unboxed?.$type==='InputSystem.LowLevel.IMECompositionString')
            return (unboxed.text||'').split('').map(ch=>ch.charCodeAt(0));
        // Read-only array structs passed through IEnumerable<T> are boxed.
        if(x.$box&&Array.isArray(x.value))x=x.value;
        if(Array.isArray(x))return x;
        if(typeof x==='string')return x.split('').map(c=>c.charCodeAt(0));
        if(x.$box&&x.value?.$type==='System.ArraySegment`1')x=x.value;
        if(x.$type==='System.ArraySegment`1')return S.spans(x.$type,'ToArray',x,[]);
        if(x.$readOnly)return items(x.source);
        if(x.$view)return mapItems(x.source,x.$view);
        if(x.map instanceof Map)return mapItems(x,x.isSet?'Key':null);
        if(x.values&&Array.isArray(x.values))return x.stack?x.values.slice().reverse():x.head?x.values.slice(x.head):x.values;
        if(x.$sequence)return x.$sequence();
        throw S.exception('Expected an in-memory collection');
    }
    function token(x,value,create=false){
        if(x.$index)return x.$index.locate(value,create);
        if(S.isDelegate(value))for(const id of x.map.keys()){
            if(S.isDelegate(id)&&S.equalDelegates(id,value))return id;
        }
        return key(x.$ignoreCase&&typeof value==='string'?value.toLowerCase():value);
    }
    // Unity 6.7's Mono profile uses prime capacities and reuses the
    // most recently freed bucket slot. A JS Map alone iterates in
    // insertion order. Pay for the extra index only after a removal.
    const capacities=[3,7,11,17,23,29,37,47,59,71,89,107,131,
        163,197,239,293,353,431,521,631,761,919,1103,1327,1597,
        1931,2333,2801,3371,4049,4861,5839,7013,8419,10103,12143,14591,17519,
        21023,25229,30293,36353,43627,52361,62851,75431,90523,108631,130363,156437,187751,
        225307,270371,324449,389357,467237,560689,672827,807403,968897,1162687];
    const vacant={},mapViews=new WeakMap(),lists=new WeakSet();
    function nextCapacity(n){
        for(const capacity of capacities)if(capacity>=n)return capacity;
        // Automatic growth can request more than the public element
        // budget. The table already covers every permitted element count.
        return capacities[capacities.length-1];
    }
    function reserveMap(x,n,trim){
        const count=x.map.size;
        if(!Number.isInteger(n)||n<0||n>1000000||trim&&n<count)
            throw S.exception('Collection capacity out of range','System.ArgumentOutOfRangeException');
        if(!trim){
            if(n>x.$capacity)x.$capacity=nextCapacity(n);
            return x.$capacity;
        }
        const capacity=x.isSet&&!count?0:nextCapacity(n);
        if(!x.isSet&&capacity>=x.$capacity)return;
        if(x.$order){
            x.map=new Map(ordered(x));
            x.$order=null;
        }
        x.$capacity=capacity;
        if(x.isSet&&!count)modified(x);
    }
    function* ordered(x){
        if(!x.$order){yield* x.map;return}
        for(const id of x.$order.ids)if(id!==vacant)yield [id,x.map.get(id)];
    }
    function mapItems(x,part){
        const values=new Array(x.map.size);
        let i=0;
        if(!x.$order){
            for(const item of x.map.values())values[i++]=part?item[part]:item;
        }else for(const id of x.$order.ids){
            if(id===vacant)continue;
            const item=x.map.get(id);
            values[i++]=part?item[part]:item;
        }
        return values;
    }
    function writeEntry(x,id,item,replace=false){
        if(!replace){
            if(x.map.size>=1000000)throw S.exception('Collection capacity exceeded');
            if(x.map.size>=x.$capacity)x.$capacity=nextCapacity(x.map.size*2);
            const order=x.$order;
            if(order){
                const pos=order.free.length?order.free.pop():order.ids.length;
                order.index.set(id,pos);
                order.ids[pos]=id;
            }
        }
        x.map.set(id,item);
    }
    function erase(x,id){
        if(!x.$order){
            const ids=Array.from(x.map.keys()),index=new Map();
            for(let i=0;i<ids.length;i++)index.set(ids[i],i);
            x.$order={ids,index,free:[]};
        }
        const {index,ids,free}=x.$order,pos=index.get(id);
        ids[pos]=vacant;free.push(pos);index.delete(id);
        x.map.delete(id);
        x.$index?.remove(id);
        if(x.isSet&&!x.map.size)x.$order=null;
        modified(x);
    }
    function clearMap(x){
        x.map.clear();
        x.$index?.clear();
        x.$order=null;
        modified(x);
    }
    // HashSet<T>.CreateSetComparer uses the element comparer when both
    // sets agree, and the default T equality across unlike comparers.
    function equalSets(type,a,b){
        if(a===b)return true;
        if(a==null||b==null)return false;
        const left=a.$index?.comparer,right=b.$index?.comparer;
        if(left===right||(!left||left.$standard)&&(!right||right.$standard)){
            if(a.map.size!==b.map.size)return false;
            for(const [,entry] of ordered(b))if(!a.map.has(token(a,entry.Key)))return false;
            return true;
        }
        for(const [,entry] of ordered(b)){
            let match=false;
            for(const [,other] of ordered(a)){
                if(S.comparisons.equal(type,null,other.Key,entry.Key)){match=true;break}
            }
            if(!match)return false;
        }
        return true;
    }
    function hashSet(type,value){
        let code=0;
        if(value!=null)for(const entry of value.map.values())code^=S.comparisons.hash(type,null,entry.Key)&0x7fffffff;
        return code;
    }
    function mapCopy(kind,source,isData,keyType,comparer,input){
        const x={isSet:kind==='HashSet',map:new Map(),$capacity:0};
        if(keyType&&S.comparisons)x.$index=S.comparisons.index(keyType,comparer);
        const setCopy=x.isSet&&source?.isSet&&source.map instanceof Map&&
            (source.$index?.comparer===comparer||(!source.$index?.comparer&&!comparer));
        const counted=typeof source!=='string'&&!source?.$sequence&&typeof source?.stack!=='boolean';
        if(typeof source==='number'){
            if(source)x.$capacity=nextCapacity(source);
        }else if(setCopy){
            // Compatible sets can reuse a reasonably dense layout, free
            // slots included. Never share the buckets, tokens or values.
            const clone=!!input.length&&source.$capacity<=nextCapacity((input.length+1)*2);
            if(input.length)x.$capacity=clone?source.$capacity:nextCapacity(input.length);
            if(clone&&source.$order){
                const ids=[],index=new Map();
                for(const old of source.$order.ids){
                    if(old===vacant){ids.push(vacant);continue}
                    const value=source.map.get(old).Key,id=token(x,value,true);
                    index.set(id,ids.length);ids.push(id);x.map.set(id,pair(value,null));
                }
                x.$order={ids,index,free:source.$order.free.slice()};
                return x;
            }
        }else if(source!=null&&(x.isSet||counted&&input.length))x.$capacity=nextCapacity(counted?input.length:0);
        for(const value of input){
            const entry=x.isSet?pair(value,null):isData?pair(...value):pair(value.Key,value.Value);
            if(!x.isSet&&entry.Key==null)throw S.exception('Dictionary key cannot be null','System.ArgumentNullException');
            const k=token(x,entry.Key,true);
            if(x.map.has(k)){
                if(x.isSet)continue;
                throw S.exception('Duplicate key','System.ArgumentException');
            }
            writeEntry(x,k,entry);
        }
        if(x.isSet&&x.map.size&&!setCopy&&x.$capacity>=x.map.size*4)reserveMap(x,x.map.size,true);
        return x;
    }
    function compatibleSets(x,y){
        if(!y?.isSet||!(y.map instanceof Map))return false;
        const a=x.$index?.comparer,b=y.$index?.comparer;
        return a===b||(!a||a.$standard)&&(!b||b.$standard);
    }
    function merge(x,name,other){
        if(other==null)throw S.exception('Set is required','System.ArgumentNullException');
        const has=(set,value)=>set.map.has(token(set,value));
        if(other===x){
            if(name==='SymmetricExceptWith'||name==='ExceptWith'){
                if(x.map.size)clearMap(x);
                return;
            }
            if(name==='UnionWith'||name==='IntersectWith')return;
        }
        const compatible=compatibleSets(x,other);
        if(name==='ExceptWith'){
            // The incoming order determines which freed slot the next Add reuses.
            if(!x.map.size)return;
            for(const v of items(other)){
                const k=token(x,v);
                if(x.map.has(k))erase(x,k);
            }
            return;
        }
        if(name==='UnionWith'||name==='SymmetricExceptWith'){
            // An arbitrary enumerable can repeat keys. Unity inserts new
            // elements first, then removes marked original slots in order.
            // A compatible set is known to be unique and can toggle in place.
            const symmetric=name==='SymmetricExceptWith'&&x.map.size>0;
            const defer=symmetric&&!compatible;
            const added=defer?new Set():null,remove=defer?new Set():null;
            for(const v of items(other)){
                const k=token(x,v,true);
                if(!x.map.has(k)){
                    writeEntry(x,k,pair(v,null));modified(x);
                    if(defer)added.add(k);
                }else if(symmetric){
                    if(!defer)erase(x,k);
                    else if(!added.has(k))remove.add(k);
                }
            }
            if(remove?.size)for(const [k] of ordered(x))if(remove.has(k))erase(x,k);
            return;
        }
        if(name==='Overlaps'||name==='IsSupersetOf'){
            const any=name==='Overlaps';
            if(any&&!x.map.size)return 0;
            for(const v of items(other))if(has(x,v)===any)return +any;
            return +!any;
        }
        if(name==='IntersectWith'&&!x.map.size)return;
        if(name==='IsSubsetOf'&&!x.map.size)return 1;
        if(name==='IsProperSupersetOf'&&!x.map.size)return 0;
        const incoming=compatible?other:create('HashSet',items(other),false,x.$index?.type,x.$index?.comparer);
        const contains=(set,part)=>{
            for(const [,entry] of ordered(part))if(!has(set,entry.Key))return false;
            return true;
        };
        switch(name){
            case 'SetEquals':return +(x.map.size===incoming.map.size&&contains(x,incoming));
            case 'IsSubsetOf':return +(x.map.size<=incoming.map.size&&contains(incoming,x));
            case 'IsProperSubsetOf':return +(x.map.size<incoming.map.size&&contains(incoming,x));
            case 'IsProperSupersetOf':return +(x.map.size>incoming.map.size&&contains(x,incoming));
            case 'IntersectWith':
                for(const [k,entry] of ordered(x))if(!has(incoming,entry.Key))erase(x,k);
                return;
        }
    }
    function create(kind,source,isData=false,keyType,comparer){
        const input=source!=null&&typeof source!=='number'?items(source):[];
        if(typeof source==='number'&&(source<0||source>1000000))throw S.exception('Collection capacity out of range','System.ArgumentOutOfRangeException');
        if(kind==='List'){
            const list=input.map(copy);
            lists.add(list);
            if(typeof source==='number'&&source>0)list.$capacity=source;
            else if(input.length&&enumerable(source))list.$capacity=grown(0,input.length,true);
            return list;
        }
        if(kind==='Queue'||kind==='Stack'){
            const stack=kind==='Stack';
            // The managed constructor uses an exact allocation for an
            // ICollection<T>, and a growing builder for a plain enumerable.
            let capacity=typeof source==='number'?source:input.length;
            if(capacity&&source!=null&&typeof source!=='number'&&!isData&&
                enumerable(source)){
                capacity=4;
                while(capacity<input.length)capacity*=2;
            }
            return {stack,values:stack&&isData?input.map(copy).reverse():input.map(copy),
                head:0,$capacity:capacity};
        }
        return mapCopy(kind,source,isData,keyType,comparer,input);
    }
    // Deserialization clears the field initializer and refills that same
    // dictionary. The comparer and any aliases to the container survive.
    function restore(entries,keyType,prior){
        const x=prior?.isSet===false&&prior.map instanceof Map?prior:create('Dictionary',null,false,keyType);
        clearMap(x);
        let invalid=0;
        for(const [k,v] of entries){
            if(k==null){invalid++;continue}
            try{
                const id=token(x,k,true);
                if(x.map.has(id)){invalid++;continue}
                writeEntry(x,id,pair(k,v));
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
    // Hold on to the original IList<T>, even for explicit interface
    // implementations on subclasses of List<T>. The caller may define
    // its own search behavior, copy rules or versioned enumerator.
    function view(source,count,item,ops={}){
        if(source==null)return source;
        const has=slot=>Number.isInteger(slot)&&S.overridden(slot,source);
        const overrides=has(count)&&has(item);
        if(!overrides&&!['Contains','IndexOf','CopyTo','GetEnumerator','erased'].some(k=>has(ops[k])))return source;
        const call=(slot,...args)=>S.run(S.method(slot,source),[S.receiver(source),...args]);
        const get=has(item)?i=>copy(call(item,i)):i=>readList(source,i);
        const size=has(count)?()=>call(count):()=>source.length;
        const owner={$managedList:source,$shape:ops.shape,get,size,ops,$sequence(){
            if(has(ops.GetEnumerator))return sequence(source,ops.GetEnumerator,ops.move,ops.current).$sequence();
            const n=size(),values=[];
            if(n<0||n>1000000)throw S.exception('Collection capacity exceeded');
            for(let i=0;i<n;i++){S.step();values.push(get(i))}
            return values;
        }};
        return owner;
    }
    function readOnly(source){
        if(source==null)throw S.exception('Collection must not be null','System.ArgumentNullException');
        // Keep the protected Items property bound to the exact IList
        // supplied by the caller, including another read-only wrapper.
        return {$readOnly:true,source:source.$readOnly?source.source:source,$items:source.$managedList??source};
    }
    // IList is the erased boundary used by UI Toolkit. Preserve the source
    // object while accessing the current Count and individual items. Avoid
    // materializing all rows when a view binds only a few of them.
    const liveSources=new WeakMap();
    function indexed(x){
        if(!x||typeof x!=='object')return null;
        const ops=S.doc.types?.$listAccess?.[x.$type];
        if(!ops&&!x.$readOnly)return null;
        if(liveSources.has(x))return liveSources.get(x);
        const shape=ops?.element||x.source?.$shape||S.boxes?.elementShape(x.source);
        const invoke=(name,...args)=>Number.isInteger(ops?.[name])?
            S.run(ops[name],[S.receiver(x),...args]):
            call(name==='get_Count'?'System.Collections.ICollection':'System.Collections.IList',name,x,args);
        const missing=()=>shape?.[1]===1?S.boxes.toObject(S.boxes.fromObject(null,shape),shape):null;
        const view={
            get length(){
                const n=invoke('get_Count');
                if(!Number.isInteger(n)||n<0||n>1000000)throw S.exception('Invalid IList.Count','System.ArgumentOutOfRangeException');
                return n;
            },
            get fixed(){return !!invoke('get_IsFixedSize')},
            get readOnly(){return !!invoke('get_IsReadOnly')},
            element:shape?.[0],
            get(i,boxed=false){
                const v=invoke('get_Item',i);
                return !boxed&&v?.$box?copy(v.value):v;
            },
            set(i,v,boxed=false){invoke('set_Item',i,boxed||!shape?v:S.boxes.toObject(v,shape))},
            add(){invoke('Add',missing())},
            remove(i){invoke('RemoveAt',i)},
            clear(){invoke('Clear')}
        };
        liveSources.set(x,view);
        return view;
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
    function appendGrid(x,value,third){
        const n=x.length,capacity=x.$capacity??n;
        if(n>=1000000)throw S.exception('Collection capacity exceeded');
        if(n>=capacity)x.$capacity=capacity?capacity*2:4;
        x.push(third?{x:value.x,y:value.y,z:value.z}:{x:value.x,y:value.y});
        modified(x);
    }
    function listElement(x,i){
        if(x==null)S.nullCall();
        if(i<0||i>=x.length)throw S.exception('List index out of bounds','System.ArgumentOutOfRangeException');
        return x[i];
    }
    function readList(x,i){return copy(listElement(x,i))}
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
    // Store a queue head instead of shifting every remaining item on
    // Dequeue. Release removed references immediately. Reclaim the gap
    // geometrically so the backing array stays bounded over a long run.
    const countEnds=x=>x.values.length-(x.head||0);
    function pushEnd(x,value){
        const n=countEnds(x),capacity=x.$capacity??n;
        if(n>=1000000)throw S.exception('Collection capacity exceeded');
        if(n===capacity)x.$capacity=Math.min(1000000,x.stack?(capacity?capacity*2:4):Math.max(capacity+4,capacity*2));
        x.values.push(copy(value));
        modified(x);
    }
    function takeEnd(x,peek=false,out=null,missing=null){
        const values=x.values,head=x.head||0;
        if(values.length===head){
            if(out){S.write(out,missing);return 0}
            throw S.exception('Collection empty','System.InvalidOperationException');
        }
        const value=values[x.stack?values.length-1:head];
        if(!peek){
            if(x.stack)values.pop();
            else if(head+1===values.length){values.length=0;x.head=0}
            else{
                values[head]=null;
                x.head=head+1;
                if(x.head>=64&&x.head*2>=values.length){
                    x.values=values.slice(x.head);
                    x.head=0;
                }
            }
            modified(x);
        }
        if(out){S.write(out,value);return 1}
        return copy(value);
    }
    function trimEnds(x){
        const n=countEnds(x);
        if(n<Math.floor((x.$capacity??n)*.9)){
            x.values=x.values.slice(x.head||0);
            x.head=0;
            x.$capacity=n;
            modified(x);
        }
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
    // IDictionary exposes boxed DictionaryEntry rather than the generic
    // KeyValuePair. Preserve that distinction through IEnumerator.Current.
    const entryType='System.Collections.DictionaryEntry';
    // Keep the private layout so the same value passes through the Mono
    // property bodies when a managed framework assembly reaches them.
    const makeEntry=(_key,_value)=>({$type:entryType,$struct:true,_key,_value});
    function classic(x,name,args){
        const [key,value]=args,[keyShape,valueShape]=x.$shapes||[];
        const unpack=(v,shape)=>shape?S.boxes.fromObject(v,shape):v;
        const pack=(v,shape)=>S.boxes.toObject(v,shape);
        const convert=(a,b)=>makeEntry(pack(a,keyShape),pack(b,valueShape));
        switch(name){
            case 'GetEnumerator':{
                const values=mapItems(x).map(p=>convert(p.Key,p.Value));
                return {$enumerator:true,$type:'System.Collections.IDictionaryEnumerator',dictionary:true,
                    values,shape:[entryType,1],index:-1,version:x.$concurrent?0:x.$version||0,
                    source:x.$concurrent?null:x,objects:true,strict:true};
            }
            case 'get_Keys':case 'get_Values':{
                const keys=name==='get_Keys',view={$view:keys?'Key':'Value',source:x,$shape:keys?keyShape:valueShape};
                return x.$concurrent?readOnly(mapItems(x,view.$view).map(v=>pack(v,view.$shape))):view;
            }
            case 'Clear':return clearMap(x);
            case 'get_IsFixedSize':case 'get_IsReadOnly':return 0;
        }
        if(key==null)throw S.exception('key','System.ArgumentNullException');
        const writing=name==='Add'||name==='set_Item';
        let a,b;
        try{
            a=unpack(key,keyShape);
            if(writing){
                if(value==null&&valueShape?.[1]===1)throw S.exception('value','System.ArgumentNullException');
                b=unpack(value,valueShape);
            }
        }catch(err){
            if(err.$type!=='System.InvalidCastException')throw err;
            if(writing)throw S.exception('Incompatible dictionary element','System.ArgumentException');
            return name==='get_Item'?null:0;
        }
        const id=token(x,a,writing),entry=x.map.get(id);
        if(name==='get_Item')return entry?pack(entry.Value,valueShape):null;
        if(name==='Contains')return +!!entry;
        if(name==='Remove'){
            if(entry)erase(x,id);
            return;
        }
        if(entry&&name==='Add')throw S.exception('Duplicate key','System.ArgumentException');
        writeEntry(x,id,pair(entry?entry.Key:a,b),!!entry);modified(x);
    }
    // ConcurrentDictionary on the Lens event loop. No workers can race
    // here, but C# factories may re-enter, add a key or replace a value.
    // Re-read the map after callbacks and preserve the first stored key.
    function mapOperation(name,x,args,missing,comparison){
        const [a,b,c,d]=args,[keyType,comparer,valueType,factory]=comparison;
        function fail(message,kind='ArgumentNullException'){throw S.exception(message,'System.'+kind)}
        if(name==='.ctor'){
            const initial=comparer>=0?args.slice(0,comparer):args;
            if(initial.length>1&&initial[0]<1)fail('concurrencyLevel','ArgumentOutOfRangeException');
            if(comparer>=0&&args[comparer]==null)fail('comparer');
            const source=initial[initial.length-1];
            if(initial.length&&source==null)fail('collection');
            const map=create('Dictionary',source,false,keyType,args[comparer]);
            map.$concurrent=true;map.$shapes=comparison[4];
            return map;
        }
        if(name==='get_IsEmpty')return +(x.map.size===0);
        if(name==='get_Keys'||name==='get_Values')
            return readOnly(mapItems(x,name==='get_Keys'?'Key':'Value').map(copy));
        if(name==='TryRemove'){
            if(a==null)fail('key');
            const id=token(x,a),entry=x.map.get(id);
            if(entry)erase(x,id);
            S.write(b,entry?entry.Value:missing);
            return +!!entry;
        }
        if(a==null)fail('key');
        const same=(l,r)=>S.comparisons.equal(valueType,null,l,r);
        if(name==='TryUpdate'){
            const id=token(x,a),entry=x.map.get(id);
            if(!entry||!same(entry.Value,c))return 0;
            writeEntry(x,id,pair(entry.Key,b),true);modified(x);return 1;
        }
        if(factory&&!b)fail('valueFactory');
        const add=name==='GetOrAdd';
        if(!add&&!c)fail('updateValueFactory');
        const extra=add?args.slice(2):args.slice(3);
        for(;;){
            const old=entryFor(x,a);
            if(old&&add)return copy(old.Value);
            const value=old?S.broadcast(c,[copy(a),copy(old.Value),...extra.map(copy)]):
                factory?S.broadcast(b,[copy(a),...extra.map(copy)]):b;
            const now=entryFor(x,a);
            if(now!==old){
                if(!now||!old||!same(now.Value,old.Value))continue;
            }
            writeEntry(x,token(x,a,true),pair(now?now.Key:a,value),!!now);
            modified(x);
            return copy(value);
        }
    }
    function call(type,name,target,args,defaultValue,param,comparison){
        const keyType=comparison?.[0],cmpIndex=comparison?.[1]??-1,cmp=cmpIndex>=0?args[cmpIndex]:null;
        const same=keyType?(l,r)=>S.comparisons.equal(keyType,cmp,l,r):equal;
        const concurrent=type.startsWith('System.Collections.Concurrent.');
        let x=S.get(target);
        let [a,b]=args;
        const c=args[2],d=args[3],kind=concurrent?type.split('.').pop().split('`')[0].slice(10):type.slice(prefix.length).split('`')[0];
        const receiver=x?.$box?x.value:x;
        if(receiver?.$hierarchy)return S.hierarchy.iter(receiver,name);
        if(receiver?.$enumerator)x=receiver;
        if(type==='System.Collections.IDictionary')return classic(x,name,args);
        if(type==='System.Collections.IDictionaryEnumerator'){
            const entry=S.currentItem(x,true).value;
            return name==='get_Entry'?entry:name==='get_Key'?entry._key:entry._value;
        }
        if(type===entryType){
            if(name==='.ctor'){
                const item=makeEntry(a,b);
                if(target?.$ref)S.write(target,item);
                return item;
            }
            if(name==='Deconstruct'){S.write(a,x._key);S.write(b,x._value);return}
            const k=name.endsWith('Key')?'_key':'_value';
            if(name.startsWith('set_')){x[k]=a;return}
            return x[k]??null;
        }
        if(receiver?.$type==='System.ArraySegment`1'||receiver?.$type==='System.ArraySegment`1+Enumerator')
            return S.spans(receiver.$type,name,receiver,args,keyType);
        if(name==='get_Items'&&x?.$readOnly)return x.$items;
        if(name==='AsReadOnly'||name==='.ctor'&&type==='System.Collections.ObjectModel.ReadOnlyCollection`1'){
            const view=readOnly(name==='AsReadOnly'&&type!=='System.Array'?x:a);
            return name==='.ctor'&&x!=null?Object.assign(x,view):view;
        }
        const array=Array.isArray(x)&&S.boxes?.name(x)?.endsWith(']');
        if(type==='System.Collections.IList'){
            // An object-facing interface must convert at its boundary. A
            // List<T> always stores T even if a caller retained only IList.
            const owner=x?.$readOnly?x.source:x;
            const shape=owner?.$shape||S.boxes?.elementShape(owner);
            if(name==='get_IsReadOnly')return +!!x?.$readOnly;
            if(name==='Clear'&&array){
                for(let i=0;i<x.length;i++)x[i]=S.boxes.store(x,null);
                return;
            }
            if(name==='get_Item'){
                const value=owner?.$managedList?owner.get(a):array?S.at(owner,a):readList(owner,a);
                return S.boxes?S.boxes.toObject(value,shape):value;
            }
            if(shape&&(!x?.$readOnly||name==='Contains'||name==='IndexOf')){
                const search=name==='Contains'||name==='IndexOf'||name==='Remove';
                const write=name==='Add'||name==='Insert'||name==='set_Item';
                if((!array||name==='set_Item'||search&&name!=='Remove')&&(search||write)){
                    const second=name==='Insert'||name==='set_Item',value=second?b:a;
                    if(value==null&&shape[1]===1&&!array){
                        if(search)return name==='IndexOf'?-1:0;
                        throw S.exception('value','System.ArgumentNullException');
                    }
                    try{
                        if(search&&value==null&&shape[1]===1)return name==='IndexOf'?-1:0;
                        const v=S.boxes.fromObject(value,shape);
                        if(second)b=v;else a=v;
                    }catch(e){
                        if(e.$type!=='System.InvalidCastException')throw e;
                        if(search)return name==='IndexOf'?-1:0;
                        if(array)throw e;
                        throw S.exception('Incompatible list element','System.ArgumentException');
                    }
                }
            }
        }
        if(name==='get_IsReadOnly'||name==='get_IsFixedSize')return +(!!array||!!x?.$readOnly||x?.$view!=null);
        if(name==='get_IsSynchronized')return 0;
        if(name==='get_SyncRoot')return x.source||x;
        if((x?.$readOnly||x?.$view!=null||array)&&
            (['Add','Clear','Insert','Remove','RemoveAt'].includes(name)||name==='set_Item'&&!array))
            throw S.exception('This collection does not support the requested change','System.NotSupportedException');
        if(x?.$readOnly)x=x.source;
        if(x?.$managedList){
            if(name==='get_Item')return x.get(a);
            if(name==='get_Count')return x.size();
            const list=x.$managedList;
            const key=name==='GetEnumerator'&&type==='System.Collections.IEnumerable'?'erased':name;
            const slot=x.ops?.[key];
            if(Number.isInteger(slot)&&S.overridden(slot,list)&&
                (name!=='CopyTo'||type!=='System.Collections.ICollection'||S.boxes?.name(a)===x.$shape[0]+'[]')){
                const inputs=name==='Contains'||name==='IndexOf'?[copy(a)]:args;
                return S.run(S.method(slot,list),[S.receiver(list),...inputs]);
            }
            if(Array.isArray(list))x=list;
            else{
                const values=x.$sequence();
                if(x.$shape)values.$shape=x.$shape;
                x=values;
            }
        }
        if(concurrent&&kind==='Dictionary'&&
            (name==='.ctor'||name==='TryUpdate'||name==='TryRemove'||name==='AddOrUpdate'||name==='GetOrAdd'||
                name==='get_IsEmpty'||name==='get_Keys'||name==='get_Values'))
            return mapOperation(name,x,args,defaultValue,comparison);
        if(x?.$concurrent&&(name==='get_Keys'||name==='get_Values'))return mapOperation(name,x,args,defaultValue,[]);
        if(concurrent&&name==='get_IsEmpty')return +(countEnds(x)===0);
        if(concurrent&&name==='GetEnumerator')return {$enumerator:true,values:items(x).map(copy),index:-1,version:0};
        if(type==='System.Linq.Enumerable')return query(name,args,defaultValue,keyType,cmpIndex,cmp);
        if(kind==='HashSet'&&name==='CreateSetComparer')return {$setComparer:keyType};
        if(kind==='KeyValuePair'){
            if(name==='Deconstruct'){S.write(a,x.Key);S.write(b,x.Value);return}
            if(name==='.ctor'){const p=pair(a,b);if(target?.$ref)S.write(target,p);return p}
            return copy(name==='get_Key'?x.Key:x.Value);
        }
        if(name==='.ctor'){
            if(args.length&&cmpIndex!==0&&a==null)throw S.exception('Collection must not be null','System.ArgumentNullException');
            const collection=create(kind,cmpIndex===0?null:a,false,keyType,cmp);
            if(comparison?.[4])collection.$shapes=comparison[4];
            // A base constructor initializes the existing subclass instance.
            // Returning another Map here loses the comparer and all buckets
            // before ISerializationCallbackReceiver.OnAfterDeserialize runs.
            if(x?.$type&&S.doc.types?.$bases?.[x.$type]?.includes(type)){
                if(Array.isArray(collection)&&!Array.isArray(x))
                    throw S.exception('Expected list storage for '+x.$type,'System.InvalidOperationException');
                if(lists.has(collection))lists.add(x);
                Object.assign(x,collection);
                return x;
            }
            return collection;
        }
        // A concrete List<T>.Enumerator (and its peers) is a mutable
        // value type. Copies have independent indices. An interface
        // reference shares the one cursor stored inside its box.
        if(name==='GetEnumerator'){
            if(S.buffers?.iterable(receiver)){
                const it=S.buffers.call(receiver.$type,name,receiver,[]);
                it.shape=defaultValue?.shape;
                it.objects=type==='System.Collections.IEnumerable';
                return it;
            }
            // An IEnumerable<T> call loses the declaring collection type.
            // Queue and Stack share this storage, including the end state
            // set by Dispose. Arrays share the strict Current contract only.
            const finishOnDispose=typeof x?.stack==='boolean';
            return {$enumerator:true,$struct:defaultValue?.valueType??(type.startsWith(prefix)&&!kind.startsWith('I')),
                shape:defaultValue?.shape||x.$shape,initial:defaultValue?.initial,finishOnDispose,
                strict:finishOnDispose||array||type==='System.Array',
                values:items(x),source:x.source||x,index:-1,
                objects:type==='System.Array'||type==='System.Collections.IEnumerable',version:(x.source||x).$version||0};
        }
        if(name==='MoveNext')return S.nextItem(x);
        if(name==='get_Current')return S.currentItem(x,type==='System.Collections.IEnumerator');
        if(name==='Reset'){
            const cursor=x?.$box?x.value:x;
            if(cursor.$enumerator&&cursor.items?.$buffer){
                cursor.index=-1;delete cursor.current;return;
            }
            if(cursor.$reset>=0)return S.run(cursor.$reset,[S.receiver(x)]);
            if(cursor.$next>=0)throw S.exception('Compiled C# iterators cannot be reset','System.NotSupportedException');
            if(((x.source||x.values).$version||0)!==x.version)throw S.exception('Collection was modified during enumeration','System.InvalidOperationException');
            x.index=-1;delete x.current;return;
        }
        if(name==='Dispose'){if(x?.$enumerator)S.release(x);return}
        if(name==='get_Count')return x.map instanceof Map?x.map.size:x.$view?x.source.map.size:Array.isArray(x)?x.length:countEnds(x);
        if(name==='ToArray')return items(x).map(copy);
        if(name==='CopyTo'){
            const source=items(x),range=typeof a==='number',from=range?a:0,dst=range?b:a,at=range?c:(b??0);
            const count=range?d:x.isSet&&args.length===3?c:source.length;
            if(dst==null)throw S.exception('Destination is required','System.ArgumentNullException');
            if(at<0||from<0||count<0)throw S.exception('Negative array index or count','System.ArgumentOutOfRangeException');
            if(at+count>dst.length||!x.isSet&&from+count>source.length)
                throw S.exception('Collection range out of bounds','System.ArgumentException');
            // HashSet.CopyTo permits a count larger than the set, but
            // still validates the full destination segment.
            const n=Math.min(source.length-from,count);
            if(type==='System.Collections.ICollection'&&S.boxes&&source!==dst){
                const shape=x.$shape||S.boxes.elementShape(x);
                if(shape){
                    if(S.rectArrays&&(S.rectArrays.rank(dst)!==1||S.rectArrays.lower(dst)!==0))
                        throw S.exception('Expected a one-dimensional destination','System.ArgumentException');
                    try{
                        for(let i=0;i<n;i++){
                            const value=S.boxes.toObject(source[from+i],shape);
                            S.put(dst,at+i,S.boxes.store(dst,value));
                        }
                    }catch(e){
                        if(e.$type==='System.InvalidCastException'||e.$type==='System.ArrayTypeMismatchException')
                            throw S.exception('Incompatible destination array','System.ArgumentException');
                        throw e;
                    }
                    return;
                }
            }
            if(source===dst)source.slice(from,from+n).forEach((value,i)=>{dst[i+at]=copy(value)});
            else for(let i=0;i<n;i++)dst[at+i]=copy(source[from+i]);
            return;
        }
        if(name==='Clear'){
            if(x.map instanceof Map)return clearMap(x);
            modified(x);
            if(Array.isArray(x))x.length=0;else{x.values.length=0;x.head=0}
            return;
        }
        if(x.map instanceof Map){
            if(name==='EnsureCapacity')return reserveMap(x,a,false);
            if(name==='TrimExcess')return reserveMap(x,a??x.map.size,true);
            // ICollection<KeyValuePair<TKey,TValue>> compares both fields.
            // IDictionary.Remove(TKey) compares only the key, even if it too
            // happens to be a KeyValuePair.
            if(!x.isSet&&kind==='ICollection'&&['Add','Contains','Remove'].includes(name)){
                if(a?.Key==null)throw S.exception('Dictionary key cannot be null','System.ArgumentNullException');
                const id=token(x,a.Key,name==='Add'),entry=x.map.get(id);
                if(name==='Add'){
                    if(entry)throw S.exception('Duplicate key','System.ArgumentException');
                    writeEntry(x,id,pair(a.Key,a.Value));modified(x);return;
                }
                if(!entry||!(comparison?.[2]?S.comparisons.equal(comparison[2],null,entry.Value,a.Value):equal(entry.Value,a.Value)))return 0;
                if(name==='Remove')erase(x,id);
                return 1;
            }
            if(name==='get_Keys'||name==='get_Values'){
                const view=name==='get_Keys'?'Key':'Value';
                let views=mapViews.get(x);
                if(!views){views={};mapViews.set(x,views)}
                return views[view]||(views[view]={$view:view,source:x});
            }
            if(name==='get_Comparer')return x.$index?.comparer||S.comparisons.standard(x.$index?.type||keyType,'equality');
            if(name==='ContainsValue')return +mapItems(x,'Value').some(value=>same(value,a));
            if(name==='RemoveWhere'){
                if(!a)throw S.exception('Predicate is required','System.ArgumentNullException');
                let n=0;
                for(const [id,entry] of ordered(x))if(S.broadcast(a,[copy(entry.Key)])&&x.map.get(id)===entry){erase(x,id);n++}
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
                    writeEntry(x,k,pair(entry?entry.Key:a,x.isSet?null:b),!!entry);modified(x);return 1;
            }
        }
        if(name==='Contains'){
            if(x.$view==='Key')return +!!entryFor(x.source,a);
            return +(indexOf(items(x),a,0,undefined,same)>=0);
        }
        if(!Array.isArray(x)){
            if(name==='Push'||name==='Enqueue')return pushEnd(x,a);
            if(name==='TrimExcess')return trimEnds(x);
            if(name==='Peek'||name==='Pop'||name==='Dequeue'||name.startsWith('Try'))
                return takeEnd(x,name.endsWith('Peek'),name.startsWith('Try')?a:null,defaultValue);
        }
        const capacity=x.$capacity??x.length;
        if(name==='get_Capacity')return capacity;
        if(name==='set_Capacity'){
            if(a<x.length||a>1000000)throw S.exception('List capacity out of range','System.ArgumentOutOfRangeException');
            x.$capacity=a;return;
        }
        if(name==='TrimExcess'){if(x.length<Math.floor(capacity*.9))x.$capacity=x.length;return}
        function reserve(count,multiple=false){
            if(count>capacity)x.$capacity=grown(capacity,count,multiple);
        }
        switch(name){
            case 'get_Item':return array?S.at(x,a):readList(x,a);
            case 'set_Item':
                if(array)S.put(x,a,b);
                else{listElement(x,a);x[a]=copy(b)}
                modified(x);return;
            case 'IndexOf':return indexOf(x,a,b,c,same);
            case 'LastIndexOf':{
                const start=b??(x.length-1),count=c??(start+1);
                if(args.length===2&&b>=x.length)badRange();
                if(!x.length)return -1;
                assertBack(x,start,count);
                for(let i=start;i>start-count;i--)if(same(x[i],a))return i;return -1;
            }
            case 'Add':appendList(x,a);return type==='System.Collections.IList'?x.length-1:undefined;
            case 'AddRange':case 'InsertRange':{
                const source=name==='AddRange'?a:b,i=name==='AddRange'?x.length:a;
                if(source==null)throw S.exception('Collection is required','System.ArgumentNullException');
                assertIndex(x,i,0);
                const added=items(source).map(copy);
                reserve(x.length+added.length,!!enumerable(source));
                for(let j=0;j<added.length;j+=2048)x.splice(i+j,0,...added.slice(j,j+2048));
                modified(x);return;
            }
            case 'Insert':assertIndex(x,a,0);reserve(x.length+1);x.splice(a,0,copy(b));modified(x);return;
            case 'Remove':{
                const index=indexOf(x,a,0,x.length,same);
                if(index<0)return 0;
                x.splice(index,1);modified(x);return 1;
            }
            case 'RemoveAt':case 'RemoveRange':{
                const n=b??1;
                assertIndex(x,a,n,name==='RemoveRange');
                if(n){x.splice(a,n);modified(x)}
                return;
            }
            case 'GetRange':assertIndex(x,a,b,true);return x.slice(a,a+b).map(copy);
            case 'BinarySearch':{
                const range=args.length>2,start=range?a:0,count=range?b:x.length,item=range?c:a;
                assertIndex(x,start,count,true);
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
                assertIndex(x,start,count,true);
                if(name==='Sort'&&args.length===1&&a==null&&param==='System.Comparison`1')
                    throw S.exception('Comparison is required','System.ArgumentNullException');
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
                if(reverse)assertBack(x,initial,length);else assertIndex(x,initial,length);
                if(!fn)throw S.exception('A delegate is required','System.ArgumentNullException');
                // ForEach alone uses the list version as a fail-fast
                // enumerator. FindIndex/Exists capture their search range,
                // while Find and TrueForAll test the current list count.
                if(name==='RemoveAll'){
                    let free=0;
                    for(let i=0;i<x.length;i++){
                        if(S.broadcast(fn,[copy(x[i])]))continue;
                        if(free!==i)x[free]=x[i];
                        free++;
                    }
                    const count=x.length-free;
                    if(count>0){x.length=free;modified(x)}
                    return count;
                }
                const version=x.$version,values=[],grow=!reverse&&!name.endsWith('Index')&&name!=='Exists';
                for(let n=0;n<(grow?x.length:length);n++){
                    const i=initial+(reverse?-n:n),item=copy(x[i]),r=S.broadcast(fn,[item]);
                    if(name==='ForEach'&&version!==x.$version)
                        throw S.exception('Collection was modified during enumeration','System.InvalidOperationException');
                    if(name==='ConvertAll'){
                        if(n>=length)throw S.exception('Array bounds','System.IndexOutOfRangeException');
                        values.push(copy(r));continue;
                    }
                    if(name==='TrueForAll'&&!r)return 0;
                    if(!r)continue;
                    if(name==='FindIndex'||name==='FindLastIndex')return i;
                    if(name==='Find'||name==='FindLast')return copy(x[i]);
                    if(name==='Exists')return 1;
                    if(name==='FindAll')values.push(copy(x[i]));
                }
                if(name==='ForEach')return;
                if(name==='TrueForAll')return 1;
                if(name==='Exists')return 0;
                if(name==='FindAll'){
                    if(values.length)values.$capacity=grown(0,values.length,true);
                    return values;
                }
                if(name==='ConvertAll'){
                    values.length=x.length;
                    if(values.length!==length)values.$capacity=length;
                    return values;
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
            case 'ToList':return create('List',a,true);
            case 'ToArray':return items(a).map(copy);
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
    return {call,create,isList:x=>lists.has(x),view,indexed,restore,equalSets,hashSet,items,equal,key,pool,readOnly,tryGetValue,sequence,addList,appendList,appendGrid,readList,listElement,containsGrid,readMap,listCursor,countEnds,pushEnd,takeEnd};
}
