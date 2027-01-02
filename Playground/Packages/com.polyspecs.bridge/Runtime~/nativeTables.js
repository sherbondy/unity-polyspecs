// Bounded, single-threaded counterparts for Unity.Collections hash containers
// and queues. An allocation is a reference, handles and elements are values.
// NativeArray results are independent allocations. A reader shares its owner.
function polyNativeTables(M,S){
    const B=S.buffers,{copy}=M;
    const ns='Unity.Collections.',queue=ns+'NativeQueue`1',ring=ns+'NativeRingQueue`1',
        array=ns+'NativeArray`1',arrays=ns+'NativeKeyValueArrays`2',
        iterator=ns+'NativeParallelMultiHashMapIterator`1',
        pair=ns+'KVPair`2',parallelPair=ns+'LowLevel.Unsafe.KeyValue`2';
    const bad=why=>{throw S.exception('Unity.Collections: '+why)};
    const ceiling=n=>2**Math.ceil(Math.log2(Math.max(n,256)));
    const allocation=(n,alloc,zero,stride)=>B.make(array,n,alloc,zero,stride);
    const value=(type,fields)=>({$type:type,$struct:true,...fields});
    function paired(n,allocator,key,keySize,val,valSize){
        const keys=allocation(n,allocator,key,keySize);
        try{
            const values=allocation(n,allocator,val,valSize);
            return value(arrays,{$pairs:true,Keys:keys,Values:values});
        }catch(e){B.dispose(keys);throw e}
    }
    function construct(type,args,key,keySize,keyKind,val,valSize,blockView=false){
        const [a,b]=args;
        if(type===arrays)return paired(a,b,key,keySize,val,valSize);
        const dynamic=type===queue||type===ns+'UnsafeQueue`1';
        const isQueue=dynamic||type===ring;
        const limit=dynamic?1000000:B.length(a);
        const out=B.make(type,0,dynamic?a:b,key,keySize);
        const block=out.block,parallel=type.includes('Parallel'),multi=type.includes('MultiHash');
        block.capacity=isQueue||parallel?limit:ceiling(limit);
        // The block already participates in the frame-scoped allocator used
        // for arrays. Disposal drops all entries, including their key tokens.
        block.data=isQueue?{queue:true,head:0,base:0,items:[],page:blockView?Math.max(1,Math.floor(16368/keySize)):0}:
            {parallel,multi,set:type.includes('HashSet'),keyKind,val,valSize,
                keys:keyKind?.custom?S.comparisons.index(keyKind.custom,null):null,
                index:new Map(),entries:[],free:[],size:0,revision:0};
        try{block.arena?.table(dynamic)}
        catch(e){B.dispose(out);throw e}
        return out;
    }
    function dispose(x){
        if(x?.$pairs){
            if(x.Keys)B.dispose(x.Keys);
            if(x.Values)B.dispose(x.Values);
        }else B.dispose(x);
    }
    function count(t){return t.queue?t.items.length-t.head:t.size}
    function handle(type,x,readOnly){
        // UnsafeHashMap and UnsafeHashSet carry their count by value.
        // Their entry storage stays aliased, including non-structural writes.
        const header=readOnly&&x.$type.startsWith(ns+'LowLevel.Unsafe.UnsafeHash');
        return value(type,{$buffer:true,block:x.block,readOnly,writer:!readOnly,
            header:header?{count:count(x.block.data),generation:x.block.generation}:undefined,
            version:readOnly&&x.block.data.queue&&x.$type===queue?x.block.version:undefined});
    }
    function keyValue(x,kind){
        if(kind==='System.UInt32'||kind==='UInt32')return x>>>0;
        if(kind==='System.Int32'||kind==='Int32')return x|0;
        if(kind==='System.Single'||kind==='Single')return Math.fround(x);
        return x;
    }
    // All keys in one container have one declared layout. Use actual numeric
    // fields and unambiguous separators, so concatenation or object identity
    // cannot merge (1,23) and (12,3). Signed zero compares equal.
    function token(t,x){
        if(t.keys)return t.keys.locate(x,false);
        if(typeof x==='number')return keyValue(x,t.keyKind);
        if(x?.$i64)return 'i64:'+x.hi+','+x.lo;
        if(x?.$fixed&&x.text)return x.values.join(',');
        if(!x||typeof x!=='object')bad('invalid native key');
        const fields=[];
        function gather(v){
            if(typeof v==='number'){fields.push(v);return}
            if(!v||typeof v!=='object')bad('non-numeric key field');
            for(const k of Object.keys(v).sort())if(k[0]!=='$')gather(v[k]);
        }
        gather(x);
        return fields.join(',');
    }
    function same(a,b,kind){
        return kind?.custom?S.comparisons.equal(kind.custom,null,a,b):B.equal(a,b);
    }
    const item=(t,key)=>t.entries[t.index.get(token(t,key))];
    function resize(b,n){
        const t=b.data;
        B.length(n);
        if(t.parallel&&n<b.capacity)bad('parallel capacity cannot shrink');
        if(b.capacity!==Math.max(n,t.size)){
            b.arena?.capacity(Math.max(n,t.size));b.generation++;
        }
        b.capacity=Math.max(n,t.size);
        b.version++;
    }
    function insert(x,key,val,action){
        const b=B.check(x,true),t=b.data;
        let id=token(t,key);
        const prev=t.index.get(id);
        if(!t.multi&&prev!==undefined){
            if(action==='set_Item'){t.entries[prev].value=copy(val);return}
            if(!t.set&&action==='Add')bad('key already present');
            return 0;
        }
        if(t.size>=1000000)bad('entry limit exceeded');
        if(t.size===b.capacity){
            if(x.writer)bad('reserve capacity before scheduling a parallel writer');
            const next=t.parallel?Math.max(1,b.capacity*2):ceiling(b.capacity+256);
            b.arena?.capacity(next);
            b.generation++;b.capacity=next;
        }
        if(t.keys&&id===null)id=t.keys.locate(key,true);
        const slot=t.free.length?t.free.pop():t.entries.length;
        t.entries[slot]={key:copy(keyValue(key,t.keyKind)),value:copy(val),id,slot,
            next:prev??-1,revision:++t.revision};
        t.index.set(id,slot);
        t.size++;b.version++;
        return 1;
    }
    function find(b,iter){
        const entry=b.data.entries[iter.slot];
        return iter.block===b&&entry&&entry.revision===iter.revision?entry:null;
    }
    function remove(x,key,which=null,filter=false,kind=null){
        const b=B.check(x,true),t=b.data,id=token(t,key);
        if(which&&!filter&&!find(b,which))bad('invalid multimap iterator');
        let prior=null,n=0;
        for(let e=t.entries[t.index.get(id)];e;e=t.entries[e.next]){
            if(filter?!same(e.value,which,kind):which&&e.slot!==which.slot){prior=e;continue}
            if(prior)prior.next=e.next;
            else if(e.next>=0)t.index.set(id,e.next);
            else{t.index.delete(id);t.keys?.remove(id)}
            t.entries[e.slot]=null;
            t.free.push(e.slot);
            t.size--;n++;
        }
        if(n)b.version++;
        return n;
    }
    function clear(x){
        const b=B.check(x,true),t=b.data;
        if(t.queue){
            b.arena?.clear();
            t.items.length=t.head=t.base=0;
        }else{
            t.index.clear();t.keys?.clear();
            t.entries.length=t.free.length=t.size=0;
        }
        b.version++;
    }
    function snapshot(b,mode,alloc){
        const t=b.data,n=count(t);
        const both=mode==='GetKeyValueArrays',onlyValues=mode==='GetValueArray';
        const out=both?paired(n,alloc,b.zero,b.stride,t.val,t.valSize):
            allocation(n,alloc,onlyValues?t.val:b.zero,onlyValues?t.valSize:b.stride);
        if(t.queue){
            for(let j=0;j<n;j++)B.put(out,j,t.items[t.head+j]);
        }else{
            let j=0;
            for(const e of t.entries)if(e){
                if(both){
                    B.put(out.Keys,j,e.key);B.put(out.Values,j,e.value);
                }else B.put(out,j,onlyValues?e.value:e.key);
                j++;
            }
        }
        return out;
    }
    const first=t=>t.page?t.base:t.head;
    function line(x,name,a){
        const b=B.check(x,name!=='Peek'&&name!=='get_Item'),t=b.data,n=count(t);
        if(name==='Peek'||name==='get_Item'){
            const i=name==='Peek'?0:a;
            const start=name==='Peek'?t.head:first(t);
            if(!Number.isInteger(i)||i<0||start+i>=t.items.length)bad('no item at queue position '+i);
            return copy(t.items[start+i]);
        }
        if(name==='Enqueue'||name==='TryEnqueue'){
            if(n>=b.capacity){
                if(name==='TryEnqueue')return 0;
                bad('queue capacity exceeded');
            }
            b.arena?.push();
            t.items.push(copy(a));b.version++;
            return 1;
        }
        if(!n){
            if(name==='TryDequeue'){S.write(a,copy(b.zero));return 0}
            bad('empty queue');
        }
        const result=t.items[t.head];
        if(!t.page)t.items[t.head]=null;
        t.head++;
        b.arena?.pop(t.head===t.items.length);
        if(t.head===t.items.length){t.items.length=t.head=t.base=0}
        else if(t.page&&t.head-t.base===t.page){
            // Release a completed page. Until then the 2.5.7 read-only
            // indexer and enumerator still expose its earlier entries.
            t.items.fill(null,t.base,t.head);
            t.base=t.head;
            if(t.base*2>=t.items.length){
                t.items=t.items.slice(t.base);
                t.head=t.base=0;
            }
        }else if(!t.page&&t.head>128&&t.head*2>=t.items.length){t.items=t.items.slice(t.head);t.head=0}
        b.version++;
        if(name==='TryDequeue'){S.write(a,result);return 1}
        return result;
    }
    function cursor(type,x,key,filtered=false){
        const b=B.check(x),t=b.data;
        const suffix=t.multi&&!filtered?'+KeyValueEnumerator':'+Enumerator';
        return value(type.split('+')[0]+suffix,{$enumerator:true,block:b,version:b.version,readOnly:x.readOnly,
            filtered,first:filtered?t.index.get(token(t,key))??-1:0,slot:-1,ended:false});
    }
    function enumerate(x,name){
        const b=B.check(x),t=b.data;
        if(name==='GetEnumerator')return copy(x);
        if(name==='Reset'){x.slot=-1;x.ended=false;return}
        if(name==='MoveNext'){
            if(x.ended)return 0;
            let i=x.slot;
            if(x.filtered)i=i<0?x.first:t.entries[i].next;
            else if(t.queue)i=i+1<t.items.length-first(t)?i+1:-1;
            else {
                while(++i<t.entries.length&&!t.entries[i]){}
                if(i>=t.entries.length)i=-1;
            }
            x.slot=i;x.ended=i<0;
            return +!x.ended;
        }
        if(x.slot<0)bad('enumerator has no current item');
        if(t.queue)return copy(t.items[first(t)+x.slot]);
        const e=t.entries[x.slot];
        if(x.filtered)return copy(e.value);
        if(t.set)return copy(e.key);
        return value(t.parallel?parallelPair:pair,
            {block:b,slot:e.slot,revision:e.revision,readOnly:x.readOnly});
    }
    function pairCall(x,name,args){
        if(name==='get_Null')return value(pair,{block:null,slot:-1});
        const b=x?.block,entry=b&&find(B.check(x),x);
        if(name==='GetKeyValue'){
            S.write(args[0],entry?entry.key:b?.zero??0);
            S.write(args[1],entry?entry.value:b?.data.val??0);
            return +!!entry;
        }
        if(!entry)bad('no current pair');
        if(name==='get_Key')return copy(entry.key);
        if(name==='get_Value'){
            if(x.readOnly)return S.ref([copy(entry.value)],0);
            const generation=b.generation;
            const live=()=>{
                if(B.check(x).generation!==generation||find(b,x)!==entry)bad('stale table entry');
                return entry;
            };
            return S.ref({get value(){return live().value},set value(v){live().value=v}},'value');
        }
        bad('unknown pair operation');
    }
    function lookup(x,key,output,it,first){
        const b=B.check(x),t=b.data;
        let entry;
        if(first)entry=item(t,key);
        else {
            const cur=S.get(it);
            if(!cur||cur.block!==b)bad('iterator belongs to another allocation');
            entry=t.entries[cur.next];
        }
        S.write(output,entry?entry.value:t.val);
        S.write(it,value(iterator,{block:b,slot:entry?.slot??-1,revision:entry?.revision??0,next:entry?.next??-1}));
        return +!!entry;
    }
    // Intersection uses tokens from the destination, so custom equality
    // and collisions work across arrays, lists and the four set families.
    function setOperation(name,args,shape){
        const [x,y]=args.map(S.get),t=B.check(x,true).data;
        const incoming=y?.block?.data?.set?B.check(y).data:null;
        if(incoming===t){
            if(name==='ExceptWith')clear(x);
            return;
        }
        const common=name==='IntersectWith'?new Set():null;
        function visit(key){
            if(common){
                const id=token(t,key);
                if(t.index.has(id))common.add(id);
            }else if(name==='UnionWith')insert(x,key,0,'Add');
            else if(name==='ExceptWith')remove(x,key);
            else bad('unknown set operation '+name);
        }
        if(incoming){
            for(const entry of incoming.entries)if(entry)visit(entry.key);
        }else if(y?.$fixed){
            for(const key of y.values)visit(key);
        }else if(shape){
            const n=S.unsafeContainers.call(y.$type,'get_Length',y,[],shape);
            for(let i=0;i<n;i++)visit(S.unsafeContainers.call(y.$type,'get_Item',y,[i],shape));
        }else{
            const n=B.count(y);
            for(let i=0;i<n;i++)visit(B.get(y,i));
        }
        if(common)for(const entry of t.entries)
            if(entry&&!common.has(entry.id))remove(x,entry.key);
    }
    function compare(kind,a,b){
        if(kind?.custom)return S.comparisons.compare(kind.custom,null,a,b);
        if(kind==='System.UInt64'||kind==='System.Int64')
            return S.i64.compare(a,b,kind==='System.UInt64');
        if(a?.$fixed)return S.fixedValues.compare(a.values,b.values);
        a=keyValue(a,kind);b=keyValue(b,kind);
        if(Number.isNaN(a))return Number.isNaN(b)?0:-1;
        if(Number.isNaN(b))return 1;
        return a===b?0:a<b?-1:1;
    }
    function unique(arr,kind){
        const n=B.count(arr);
        let write=0,last;
        for(let i=0;i<n;i++){
            const v=B.get(arr,i);
            if(i!==0&&same(v,last,kind))continue;
            if(write!==i)B.put(arr,write,v);
            last=v;write++;
        }
        return write;
    }
    function call(type,name,target,args,key,keySize,keyKind,val,valSize,blockView=false){
        const x=S.get(target),[a,b,c]=args;
        if(name==='.ctor'){
            const created=construct(type,args.map(S.get),key,keySize,keyKind,val,valSize,blockView);
            if(target?.$ref)S.write(target,created);
            return created;
        }
        if(type===ns+'NativeParallelHashMapExtensions'){
            if(name==='Unique')return unique(S.get(a),key);
            if(name==='Remove'){remove(S.get(a),S.get(b),S.get(c),true,key);return}
            if(name==='GetUniqueKeyArray'){
                const keys=snapshot(B.check(S.get(a)),'GetKeyArray',S.get(b));
                try{
                    keys.block.data.sort((x,y)=>compare(key,x,y));
                    return value('System.ValueTuple`2',{Item1:keys,Item2:unique(keys,key)});
                }catch(e){B.dispose(keys);throw e}
            }
        }
        if(name==='Dispose'){
            if(!x?.$enumerator)dispose(x);
            if(args.length)return S.jobs.done();
            return;
        }
        if(type===arrays&&name==='get_Length')return B.count(x.Keys);
        if(type===pair||type===parallelPair)return pairCall(x,name,args);
        if(type===iterator&&name==='GetEntryIndex')return x.slot??-1;
        if(x?.$enumerator)return enumerate(x,name);
        if(name==='get_IsCreated')return +!!x?.block;
        if((name==='IsEmpty'||name==='get_IsEmpty')&&!x?.block)return 1;
        const block=B.check(x),t=block.data;
        if(x.header&&x.header.generation!==block.generation)bad('stale view after table reallocation');
        const n=x.header?.count??count(t);
        switch(name){
            case 'IsEmpty':case 'get_IsEmpty':return +(n===0);
            case 'Count':case 'get_Count':case 'get_Length':return n;
            case 'get_Capacity':return block.capacity;
            case 'get_ThreadIndex':case 'get_m_ThreadIndex':return 0;
            case 'set_Capacity':return resize(B.check(x,true),a);
            case 'TrimExcess':return resize(B.check(x,true),ceiling(count(t)));
            case 'Clear':return clear(x);
            case 'AsReadOnly':return handle(type+'+ReadOnly',x,true);
            case 'AsParallelWriter':return handle(type+'+ParallelWriter',x,false);
            case 'GetKeyArray':case 'GetValueArray':case 'GetKeyValueArrays':
            case 'ToNativeArray':case 'ToArray':
                if(n!==count(t))bad('reacquire the read-only view before copying a resized table');
                return snapshot(block,name,S.get(a));
            case 'GetEnumerator':return cursor(type,x);
            case 'GetValuesForKey':return cursor(type,x,S.get(a),true);
        }
        if(t.queue)return line(x,name,a);
        const k=S.get(a);
        switch(name){
            case 'Add':case 'TryAdd':case 'set_Item':
                if(x.writer&&args.length>(t.set?1:2)&&args[args.length-1]!==0)
                    bad('parallel writer index must address the single executing thread');
                return insert(x,k,t.set?0:S.get(b),name);
            case 'Contains':case 'ContainsKey':return +t.index.has(token(t,k));
            case 'get_Item':{
                const e=item(t,k);
                if(!e)bad('unknown key');
                return copy(e.value);
            }
            case 'TryGetValue':{
                const e=item(t,k);
                S.write(b,e?e.value:t.val);
                return +!!e;
            }
            case 'Remove':
                if(k?.$type===iterator){
                    const hit=find(block,k);
                    if(!hit)bad('stale entry');
                    return remove(x,hit.key,k);
                }
                return remove(x,k);
            case 'TryGetFirstValue':return lookup(x,k,b,c,true);
            case 'TryGetNextValue':return lookup(x,null,a,b,false);
            case 'CountValuesForKey':{
                let n=0;
                for(let e=item(t,k);e;e=t.entries[e.next])n++;
                return n;
            }
            case 'SetValue':{
                const hit=find(B.check(x,true),S.get(b));
                if(!hit)return 0;
                hit.value=copy(k);
                return 1;
            }
        }
        bad(type+'.'+name);
    }
    return {call,dispose,setOperation};
}
