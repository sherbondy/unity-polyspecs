// Indexed storage remains with the caller. A job captures a bounded view and
// sorts it synchronously on Schedule, with the same rules as other jobs.
function polyNativeSort(M,S){
    const B=S.buffers;
    return function sorting(name,target,args,type){
        const compare=(a,b)=>{
            if(type==='System.Int64'||type==='System.UInt64')return S.i64.compare(a,b,type==='System.UInt64');
            if(a?.$fixed)return S.fixedValues.compare(a.values,b.values);
            if(type==='System.UInt32'){a>>>=0;b>>>=0}
            if(type==='System.Int32'){a|=0;b|=0}
            if(Number.isNaN(a))return Number.isNaN(b)?0:-1;
            return a===b?0:a<b?-1:1;
        };
        if(name==='.ctor')return {$struct:true,$type:'Unity.Collections.NativeSortExtension+DefaultComparer`1'};
        if(name==='Compare')return compare(S.get(args[0]),S.get(args[1]));
        const data=name==='Schedule'?S.get(target).items:S.get(args[0]);
        const block=B.check(data,name!=='BinarySearch');
        const n=B.count(data);
        if(name==='SortJob'){
            const items={...data,size:n,version:block.version};
            return {$type:'Unity.Collections.SortJob`2',$struct:true,items};
        }
        if(name==='BinarySearch'){
            let lo=0,hi=n;
            const value=S.get(args[1]);
            while(lo<hi){
                const mid=(lo+hi)>>>1,order=compare(value,B.get(data,mid));
                if(order===0)return mid;
                if(order<0)hi=mid;
                else lo=mid+1;
            }
            return ~lo;
        }
        const a=B.toArray(data);
        a.sort(compare);
        for(let i=0;i<n;i++)B.put(data,i,a[i]);
        if(name==='Schedule')return S.jobs.done();
    };
}
