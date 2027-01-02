// Main-thread Unity.Collections storage. Value copies share the same allocation,
// while the handle, offset and IsCreated state belong to each struct value.
function polyBuffers(M,S){
    const {copy}=M;
    const ns='Unity.Collections.',array=ns+'NativeArray`1',list=ns+'NativeList`1',
        slice=ns+'NativeSlice`1',reference=ns+'NativeReference`1',reader=array+'+ReadOnly';
    const bad=reason=>{throw S.exception('Unity.Collections: '+reason)};
    const length=n=>{
        if(!Number.isInteger(n)||n<0||n>1000000)bad('invalid element count '+n);
        return n;
    };
    const span=(size,start,n)=>{
        if(!Number.isInteger(start)||start<0||!Number.isInteger(n)||n<0||start+n>size)bad('range outside the collection');
    };
    function reserve(count,stride){
        const n=Math.max(count,Math.floor(64/stride),1);
        return 2**Math.ceil(Math.log2(n));
    }
    const temporary=new Set();
    // Engine C# can carry an editor safety handle next to a borrowed
    // native address. Keep the handle attached to the same allocation.
    // No numeric value is ever interpreted as a host pointer.
    let epoch=0;
    const invalid=(reason,disposed=false)=>{
        throw S.exception(reason,disposed?'System.ObjectDisposedException':'System.InvalidOperationException');
    };
    function token(temporary=false){
        return {$type:'Unity.Collections.LowLevel.Unsafe.AtomicSafetyHandle',$struct:true,
            state:{$type:'$safety',alive:true,epoch:temporary?epoch:undefined,allowed:true,secondary:0}};
    }
    function current(handle){
        const h=handle?.state,block=h?.block;
        return !!h?.alive&&!h.owner?.$dead&&(h.epoch===undefined||h.epoch===epoch)&&
            (!block||block.live&&block.generation===h.generation)&&
            (handle.version===undefined||handle.version===block?.version)&&
            (handle.secondary===undefined||handle.secondary===h.secondary);
    }
    function access(handle,write=false,deallocate=false){
        if(!current(handle))invalid('The collection or view is no longer valid',true);
        const h=handle.state;
        if(deallocate&&(h.locked||handle.secondary!==undefined))
            invalid('Cannot release a borrowed safety handle');
        if(!h.allowed||h.block?.readback||write&&(handle.readOnly||
           handle.secondary!==undefined&&!h.writeSecondary))invalid('Collection access denied');
        return h;
    }
    function safety(op,args){
        const [arg,option]=args,x=S.get(arg);
        if(op==='Create')return token();
        if(op==='GetTempMemoryHandle'||op==='GetTempUnsafePtrSliceHandle')return token(true);
        if(op==='GetAtomicSafetyHandle'){
            const block=check(x);
            const handle=x.handle||block.handle;
            if(handle)return {...handle,readOnly:handle.readOnly||x.readOnly,
                version:handle.state.block===block?x.version??handle.version:handle.version};
            const result=token(block.allocator===2);
            result.state.block=block;result.state.generation=block.generation;
            block.handle=result;
            return {...result,readOnly:x.readOnly,version:x.version};
        }
        if(op==='SetAtomicSafetyHandle'){
            const handle=S.get(option);
            if(!current(handle))invalid('Expected a live safety handle',true);
            if(!x?.block?.live)invalid('No native collection to protect',true);
            x.handle=copy(handle);
            if(arg?.$ref)S.write(arg,x);
            return;
        }
        if(op==='IsTempMemoryHandle')return x?.state?.epoch!==undefined;
        if(op==='IsDefaultValue')return !x?.state;
        if(op==='IsValidNonDefaultHandle')return current(x);
        if(op==='IsHandleValid')return !x?.state||current(x);
        if(op==='CheckExistsAndThrow'&&!x?.state)return;
        if(!current(x))invalid('The collection or view is no longer valid',true);
        const h=x.state;
        switch(op){
            case 'CheckExistsAndThrow':case 'ValidateNonDefaultHandle':return;
            case 'PrepareUndisposable':h.locked=true;return;
            case 'UseSecondaryVersion':
                x.secondary=h.secondary;
                if(arg?.$ref)S.write(arg,x);
                return;
            case 'SetAllowSecondaryVersionWriting':h.writeSecondary=!!option;return;
            case 'SetAllowReadOrWriteAccess':h.allowed=!!option;return;
            case 'GetAllowReadOrWriteAccess':return h.allowed;
            case 'CheckDeallocateAndThrow':access(x,false,true);return;
            case 'Release':access(x,false,true);h.alive=false;return;
            case 'CheckWriteAndBumpSecondaryVersion':access(x,true);h.secondary++;return;
            case 'CheckReadAndThrow':case 'CheckGetSecondaryDataPointerAndThrow':access(x);return;
            case 'CheckWriteAndThrow':access(x,true);return;
            default:invalid('Unknown collection check '+op);
        }
    }
    // For opaque records we can share typed elements without exposing any
    // representation for the embedded handles to byte-oriented operations.
    function typedSpan(target,readOnly){
        const x=copy(S.get(target));
        if(!x?.block)return {$type:readOnly?'System.ReadOnlySpan`1':'System.Span`1',
            $struct:true,values:[],first:0,length:0};
        const block=check(x,!readOnly),start=x.start||0,end=start+count(x);
        const index=key=>typeof key==='string'&&/^(0|[1-9][0-9]*)$/.test(key);
        const values=new Proxy(new Array(end),{
            get(array,key){
                if(!index(key))return array[key];
                return +key>=start&&+key<end?get(x,+key-start):undefined;
            },
            set(array,key,v){
                if(!index(key))return false;
                if(readOnly)invalid('The span is read-only');
                put(x,+key-start,v);return true;
            },
            has:(array,key)=>index(key)?+key>=start&&+key<end:key in array
        });
        return {$type:readOnly?'System.ReadOnlySpan`1':'System.Span`1',$struct:true,
            values,source:block,first:start,length:end-start};
    }
    function drop(b){
        b.free?.();b.arena?.release();b.live=false;b.data=null;b.refs=null;
        temporary.delete(b);
    }
    function endFrame(){
        for(const b of temporary)drop(b);
        epoch++;
    }
    function check(x,write=false){
        const b=x?.block;
        if(!b?.live){
            if(b?.meshStream)throw S.exception('Mesh data has been replaced','System.ObjectDisposedException');
            if(b?.spriteStream)throw S.exception('Sprite data has been replaced','System.ObjectDisposedException');
            bad('unallocated or disposed storage');
        }
        // Reallocation expires pointers to the old storage. Access via
        // the list itself now refers to the new storage.
        if(b.handle&&b.handle.state.generation!==b.generation)b.handle=null;
        if(b.handle)access(b.handle,write);
        if(x.handle)access(x.handle,write);
        if(b.readback)throw S.exception('Storage is locked by an unfinished GPU readback','System.InvalidOperationException');
        if(x.generation!==undefined&&x.generation!==b.generation)bad('stale pointer after list reallocation');
        if(x.version!==undefined&&x.version!==b.version)bad('stale view after a list resize');
        if(b.origin)S.pointers.check(b.origin,0,write);
        if(write&&x.readOnly){
            if(b.meshStream)throw S.exception('Mesh data is read-only','System.InvalidOperationException');
            if(b.spriteStream)throw S.exception('Sprite data is read-only','System.InvalidOperationException');
            bad('cannot modify a read-only view');
        }
        if(write)b.dirty=true;
        return b;
    }
    function count(x){
        if(Array.isArray(x))return x.length;
        if(x?.$type===list||x?.deferred&&S.executingJob)return check(x).data.length;
        return x?.size||0;
    }
    function make(type,capacity,allocator,zero,stride,borrowed=false){
        const arena=S.arenas?.has(allocator);
        if(allocator!==2&&allocator!==3&&allocator!==4&&!arena)bad('expected a built-in allocator or a registered arena');
        length(capacity);
        const dynamic=type===list;
        // The allocation record is a reference. Never deep-copy it when the
        // compiler copies a value, including values stored inside game structs.
        const block={$type:'$storage',live:true,zero,stride,allocator,version:0,generation:0,
            capacity:dynamic&&!borrowed?reserve(capacity,stride):capacity};
        if(arena)block.arena=S.arenas.storage(block,dynamic,borrowed);
        try{block.data=dynamic?[]:S.array(capacity,zero)}
        catch(e){block.arena?.release();throw e}
        if(allocator===2)temporary.add(block);
        return {$type:type,$struct:true,$buffer:true,block,start:0,size:dynamic?0:capacity,owns:!borrowed};
    }
    function view(type,x,start=0,n=count(x)-start){
        const block=check(x);
        span(count(x),start,n);
        return {$type:type,$struct:true,$buffer:true,block,start:x.start+start,size:n,version:block.version,
            readOnly:!!x.readOnly||type===reader||type===reference+'+ReadOnly'};
    }
    function dispose(x){
        if(!x?.block)return;
        const block=check(x);
        if(x.owns)drop(block);
        x.block=null;
    }
    function data(x,write=false){
        return Array.isArray(x)?x:check(x,write).data;
    }
    function index(x,i){
        if(!Number.isInteger(i)||i<0||i>=count(x))bad('index '+i+' outside the collection');
        return (x.start||0)+i;
    }
    function load(a,i){return a.loadItem?a.loadItem(i):copy(a[i])}
    function store(a,i,v){if(a.storeItem)a.storeItem(i,v);else a[i]=copy(v)}
    function get(x,i){return load(data(x),index(x,i))}
    function put(x,i,value){store(data(x,true),index(x,i),value)}
    function transfer(src,from,dst,to,n){
        const a=data(src),b=data(dst,true);
        span(count(src),from,n);span(count(dst),to,n);
        const i=(src.start||0)+from,j=(dst.start||0)+to;
        if(a===b&&i<j){
            for(let k=n-1;k>=0;k--)store(b,j+k,load(a,i+k));
        }else for(let k=0;k<n;k++)store(b,j+k,load(a,i+k));
    }
    function copyAll(src,dst){
        if(count(src)!==count(dst))bad('source and destination lengths differ');
        transfer(src,0,dst,0,count(src));
    }
    // A block is storage, not necessarily a sequence. NativeReference and
    // raw memory handles must not become enumerable merely by sharing it.
    function iterable(x){
        return x?.$buffer&&(x.$type===array||x.$type===reader||x.$type===list||x.$type===slice);
    }
    function toArray(x){
        if(x?.$type===array&&!x.block&&x.size===0)return [];
        const arr=new Array(count(x));
        copyAll(x,arr);
        return arr;
    }
    // A renderer consumes a snapshot. Reading line or particle positions
    // writes only the reported prefix back into the original bounded view.
    function exchange(x,read){
        check(x,true);
        const arr=toArray(x),written=read(arr);
        transfer(arr,0,x,0,written);
        return written;
    }
    function equal(a,b){
        if(a===b)return true;
        if(a?.$i64||b?.$i64)return !!(a?.$i64&&b?.$i64&&a.lo===b.lo&&a.hi===b.hi);
        if(a?.$fixed&&b?.$fixed)return equal(a.values,b.values);
        if(typeof a==='number')return Number.isNaN(a)&&Number.isNaN(b);
        if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
        const keys=Object.keys(a);
        return keys.length===Object.keys(b).length&&keys.every(k=>equal(a[k],b[k]));
    }
    function same(a,b){
        if(!a||!b||a.$type!==b.$type)return false;
        if(a.$type===reference)return equal(get(a,0),get(b,0));
        if(a.block?.origin&&b.block?.origin){
            const lhs=S.pointers.add(a.block.origin,a.start*a.block.stride);
            const rhs=S.pointers.add(b.block.origin,b.start*b.block.stride);
            return S.pointers.compare('===',lhs,rhs)&&a.block.stride===b.block.stride&&count(a)===count(b);
        }
        return a.block===b.block&&(a.start||0)===(b.start||0)&&count(a)===count(b);
    }
    // ElementAt returns a reference, not a copied element. Keep the
    // generation with the reference so dereferencing it performs the same
    // liveness check as a NativeList pointer, including after a rewind.
    function atRef(x,i){
        const block=check(x,true),at=index(x,i);
        if(block.refs?.generation!==block.generation){
            const value={...x,generation:block.generation};
            const data=new Proxy(block.data,{
                get(t,k){check(value);return t[k]},
                set(t,k,v){check(value,true);t[k]=v;return true}
            });
            block.refs={generation:block.generation,data,value};
        }
        const ref=S.ref(block.refs.data,at);
        ref.nativeList=block.refs.value;
        return ref;
    }
    function setCapacity(block,capacity){
        if(block.capacity===capacity)return;
        block.arena?.resize(capacity);
        block.capacity=capacity;block.generation++;
    }
    function resize(b,n,noResize=false){
        if(length(n)>b.capacity){
            if(noResize)bad('list capacity exceeded');
            setCapacity(b,reserve(n,b.stride));
        }
        b.version++;
        const arr=b.data;
        if(n<arr.length)arr.length=n;
        else while(arr.length<n)arr.push(copy(b.zero));
    }
    function change(name,x,a,b){
        const block=check(x,true),items=block.data,n=items.length;
        switch(name){
            case 'get_Capacity':return block.capacity;
            case 'set_Capacity':case 'SetCapacity':
                if(length(a)<n)bad('capacity below length');
                setCapacity(block,reserve(a,block.stride));
                block.version++;return;
            case 'TrimExcess':setCapacity(block,n);block.version++;return;
            case 'set_Count':case 'set_Length':case 'Resize':case 'ResizeUninitialized':return resize(block,a);
            case 'Clear':return resize(block,0);
            case 'ElementAt':return atRef(x,a);
            case 'Add':case 'AddNoResize':case 'AddReplicate':{
                const take=name==='AddReplicate'?length(b):1;
                resize(block,n+take,name==='AddNoResize');
                for(let i=n;i<n+take;i++)items[i]=copy(a);
                return;
            }
            case 'AddRange':case 'AddRangeNoResize':case 'CopyFrom':{
                const at=name==='CopyFrom'?0:n,tmp=toArray(a);
                resize(block,at+tmp.length,name==='AddRangeNoResize');
                transfer(tmp,0,x,at,tmp.length);return;
            }
            case 'InsertRangeWithBeginEnd':case 'InsertRange':{
                span(n,a,0);
                const take=length(name==='InsertRange'?b:b-a);
                resize(block,n+take);
                for(let i=n-1;i>=a;i--)items[i+take]=items[i];
                for(let i=a;i<a+take;i++)items[i]=copy(block.zero);
                return;
            }
            case 'RemoveAt':case 'RemoveRange':case 'RemoveAtSwapBack':case 'RemoveRangeSwapBack':{
                const take=name.startsWith('RemoveAt')?1:b;
                span(n,a,take);
                const from=name.endsWith('SwapBack')?Math.max(a+take,n-take):a+take;
                for(let i=from;i<n;i++)items[a+i-from]=items[i];
                return resize(block,n-take);
            }
        }
        bad('unsupported list operation '+name);
    }

    function construct(type,args,zero,stride,first){
        const [a,b,c]=args;
        if(type===slice)return view(type,a,b,c);
        if(type===list)return make(type,args.length===2?a:1,args.length===2?b:a,zero,stride);
        if(type===reference){
            const empty=first===ns+'AllocatorManager+AllocatorHandle';
            const value=make(type,1,empty?a:b,zero,stride);
            if(!empty)put(value,0,a);
            return value;
        }
        const source=typeof a!=='number';
        if(source&&a==null)bad('missing source array');
        const out=make(array,source?count(a):a,b,zero,stride);
        if(source)copyAll(a,out);
        return out;
    }
    function extensions(name,a,b){
        if(name==='CopyFrom')return copyAll(b,a);
        const n=count(a);
        if(name==='ArraysEqual'){
            if(n!==count(b))return 0;
            for(let i=0;i<n;i++)if(!equal(get(a,i),get(b,i)))return 0;
            return 1;
        }
        for(let i=0;i<n;i++)if(equal(get(a,i),b))return name==='Contains'?1:i;
        return name==='Contains'?0:-1;
    }
    // AllocatorHandle is a packed uint. ldflda must still be able to
    // write one of its public ushort fields without losing the other.
    function half(target,shift){
        return S.ref({get word(){return (S.get(target)>>>shift)&65535},
            set word(v){S.write(target,(S.get(target)&~(65535<<shift))|((v&65535)<<shift))}},'word');
    }
    function call(type,name,target,args,zero,stride,first){
        const x=S.get(target);
        const a=S.get(args[0]),b=S.get(args[1]),c=S.get(args[2]);
        if(type===ns+'AllocatorManager+AllocatorHandle'){
            const id=x&65535,l=a&65535,r=b&65535;
            switch(name){
                case 'op_Implicit':return l;
                case 'get_IsCustomAllocator':return +(id>=64);
                case 'get_IsAutoDispose':return +!!S.arenas?.automatic(id);
                case 'get_Function':return null;
                case 'get_Value':case 'GetHashCode':return id;
                case 'get_Handle':case 'get_ToAllocator':return x|0;
                case 'set_Handle':return S.write(target,a);
                case 'EqualsAllocator':return +(x===a);
                case 'Equals':return +(Number.isInteger(a)&&id===l);
                case 'CompareTo':return id-l;
                case 'op_Equality':return +(l===r);
                case 'op_Inequality':return +(l!==r);
                case 'op_LessThan':return +(l<r);
                case 'op_GreaterThan':return +(l>r);
                case 'op_LessThanOrEqual':return +(l<=r);
                case 'op_GreaterThanOrEqual':return +(l>=r);
                default:throw S.exception('Unsupported allocator operation '+name,'System.NotSupportedException');
            }
        }
        if(name==='.ctor'){
            const value=type.endsWith('+Enumerator')?{$type:type,$struct:true,$enumerator:true,items:copy(a),index:-1}:
                construct(type,args.map(S.get),zero,stride,first);
            if(target?.$ref)S.write(target,value);
            return value;
        }
        if(type.endsWith('Extensions')){
            if(name==='Slice')return view(slice,a,b,c);
            return extensions(name,a,b);
        }
        if(name==='op_Implicit')return view(type===list?array:type===reference?reference+'+ReadOnly':slice,a);
        if(name==='op_Equality'||name==='op_Inequality')return +(same(a,b)===(name==='op_Equality'));
        if(name==='Copy'){
            if(type===reference)return copyAll(b,a); // NativeReference.Copy takes destination first.
            if(args.length===2)return copyAll(a,b);
            if(args.length===3)return transfer(a,0,b,0,c);
            return transfer(a,b,c,args[3],args[4]);
        }
        switch(name){
            case 'Equals':return +same(x,a);
            case 'Dispose':if(!x?.$enumerator)dispose(x);return;
            case 'get_IsCreated':return +!!x?.block;
            case 'get_IsEmpty':return +(!x?.block||count(x)===0);
            case 'get_Count':case 'get_Length':return count(x);
            case 'get_Stride':return x?.block?.stride||0;
            case 'get_Item':return get(x,a);
            case 'set_Item':return put(x,a,b);
            case 'get_Value':return get(x,0);
            case 'set_Value':return put(x,0,a);
            case 'GetSubArray':return view(array,x,a,b);
            case 'AsParallelReader':case 'AsReadOnly':return view(type===reference?reference+'+ReadOnly':reader,x);
            case 'AsDeferredJobArray':
                // Defer the storage and length lookup until the job runs.
                // A producer may reallocate the list before its dependency completes.
                return {$type:array,$struct:true,$buffer:true,block:check(x),start:0,size:0,deferred:true};
            case 'AsArray':return view(array,x);
            case 'ToArray':{
                if(type!==list)return toArray(x);
                const block=check(x);
                const result=make(array,count(x),a,block.zero,block.stride);
                copyAll(x,result);return result;
            }
            case 'CopyFrom':return type===list?change(name,x,a):copyAll(a,x);
            case 'CopyTo':return copyAll(x,a);
            case 'GetEnumerator':{
                const items=type===list?view(array,x):copy(x);
                return {$type:items.$type+'+Enumerator',$struct:true,$enumerator:true,items,index:-1};
            }
            case 'MoveNext':
                if(!x.items.block&&!x.items.size)return 0;
                check(x.items);return +(++x.index<count(x.items));
            case 'get_Current':return get(x.items,x.index);
            case 'Reset':x.index=-1;return;
        }
        if(type===list)return change(name,x,a,b);
        bad(type+'.'+name);
    }
    // Job views borrow data for one Execute sequence. Invalidate captured
    // copies on return instead of letting a job escape its storage lifetime.
    function borrow(data,stride){
        const block={$type:'$storage',data,live:true,stride,version:0};
        return {$type:array,$struct:true,$buffer:true,block,start:0,size:data.length,version:0};
    }
    // The scalar job compiler consumes the value's numeric fields before
    // the next write. A record reference may never escape into user code.
    // Keep the usual liveness, offset, GPU lock and bounds checks.
    function numeric(x,i){
        // NativeArray and NativeSlice are the only admitted argument
        // types here. Neither can resize. A deferred NativeList view
        // must still resolve its length when the job starts.
        const a=check(x).data,n=x.deferred&&S.executingJob?a.length:x.size;
        if((i|0)!==i||i<0||i>=n)bad('index '+i+' outside the collection');
        const at=(x.start||0)+i;
        return a.loadItem?a.loadItem(at):a[at];
    }
    function writeNumeric(x,i,value){
        // The job compiler emits scalars and new object literals here.
        // Never accept a borrowed struct or an arbitrary managed reference.
        const a=check(x,true).data,n=x.deferred&&S.executingJob?a.length:x.size;
        if((i|0)!==i||i<0||i>=n)bad('index '+i+' outside the collection');
        const at=(x.start||0)+i;
        if(a.storeItem)a.storeItem(at,value);
        else a[at]=value;
    }
    // Tilemap and physics collection values own the same kind of allocation
    // as NativeArray. The struct is copied, never the allocation it points at.
    function fromValues(type,n,allocator,zero,stride,values){
        if(values&&values.length!==n)bad('result length changed during allocation');
        const x=make(type,n,allocator,zero,stride);
        try{
            if(values)for(let i=0;i<n;i++)put(x,i,values[i]);
            return x;
        }catch(e){dispose(x);throw e}
    }
    function fixed(type,name,x,a,b){
        switch(name){
            case 'Dispose':return dispose(x);
            case 'get_Length':return x.block?(check(x),count(x)):0;
            case 'get_Item':return get(x,a);
            case 'set_Item':return put(x,a,b);
            case 'GetEnumerator':{
                const storage=copy(x),it={$enumerator:true,index:-1,strict:true};
                it.$hostNext=()=>{
                    check(storage);
                    if(++it.index>=count(storage)){delete it.current;return false}
                    it.current=get(storage,it.index);return true;
                };
                return it;
            }
        }
        throw Error(type+'.'+name);
    }
    return {half,safety,iterable,typedSpan,fromValues,fixed,call,equal,dispose,endFrame,toArray,exchange,borrow,make,check,get,put,count,length,numeric,writeNumeric};
}
