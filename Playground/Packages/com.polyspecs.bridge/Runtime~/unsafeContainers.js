// Public UnsafeList<T> and UnsafeRingQueue<T> layouts share the same
// bounded address space as NativeArray, spans, stackalloc and stream
// records. The list header is a value. Its payload is an allocation.
function polyUnsafeContainers(S){
    const P=S.pointers,B=S.buffers;
    const ns='Unity.Collections.LowLevel.Unsafe.',list=ns+'UnsafeList`1',addressList=ns+'UnsafePtrList`1',ring=ns+'UnsafeRingQueue`1';
    const fail=(message,type='InvalidOperationException')=>{throw S.exception(message,'System.'+type)};
    const obj=(type,fields)=>({$type:type,$struct:true,...fields});
    function count(n){
        if(!Number.isSafeInteger(n)||n<0||n>1000000)fail('Invalid collection length','ArgumentOutOfRangeException');
        return n;
    }
    const length=x=>count(x.m_length??x.Length??0);
    function within(x,at,n=1){
        if(!Number.isInteger(at)||at<0||at+count(n)>length(x))
            fail('Index outside collection','IndexOutOfRangeException');
        return at;
    }
    function ceiling(n,stride){
        return 2**Math.ceil(Math.log2(Math.max(count(n),Math.floor(64/stride),1)));
    }
    const memory=(n,stride,allocator)=>P.utility('Malloc',[n*stride,16,allocator]);
    function release(x){
        if(x.nativeList)return B.dispose(x.nativeList);
        if(x.Ptr&&x.Allocator>=2)P.utility('Free',[x.Ptr,x.Allocator]);
        x.Ptr=0;x.m_length=x.m_capacity=0;
    }
    function reserve(x,n,stride){
        if(x.nativeList)return n===length(x)?B.call(nativeList,'TrimExcess',x.nativeList,[]):B.call(nativeList,'set_Capacity',x.nativeList,[n]);
        if(x.m_capacity===n)return;
        if(x.Allocator<2||!x.Allocator)fail('Cannot resize a borrowed allocation');
        const old=x.Ptr,keep=Math.min(n,length(x));
        const bytes=n?memory(n,stride,x.Allocator):0;
        try{
            if(keep)P.transfer(bytes,P.bytes(old,keep*stride),true);
            if(old)P.utility('Free',[old,x.Allocator]);
        }catch(error){
            if(bytes)P.utility('Free',[bytes,x.Allocator]);
            throw error;
        }
        x.Ptr=bytes;x.m_capacity=n;x.m_length=keep;
    }
    function resize(x,n,stride,clear=false,fixed=false){
        count(n);
        const old=length(x);
        if(x.nativeList){
            if(fixed&&n>x.m_capacity)fail('Collection capacity exceeded');
            return B.call(nativeList,'Resize',x.nativeList,[n,+clear]);
        }
        if(n>x.m_capacity){
            if(fixed)fail('Collection capacity exceeded');
            reserve(x,ceiling(n,stride),stride);
        }
        if(clear&&n>old)P.utility('MemClear',[P.add(x.Ptr,old*stride),(n-old)*stride]);
        x.m_length=n;
    }
    const index=(x,i,width)=>P.add(x.Ptr,width*within(x,i));
    function move(x,start,end,n,width){
        if(n&&start!==end)P.utility('MemMove',[P.add(x.Ptr,end*width),P.add(x.Ptr,start*width),width*n]);
    }
    function enqueue(x,op,arg,shape,zero){
        const n=length(x),stride=P.width(shape);
        if(op==='Enqueue'||op==='TryEnqueue'){
            if(n>=x.m_capacity){
                if(op==='TryEnqueue')return 0;
                fail('Queue is full');
            }
            P.store(P.add(x.Ptr,(x.head+n)%x.m_capacity*stride),shape,S.get(arg));
            x.m_length=n+1;
            return 1;
        }
        if(!n){
            if(op==='TryDequeue'){S.write(arg,zero);return 0}
            fail('Queue is empty');
        }
        const v=P.load(P.add(x.Ptr,x.head*stride),shape);
        x.head=(x.head+1)%x.m_capacity;x.m_length=n-1;
        if(op==='TryDequeue'){S.write(arg,v);return 1}
        return v;
    }
    function readOnly(p,n){
        return p?P.window(p,n,true):0;
    }
    // The UnsafeList* returned by NativeList refers to its live header.
    // Keep a stable header identity across growth. Pointers to the old
    // payload still expire when the NativeList changes its allocation.
    const headers=new WeakMap(),nativeList='Unity.Collections.NativeList`1';
    function alias(source,shape){
        const block=B.check(source);
        if(headers.has(block))return headers.get(block);
        const array={...source};
        const header={$type:list,$struct:true};
        Object.defineProperties(header,{
            nativeList:{value:array},
            Ptr:{enumerable:true,get:()=>P.utility('GetUnsafePtr',[array],shape)},
            m_length:{enumerable:true,get:()=>B.count(array),
                set:n=>B.call(nativeList,'set_Length',array,[n])},
            m_capacity:{enumerable:true,get:()=>B.check(array).capacity,
                set:n=>B.call(nativeList,'set_Capacity',array,[n])},
            Allocator:{enumerable:true,get:()=>B.check(array).allocator}
        });
        const address=P.listHeader(header,array);
        headers.set(block,address);
        return address;
    }
    function native(name,target,args,shape){
        const value=S.get(target),a=S.get(args[0]),b=S.get(args[1]);
        if(name==='GetUnsafeList'||name==='GetInternalListDataPtrUnchecked')return alias(value||a,shape);
        if(name==='AsParallelWriter')return obj(nativeList+'+ParallelWriter',{ListData:alias(value,shape)});
        const x=value?.ListData?.region?.deferredList||value||a;
        if(name==='get_Ptr'||name==='GetUnsafePtr'||name==='GetUnsafeReadOnlyPtr')
            return P.utility(name==='get_Ptr'?'GetUnsafePtr':name,[x],shape);
        if(name==='AsReadOnlySpan'||name==='AsSpan'){
            const ro=name==='AsReadOnlySpan';
            const p=P.utility(ro?'GetUnsafeReadOnlyPtr':'GetUnsafePtr',[x],shape);
            return S.memoryViews.fromPointer(ro?'System.ReadOnlySpan`1':'System.Span`1',p,B.count(x),shape);
        }
        if(name==='AddNoResize')return B.call(nativeList,name,x,[a]);
        if(name==='AddRange'||name==='AddRangeNoResize'||name==='CopyFrom'){
            const pointer=args.length===2,view=a?.$type?.includes('Span`1');
            const n=count(pointer?b:view?a.length:a?.$buffer?B.count(a):length(a));
            const p=pointer?a:view?S.memoryViews.address(a,shape):a?.$buffer?P.array(a,shape):a.Ptr;
            const source=S.memoryViews.nativeView('Unity.Collections.NativeArray`1',p,n,shape);
            return B.call(nativeList,name,x,[source]);
        }
        fail('Unknown list operation '+name,'NotSupportedException');
    }
    function call(type,name,target,args,shape,zero,header){
        const stride=P.width(shape);
        const a=S.get(args[0]),b=S.get(args[1]);
        const address=type===addressList||type.startsWith(addressList+'+');
        const item=type===list||type===ring||type===addressList;
        const receiver=target?.$ptr?P.receiver(target,header):S.get(target);
        const x=receiver?.ownerList?.value||receiver||a;
        if(name==='.ctor'||name==='Borrow'||name==='Create'||name==='CreateBorrowed'){
            const borrowed=name==='Borrow'||name==='CreateBorrowed';
            const n=count(borrowed?b:a),cap=type===ring||borrowed?n:ceiling(n,stride);
            if(borrowed&&n)P.check(a,n*stride);
            const data=borrowed?a:memory(cap,stride,b);
            const value=obj(type,{Ptr:data,m_length:borrowed&&type!==ring?n:0,m_capacity:cap,Allocator:borrowed?1:b});
            if(type===ring)value.head=0;
            if(name==='Create'||name==='CreateBorrowed'){
                // A wrapped pointer array belongs to its caller. Only its
                // separately allocated header uses Persistent storage.
                const allocator=borrowed?4:b;
                let at;
                try{
                    at=memory(1,P.width(header),allocator);
                    P.store(at,header,value);
                    return at;
                }catch(error){
                    if(at)P.utility('Free',[at,allocator]);
                    release(value);throw error;
                }
            }
            if(target?.$ref)S.write(target,value);
            else if(target?.$ptr)P.store(target,header,value);
            return value;
        }
        if(name==='Destroy'){
            const stored=P.load(a,header);
            release(stored);
            P.utility('Free',[a,stored.Allocator===1?4:stored.Allocator]);
            return;
        }
        if(name==='Dispose'){
            if(item)release(x);
            if(args.length)return S.jobs.done();
            return;
        }
        if(name==='get_IsCreated')return +!!x.Ptr;
        const n=length(x);
        switch(name){
            case 'get_IsEmpty':return +(n===0);
            case 'get_Length':return n;
            case 'get_Capacity':return x.m_capacity;
            case 'Enqueue':case 'Dequeue':case 'TryEnqueue':case 'TryDequeue':return enqueue(x,name,args[0],shape,zero);
            case 'get_Ptr':case 'GetUnsafePtr':return x.Ptr;
            case 'GetUnsafeReadOnlyPtr':return readOnly(x.Ptr,n*stride);
            case 'IndexOf':case 'Contains':{
                let found=-1;
                for(let i=0;i<n;i++)if(P.compare('===',P.load(P.add(x.Ptr,i*stride),shape),a)){
                    found=i;break;
                }
                return name==='Contains'?+(found>=0):found;
            }
            case 'get_Item':return P.load(index(x,a,stride),shape);
            case 'set_Item':return P.store(index(x,a,stride),shape,b);
            case 'ElementAt':return P.reference(index(x,a,stride),shape);
            case 'Clear':x.m_length=0;return;
            case 'Resize':case 'set_Length':return resize(x,a,stride,b===1);
            case 'TrimExcess':return reserve(x,n,stride);
            case 'set_Capacity':case 'SetCapacity':
                if(a<n)fail('Capacity below length','ArgumentOutOfRangeException');
                return reserve(x,ceiling(a,stride),stride);
            case 'Add':case 'AddReplicate':case 'AddNoResize':{
                const times=name==='AddReplicate'?count(b):1;
                resize(x,n+times,stride,false,name==='AddNoResize');
                for(let i=0;i<times;i++)P.store(P.add(x.Ptr,(n+i)*stride),shape,a);
                return;
            }
            case 'CopyFrom':case 'AddRange':case 'AddRangeNoResize':{
                const isSpan=a?.values!==undefined||a?.$type?.includes('Span`1');
                const amount=count(args.length===2?b:isSpan?a.length:length(a));
                const origin=args.length===2?a:isSpan?S.memoryViews.address(a,shape):a.Ptr;
                // Capture first. An aliased source can point into the very
                // allocation that has to grow for this operation.
                const data=amount?P.bytes(origin,stride*amount):null;
                const start=name==='CopyFrom'?0:n;
                resize(x,start+amount,stride,false,name==='AddRangeNoResize');
                if(amount)P.transfer(P.add(x.Ptr,start*stride),data,true);
                return;
            }
            case 'InsertRange':case 'InsertRangeWithBeginEnd':{
                within(x,a,0);
                const take=count(name==='InsertRange'?b:b-a);
                resize(x,n+take,stride);
                move(x,a,a+take,n-a,stride);
                return;
            }
            case 'RemoveAt':case 'RemoveAtSwapBack':case 'RemoveRange':case 'RemoveRangeSwapBack':{
                const take=name.startsWith('RemoveAt')?1:count(b);
                within(x,a,take);
                const amount=name.endsWith('SwapBack')?Math.min(take,n-a-take):n-a-take;
                move(x,n-amount,a,amount,stride);
                x.m_length=n-take;
                return;
            }
            case 'AsReadOnly':case 'AsParallelReader':
                return obj((address?addressList:list)+(name==='AsReadOnly'?'+ReadOnly':'+ParallelReader'),{Ptr:x.Ptr,Length:n});
            case 'AsParallelWriter':{
                const box={value:x};
                const address=target?.$ptr?target:P.local(S.ref(box,'value'),header);
                if(type===addressList)return obj(addressList+'+ParallelWriter',{Ptr:x.Ptr,ListData:address,ownerList:box});
                return obj(list+'+ParallelWriter',{ListData:address,ownerList:box});
            }
            case 'AsSpan':case 'AsReadOnlySpan':{
                const ro=name==='AsReadOnlySpan';
                return S.memoryViews.fromPointer(ro?'System.ReadOnlySpan`1':'System.Span`1',
                    ro?readOnly(x.Ptr,n*stride):x.Ptr,n,shape);
            }
            case 'GetEnumerator':return obj(list+'+Enumerator',{$enumerator:true,Ptr:x.Ptr,Length:n,at:-1});
            case 'Reset':x.at=-1;return;
            case 'MoveNext':return +(++x.at<n);
            case 'get_Current':return P.load(index(x,x.at,stride),shape);
        }
        fail('Unsupported collection member '+name,'NotSupportedException');
    }
    return {call,native,release,owns:type=>type===list||type===ring};
}
