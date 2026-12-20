// Queries use the declared IEquatable<U> on each element of T. No boxing
// of the search value, even when T and U are different application types.
function polyCollectionOps(M,S){
    const B=S.buffers,P=S.pointers,arr='Unity.Collections.NativeArray`1';
    const bad=(message,kind='ArgumentOutOfRangeException')=>{throw S.exception(message,'System.'+kind)};
    function source(x,shape){
        if(x?.$buffer)return {n:B.count(x),at:i=>B.get(x,i)};
        if(x?.$type?.includes('Span`1')){
            const view=S.memoryViews.nativeView(arr,S.memoryViews.address(x,shape),x.length,shape);
            return {n:x.length,at:i=>B.get(view,i)};
        }
        if(!x?.$type?.includes('UnsafeList`1'))bad('Expected a native range','ArgumentException');
        const n=B.length(x.m_length??x.Length);
        if(n)P.check(x.Ptr,n*P.width(shape));
        return {n,at:i=>P.load(P.add(x.Ptr,i*P.width(shape)),shape)};
    }
    function query(name,args,shape,id){
        const pointer=args.length===3;
        const a=S.get(args[0]),b=S.get(args[1]),v=S.get(args[args.length-1]);
        let list;
        if(pointer){
            const n=B.length(b),stride=P.width(shape);
            if(n)P.check(a,n*stride);
            list={n,at:i=>P.load(P.add(a,i*stride),shape)};
        }else list=source(a,shape);
        const equal=id==null?B.equal:(x,y)=>!!S.run(id,[S.ref([M.copy(x)],0),M.copy(y)]);
        if(name==='ArraysEqual'){
            const other=source(b,shape);
            if(list.n!==other.n)return 0;
            for(let i=0;i<list.n;i++)if(!equal(list.at(i),other.at(i)))return 0;
            return 1;
        }
        for(let i=0;i<list.n;i++)if(equal(list.at(i),v))return name==='Contains'?1:i;
        return name==='Contains'?0:-1;
    }
    function align(a,b,kind,check){
        if(a?.$ptr)a=a.offset;
        if(kind==='UInt64'||kind==='Int64'){
            const op=S.i64.op,mask=op('sub',b,1);
            if(!b||op('and',b,mask)!==0)bad('Alignment must be a power of two');
            return check?+(op('and',a,mask)===0):op('and',op('add',a,mask),S.i64.neg(b));
        }
        if(!Number.isInteger(b)||b<=0||b>0x40000000||(b&(b-1)))bad('Alignment must be a positive power of two');
        return check?+((a&(b-1))===0):(a+b-1)&-b;
    }
    return function operation(name,args,shape,other=null){
        const [a,b,c,d]=args.map(S.get);
        switch(name){
            case 'Contains':case 'IndexOf':case 'ArraysEqual':return query(name,args,shape,other);
            case 'CopyFrom':{
                if(!b?.block?.data?.set)return B.call(arr,'CopyFrom',a,[b]);
                const src=B.check(b).data;
                if(B.count(a)!==src.size)bad('Source and destination lengths differ','ArgumentException');
                let i=0;
                for(const entry of src.entries)if(entry)B.put(a,i++,entry.key);
                return;
            }
            case 'Reinterpret':return S.memoryViews.nativeCall(arr,name,a,[P.width(shape)],shape,other);
            case 'AddressOf':return P.local(args[0],shape);
            case 'AsRef':return args[0];
            case 'ReadArrayElementBoundsChecked':case 'WriteArrayElementBoundsChecked':{
                const write=name.startsWith('Write'),n=write?d:c;
                if(!Number.isSafeInteger(n)||!Number.isSafeInteger(b)||b<0||b>=n)
                    bad('Array element exceeds declared capacity','IndexOutOfRangeException');
                return P.utility(write?'WriteArrayElement':'ReadArrayElement',[a,b,c],shape);
            }
            case 'Log2Floor':return 31-Math.clz32(a);
            case 'Log2Ceil':return 32-Math.clz32(a-1);
            case 'IsPowerOfTwo':return +((a&(a-1))===0);
            case 'ShouldDeallocate':return +(a>1);
            case 'Align':case 'IsAligned':return align(a,b,shape,name==='IsAligned');
            case 'Hash':{
                // The same reverse byte order as FixedString.GetHashCode.
                const bytes=b?P.bytes(a,b):[];
                let h=5381;
                for(let i=bytes.length-1;i>=0;i--)h=(Math.imul(h,33)+bytes[i])|0;
                return h>>>0;
            }
            case 'ConvertExistingDataToNativeArray':
                return S.memoryViews.nativeView(arr,a,b,shape,P.width(shape),false,c);
            case 'ConvertExistingNativeListToNativeArray':
                return B.call(arr,'GetSubArray',a,[0,b]);
            case 'Dispose':case 'DisposeNativeArray':{
                if(b!=null&&a.block&&B.check(a).allocator!==b)bad('Allocator differs from the owner','ArgumentException');
                return B.dispose({...a});
            }
        }
        bad('Unknown collection operation '+name,'NotSupportedException');
    };
}
