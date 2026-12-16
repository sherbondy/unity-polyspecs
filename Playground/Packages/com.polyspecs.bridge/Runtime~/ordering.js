// Order in place. Paired keys and records have to move together even
// when comparison returns zero. Use the CLR's median-of-three partition,
// small-run insertion sort and depth-limited heapsort fallback.
function polyOrdering(M,S){
    const fail=(type,text)=>{throw S.exception(text,'System.'+type+'Exception')};
    const required=(a,name)=>{if(a==null)fail('ArgumentNull',name+' cannot be null')};
    function checkedCompare(compare){
        return (a,b)=>{
            try{return compare(a,b)}
            catch(e){
                if(!e?.managed)throw e;
                if(e.$type==='System.IndexOutOfRangeException')fail('Argument','Inconsistent comparison');
                throw S.exception('Failed to compare two elements','System.InvalidOperationException',e);
            }
        };
    }
    function sort(keys,items,start,count,comparison){
        if(count<2)return;
        const cmp=checkedCompare(comparison);
        function swap(i,j){
            if(i===j)return;
            const k=keys[i];keys[i]=keys[j];keys[j]=k;
            if(items){const v=items[i];items[i]=items[j];items[j]=v}
        }
        function pair(i,j){if(cmp(keys[i],keys[j])>0)swap(i,j)}
        function sink(lo,i,n){
            for(let c=2*i+1;c<n;c=2*i+1){
                S.step();
                if(c+1<n&&cmp(keys[lo+c],keys[lo+c+1])<0)c++;
                if(cmp(keys[lo+i],keys[lo+c])>=0)break;
                swap(lo+i,lo+c);i=c;
            }
        }
        function order(lo,hi,depth){
            while(hi>lo){
                const n=hi-lo+1;
                if(n===2){pair(lo,hi);return}
                if(n===3){pair(lo,lo+1);pair(lo,hi);pair(lo+1,hi);return}
                if(n<=16){
                    for(let i=lo+1;i<=hi;i++){
                        const k=keys[i],v=items?.[i];
                        let j=i;
                        while(j>lo&&cmp(k,keys[j-1])<0){
                            S.step();keys[j]=keys[j-1];
                            if(items)items[j]=items[j-1];
                            j--;
                        }
                        keys[j]=k;if(items)items[j]=v;
                    }
                    return;
                }
                if(depth--<=0){
                    for(let i=(n>>1)-1;i>=0;i--)sink(lo,i,n);
                    for(let i=n-1;i>0;i--){swap(lo,lo+i);sink(lo,0,i)}
                    return;
                }
                const mid=(lo+hi)>>1;
                pair(lo,mid);pair(lo,hi);pair(mid,hi);
                const pivot=keys[mid];swap(mid,hi-1);
                let i=lo,j=hi-1;
                for(;;){
                    S.step();
                    while(++i<=hi&&cmp(keys[i],pivot)<0){}
                    while(--j>=lo&&cmp(pivot,keys[j])<0){}
                    if(i>hi||j<lo)fail('Argument','Inconsistent comparison');
                    if(i>=j)break;
                    swap(i,j);
                }
                swap(i,hi-1);
                order(i+1,hi,depth);
                hi=i-1;
            }
        }
        order(start,start+count-1,2*(32-Math.clz32(keys.length)));
    }
    function call(name,args,type,mode,zero,kind,slot){
        const [a,b,c,d]=args,last=args[args.length-1];
        required(a,'Array');
        if(S.rectArrays.rank(a)!==1)fail('Rank','Expected a one-dimensional array');
        const lower=S.rectArrays.lower(a),n=a.length;
        const legacy=!!(mode&8),paired=!!(mode&1),delegate=!!(mode&2),custom=!!(mode&4);
        const arg=message=>fail('ArgumentOutOfRange',message);
        const read=legacy?v=>S.boxes.load(a,v):v=>v;
        if(name==='Sort'||name==='BinarySearch'||name==='Reverse'||name==='Fill'){
            const items=paired?b:null;
            if(items!=null&&(S.rectArrays.rank(items)!==1||S.rectArrays.lower(items)!==lower))
                fail(S.rectArrays.rank(items)!==1?'Rank':'Argument','Item rank and lower bound must match the keys');
            const next=paired||name==='Fill'?2:1;
            const ranged=args.length-next- +(delegate||custom)>=2;
            const start=ranged?args[next]-lower:0,count=ranged?args[next+1]:n;
            if(start<0||count<0)arg('Negative index or length');
            if(start+count>n||items&&start+count>items.length)fail(name==='Fill'?'ArgumentOutOfRange':'Argument','Invalid array range');
            if(name==='BinarySearch'&&legacy&&start+lower+count>n)fail('Argument','Invalid search range');
            if(name==='Reverse'){
                for(let i=start,j=start+count-1;i<j;i++,j--){S.step();const v=a[i];a[i]=a[j];a[j]=v}
                return;
            }
            if(name==='Fill'){
                for(let i=start;i<start+count;i++){S.step();S.put(a,i,b)}
                return;
            }
            if(delegate)required(last,'Comparison');
            const values=custom?last:null;
            const compare=delegate?(l,r)=>S.broadcast(last,[M.copy(l),M.copy(r)]):
                legacy&&values&&!values.$ordinal&&!values.$standard?(l,r)=>S.run(S.method(slot,values),[S.receiver(values),l,r]):
                (l,r)=>S.comparisons.compare(type,values,l,r);
            if(name==='Sort')return sort(a,items,start,count,legacy?(l,r)=>compare(read(l),read(r)):compare);
            const needle=ranged?d:b,cmp=checkedCompare(compare);
            let lo=start,hi=start+count-1;
            while(lo<=hi){
                S.step();
                const mid=(lo+hi)>>1,test=cmp(read(a[mid]),needle);
                if(!test)return mid+lower;
                if(test>0)hi=mid-1;else lo=mid+1;
            }
            return ~(lo+lower);
        }
        const search=name==='IndexOf'||name==='LastIndexOf',reverse=name==='LastIndexOf'||name.startsWith('FindLast');
        const length=args.length,first=reverse?n-1:0;
        const start=length>=3?(search?c:b)-lower:first;
        const count=length>=4?(search?d:c):reverse?start+1:n-start;
        if(search&&reverse&&n===0)return lower-1;
        if(start<0&&!(reverse&&!n&&start===-1)||start>n||reverse&&start===n||
            count<0||count>(reverse?start+1:n-start))arg('Invalid array range');
        if(!search)required(last,'Callback');
        const all=name==='FindAll',convert=name==='ConvertAll';
        const data=all?[]:convert?S.array(n,zero,kind):null;
        for(let j=0,i=start;j<count;j++,i+=reverse?-1:1){
            S.step();
            if(search){
                if(S.comparisons.equal(type,null,read(a[i]),b))return i+lower;
                continue;
            }
            const value=S.broadcast(last,[M.copy(a[i])]);
            if(convert){S.put(data,i,value);continue}
            if(name==='TrueForAll'&&!value)return 0;
            if(value){
                if(all)data.push(M.copy(a[i]));
                else if(name==='Find'||name==='FindLast')return M.copy(a[i]);
                else if(name==='FindIndex'||name==='FindLastIndex')return i+lower;
                else if(name==='Exists')return 1;
            }
        }
        if(all||convert){
            if(all)S.rectArrays.note(data,zero,kind);
            return data;
        }
        if(name==='TrueForAll'||name==='Exists')return +(name==='TrueForAll');
        if(name==='Find'||name==='FindLast')return M.copy(zero);
        if(name!=='ForEach')return lower-1;
    }
    return {call,sort};
}
