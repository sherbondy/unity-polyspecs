// Sort and search use the same retained Compare/CompareTo method. Eager
// jobs capture a bounded range. Deferred lists resolve their length and
// storage when Schedule runs, after their dependencies have completed.
function polyNativeSort(M,S){
    const B=S.buffers,ns='Unity.Collections.';
    return function sorting(name,target,args,type,id=null,layout=null,custom=false){
        const scheduled=name==='Schedule',job=scheduled?S.get(target):null;
        const comp=custom?(scheduled?job.Comp:M.copy(S.get(args[args.length-1]))):null;
        const compare=(a,b)=>{
            if(id!==null)return S.run(id,custom?[comp,M.copy(a),M.copy(b)]:[M.copy(a),M.copy(b)]);
            if(type==='System.Int64'||type==='System.UInt64')return S.i64.compare(a,b,type==='System.UInt64');
            if(a?.$fixed)return S.fixedValues.compare(a.values,b.values);
            if(type==='System.UInt32'){a>>>=0;b>>>=0}
            if(type==='System.Int32'){a|=0;b|=0}
            if(Number.isNaN(a))return Number.isNaN(b)?0:-1;
            if(Number.isNaN(b))return 1;
            return a===b?0:a<b?-1:1;
        };
        if(name==='.ctor')return {$struct:true,$type:ns+'NativeSortExtension+DefaultComparer`1'};
        if(name==='Compare')return compare(S.get(args[0]),S.get(args[1]));
        const native=(p,n,shape)=>S.memoryViews.nativeView(ns+'NativeArray`1',p,n,shape);
        const span=(x,shape)=>native(S.memoryViews.address(x,shape),x.length,shape);
        if(name==='SortIndices'){
            const indices=span(S.get(args[0]),'Int32'),values=span(S.get(args[1]),layout);
            const order=B.toArray(indices);
            for(const i of order)if(!Number.isInteger(i)||i<0||i>=B.count(values))
                throw S.exception('Invalid sort index','System.IndexOutOfRangeException');
            order.sort((a,b)=>compare(B.get(values,a),B.get(values,b)));
            for(let i=0;i<order.length;i++)B.put(indices,i,order[i]);
            return;
        }
        let data=scheduled?job.items||job.Data:S.get(args[0]),offset=1;
        if(data?.$fixed){
            if(data.text||!layout)throw S.exception('Expected an inline list');
            const ref=args[0],items=data.values.map(M.copy);
            items.sort(compare);
            data.values=items;
            if(ref?.$ref)S.write(ref,data);
            return;
        }
        if(data?.$ptr||!data){
            data=native(data,scheduled?job.Length:args[1],layout);
            offset=2;
        }else if(data.$type===ns+'LowLevel.Unsafe.UnsafeList`1')data=native(data.Ptr,data.m_length,layout);
        else if(data.$type?.includes('Span`1'))data=span(data,layout);
        const block=B.check(data,name!=='BinarySearch');
        const n=B.count(data);
        if(name==='SortJobDefer')return {$type:ns+'SortJobDefer`2',$struct:true,Data:M.copy(data),Comp:comp};
        if(name==='SortJob'){
            const items={...data,size:n,version:block.version};
            return {$type:ns+'SortJob`2',$struct:true,items,Length:n,Comp:comp,
                Data:layout?S.pointers.array(data,layout):0};
        }
        if(name==='BinarySearch'){
            let lo=0,hi=n;
            const value=S.get(args[offset]);
            while(lo<hi){
                const mid=(lo+hi)>>>1,order=compare(value,B.get(data,mid));
                if(order===0)return mid;
                if(order<0)hi=mid;
                else lo=mid+1;
            }
            return ~lo;
        }
        function sort(){
            const a=B.toArray(data);
            a.sort(compare);
            for(let i=0;i<n;i++)B.put(data,i,a[i]);
        }
        if(!scheduled)return sort();
        S.jobs.scope(sort);
        return S.jobs.done();
    };
}
