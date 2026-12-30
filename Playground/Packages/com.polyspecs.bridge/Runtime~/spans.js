// Span, Memory and ArraySegment all describe an interval of the same
// managed storage. Copying a descriptor must never copy or own its data.
function polySpans(M,S){
    const segment='System.ArraySegment`1',span='System.Span`1',readSpan='System.ReadOnlySpan`1';
    const mem='System.Memory`1',readMem='System.ReadOnlyMemory`1',idx='System.Index',interval='System.Range';
    const shared=new Map(),empty=new Map();
    const struct=(type,fields)=>Object.assign({$type:type,$struct:true},fields);
    const unbox=x=>x?.$box?x.value:x;
    const arg='ArgumentException',nil='ArgumentNullException',invalid='InvalidOperationException',outside='ArgumentOutOfRangeException';
    function fail(type,message){throw S.exception(message,'System.'+type)}
    function save(target,x){
        if(target?.$ref)S.write(target,x);
        else if(target)Object.assign(target,x);
        return x;
    }
    function emptyArray(key){
        if(!empty.has(key))empty.set(key,S.boxes?S.boxes.tag([],key+'[]'):[]);
        return empty.get(key);
    }
    function range(size,first,length){
        if(!Number.isInteger(first)||!Number.isInteger(length)||first<0||length<0||first>size-length)
            fail(outside,'Invalid view range');
    }
    function index(value=0,end=false){
        if(value<0)fail(outside,'Index must be nonnegative');
        return struct(idx,{value,end:!!end});
    }
    const offset=(pos,n)=>pos.end?n-pos.value:pos.value;
    const encode=pos=>pos.end?~pos.value:pos.value;
    const format=pos=>(pos.end?'^':'')+pos.value;
    const whole=(start=index(),end=index(0,true))=>struct(interval,{start,end});
    function bounds(n,first=0,length){
        if(first?.$type===interval){
            const k=offset(first.start,n);
            length=offset(first.end,n)-k;first=k;
        }else if(first?.$type===idx)first=offset(first,n);
        length??=n-first;
        range(n,first,length);
        return [first,length];
    }
    function indices(type,name,target,x,a,b){
        a=unbox(a);
        if(type===idx)switch(name){
            case '.ctor':return save(target,index(a,b));
            case 'get_Start':return index();
            case 'get_End':return index(0,true);
            case 'FromStart':case 'op_Implicit':return index(a);
            case 'FromEnd':return index(a,true);
            case 'get_Value':return x.value;
            case 'get_IsFromEnd':return +x.end;
            case 'GetOffset':return offset(x,a);
            case 'Equals':return +(a?.$type===idx&&encode(x)===encode(a));
            case 'GetHashCode':return encode(x);
            case 'ToString':return format(x);
        }
        switch(name){
            case '.ctor':return save(target,whole(a,b));
            case 'get_Start':return M.copy(x.start);
            case 'get_End':return M.copy(x.end);
            case 'get_All':return whole();
            case 'StartAt':return whole(a);
            case 'EndAt':return whole(index(),a);
            case 'GetOffsetAndLength':{
                const [Item1,Item2]=bounds(a,x);
                return struct('System.ValueTuple`2',{Item1,Item2});
            }
            case 'Equals':return +(a?.$type===interval&&encode(x.start)===encode(a.start)&&encode(x.end)===encode(a.end));
            case 'GetHashCode':return Math.imul(encode(x.start),397)^encode(x.end);
            case 'ToString':return format(x.start)+'..'+format(x.end);
        }
        throw Error('Unsupported index operation '+name);
    }
    function view(type,values,first,length,source=values){
        return struct(type,{values,first,length,source});
    }
    function slice(type,a,start,length){
        const [i,n]=bounds(a.length,start,length);
        return view(type,a.values,a.first+i,n,a.source);
    }
    function create(type,a,first,length){
        if(a?.$type===span||a?.$type===readSpan||a?.$type===mem||a?.$type===readMem||a?.$type===segment)
            return slice(type,a,first,length);
        if(a!=null&&!Array.isArray(a)&&typeof a!=='string')fail(arg,'Managed storage required');
        const size=a?.length??0,[i,n]=bounds(size,first,length);
        let values=a;
        if(typeof a==='string'){
            values=S.array(size,0);
            for(let j=0;j<size;j++){S.step();values[j]=a.charCodeAt(j)}
        }
        return view(type,values,i,n,a);
    }
    function item(x,i){
        if(!Number.isInteger(i)||i<0||i>=x.length)
            fail(x.$type===segment?outside:'IndexOutOfRangeException','Index outside view');
        return S.memoryViews?S.memoryViews.location(x,i):S.ref(x.values,x.first+i,undefined,true);
    }
    const read=(x,i)=>x.values[x.first+i];
    function move(src,dst){
        if(src.length>dst.length)return 0;
        const reverse=distance(src,dst)>0;
        for(let i=0;i<src.length;i++){
            S.step();
            const j=reverse?src.length-1-i:i;
            S.put(dst.values,dst.first+j,read(src,j));
        }
        return 1;
    }
    function array(x,key,zero,kind){
        if(!x.length)return emptyArray(key);
        const result=S.array(x.length,zero,kind);
        for(let i=0;i<x.length;i++){S.step();S.put(result,i,read(x,i))}
        return S.boxes?S.boxes.tag(result,key+'[]'):result;
    }
    function chars(x){
        if(typeof x.source==='string')return x.source.slice(x.first,x.first+x.length);
        let s='';
        for(let i=0;i<x.length;i+=1024){
            S.step();
            s+=String.fromCharCode(...x.values.slice(x.first+i,x.first+Math.min(x.length,i+1024)));
        }
        return s;
    }
    const storage=x=>x.source??x.values;
    // All three operations take two views with the same element type.
    // Reinterpreted spans can start at different byte offsets even when
    // both .first values are zero. Keep fractional distances until the
    // caller asks for a signed element offset.
    function distance(a,b){
        if(storage(a)!==storage(b))return NaN;
        const p=a.values?.$range,q=b.values?.$range;
        if(!p&&!q)return b.first-a.first;
        const stride=p?.bytes??q.bytes;
        return ((q?.p.offset??0)-(p?.p.offset??0)+(b.first-a.first)*stride)/stride;
    }
    const same=(a,b)=>!!a&&!!b&&a.length===b.length&&distance(a,b)===0;
    function valid(x){
        if(x?.$type===segment&&x.values==null)fail(invalid,'The array segment has no backing array');
    }
    function memoryHash(x){
        const owner=storage(x);
        if(owner==null)return 0;
        const seed=S.boxes.hash(owner);
        return Math.imul(Math.imul(seed,397)^x.first,397)^x.length;
    }
    // A pool may discard returned buffers. Retained storage is bounded
    // independently from the maximum length of a single managed array.
    function pool(type,name,x,a,b,key,zero,kind){
        function make(limit=1048576,slots=50){
            if(limit<=0||slots<=0)fail(outside,'Pool limits must be positive');
            return {$type:type,max:bucket(limit),slots,buckets:new Map(),retained:0};
        }
        function bucket(n){
            let cap=16;
            while(cap<n&&cap<1048576)cap*=2;
            return cap;
        }
        if(name==='get_Shared'){
            if(!shared.has(key))shared.set(key,make());
            return shared.get(key);
        }
        if(name==='Create')return make(a,b);
        if(name==='Rent'){
            if(a<0)fail(outside,'Array length cannot be negative');
            if(!a)return emptyArray(key);
            let capacity=bucket(a);
            if(capacity>x.max||capacity>1000000)capacity=a;
            const stack=x.buckets.get(capacity);
            if(stack?.length){x.retained-=capacity;return stack.pop()}
            return S.array(capacity,zero,kind);
        }
        if(name==='Return'){
            if(a==null)fail(nil,'A buffer is required');
            const size=a.length;
            if(!size||size>x.max||size>524288)return;
            if(bucket(size)!==size)fail(arg,'Buffer does not fit a managed pool bucket');
            let stack=x.buckets.get(size);
            if(!stack)x.buckets.set(size,stack=[]);
            if(stack.includes(a))fail(arg,'Buffer already returned');
            if(b)for(let i=0;i<size;i++){S.step();S.put(a,i,zero)}
            if(stack.length<x.slots&&x.retained+size<=524288){stack.push(a);x.retained+=size}
            return;
        }
        throw Error('Unsupported managed array pool call '+name);
    }
    function marshal(name,[a,b,c,d],key){
        switch(name){
            case 'GetReference':return a.values?S.ref(a.values,a.first,undefined,true):0;
            case 'AsMemory':return slice(mem,a);
            case 'ToEnumerable':return {$sequence:()=>a.length?a.values.slice(a.first,a.first+a.length):[]};
            case 'CreateFromPinnedArray':return create(mem,a,b,c);
            case 'TryGetMemoryManager':
                // Views of arrays and strings have no MemoryManager.
                S.write(b,null);if(c)S.write(c,0);if(d)S.write(d,0);return 0;
            case 'TryGetArray':{
                const values=Array.isArray(a.values)&&typeof a.source!=='string'?a.values:
                    a.length?null:emptyArray(key);
                S.write(b,view(segment,values,values===a.values?a.first:0,values?a.length:0));
                return +(values!=null);
            }
            case 'TryGetString':{
                const str=typeof a.source==='string';
                S.write(b,str?a.source:null);S.write(c,str?a.first:0);S.write(d,str?a.length:0);
                return +str;
            }
        }
        throw Error('Unsupported managed memory operation '+name);
    }
    // Match UTF-16 code units. Simple invariant conversions never expand
    // one character into multiple code units, even when JS would do so.
    function caseOf(s,upper,culture){
        const turk=/^(tr|az)(-|$)/i.test(culture?.name??'');
        let text='';
        for(const ch of s){
            if(turk&&(upper?ch==='i':ch==='I')){text+=upper?'İ':'ı';continue}
            const out=upper?ch.toUpperCase():ch.toLowerCase();
            text+=out.length===ch.length?out:ch;
        }
        return text;
    }
    const space=c=>c>=9&&c<=13||c===32||c===133||c===160||c===5760||c>=8192&&c<=8202||
        c===8232||c===8233||c===8239||c===8287||c===12288;
    function memory(name,args,key,slot){
        const [a,b,c]=args;
        const compare=(x,y)=>S.comparisons.compare(key,null,x,y);
        const equals=(x,y)=>S.comparisons.equal(key,null,x,y);
        if(name==='CopyTo'){
            if(!move(create(span,a),b))fail(arg,'Destination too short');
            return;
        }
        if(name==='Reverse'){
            for(let i=0,j=a.length-1;i<j;i++,j--){
                S.step();
                const t=read(a,i);
                a.values[a.first+i]=read(a,j);
                a.values[a.first+j]=t;
            }
            return;
        }
        if(name==='Overlaps'){
            const offset=distance(a,b);
            const hit=a.length>0&&b.length>0&&offset<a.length&&offset>-b.length;
            if(c){
                if(hit&&!Number.isInteger(offset))fail(arg,'Overlapping spans have different element alignment');
                S.write(c,hit?offset:0);
            }
            return +hit;
        }
        if(name==='BinarySearch'){
            let bottom=0,top=a.length-1;
            if((args.length===2?b:c)==null)fail(nil,'A comparer is required');
            while(bottom<=top){
                S.step();
                const i=(bottom+top)>>>1,value=read(a,i);
                let order;
                if(args.length===3)order=S.comparisons.compare(key,c,value,b);
                else if(S.overridden(slot,b)){
                    const owner=b.$struct?S.ref([M.copy(b)],0):b;
                    order=-S.run(S.method(slot,b),[S.receiver(owner),M.copy(value)]);
                }else order=compare(value,unbox(b));
                if(!order)return i;
                if(order<0)bottom=i+1;else top=i-1;
            }
            return ~bottom;
        }
        if(name.startsWith('ToLower')||name.startsWith('ToUpper')){
            if(a.length>b.length)return -1;
            const str=caseOf(chars(a),name.startsWith('ToUpper'),c);
            for(let i=0;i<str.length;i++){S.step();S.put(b.values,b.first+i,str.charCodeAt(i))}
            return str.length;
        }
        if(name.startsWith('Trim')||name==='IsWhiteSpace'){
            const remove=ch=>{
                if(b==null||b.length===0)return space(ch);
                if(typeof b==='number')return ch===b;
                for(let i=0;i<b.length;i++){S.step();if(ch===read(b,i))return true}
                return false;
            };
            let start=0,end=a.length;
            if(name!=='TrimEnd')while(start<end&&remove(read(a,start))){S.step();start++}
            if(name==='IsWhiteSpace')return +(start===end);
            if(name!=='TrimStart')while(start<end&&remove(read(a,end-1))){S.step();end--}
            return slice(readSpan,a,start,end-start);
        }
        if(args.length===3&&!name.endsWith('Any')){
            if(c<0||c>5)fail(arg,'Unknown string comparison');
            const normalize=x=>c&1?caseOf(chars(x),true):chars(x);
            const lhs=normalize(a),rhs=normalize(b);
            switch(name){
                case 'Contains':return +lhs.includes(rhs);
                case 'Equals':return +(lhs===rhs);
                case 'CompareTo':{
                    for(let i=0;i<Math.min(lhs.length,rhs.length);i++)if(lhs[i]!==rhs[i])return lhs.charCodeAt(i)-rhs.charCodeAt(i);
                    return lhs.length-rhs.length;
                }
                case 'IndexOf':return lhs.indexOf(rhs);
                case 'StartsWith':return +lhs.startsWith(rhs);
                case 'EndsWith':return +lhs.endsWith(rhs);
            }
        }
        if(name==='SequenceCompareTo'){
            for(let i=0;i<Math.min(a.length,b.length);i++){
                S.step();
                const delta=compare(read(a,i),read(b,i));
                if(delta)return delta;
            }
            return a.length-b.length;
        }
        const sequence=b?.$type===readSpan||b?.$type===span;
        const count=sequence?b.length:1;
        function at(i){
            if(i<0||i+count>a.length)return false;
            if(!sequence)return equals(read(a,i),b);
            for(let k=0;k<count;k++){S.step();if(!equals(read(a,i+k),read(b,k)))return false}
            return true;
        }
        switch(name){
            case 'SequenceEqual':return +(a.length===count&&at(0));
            case 'StartsWith':return +at(0);
            case 'EndsWith':return +at(a.length-count);
            case 'IndexOf':case 'LastIndexOf':
            case 'IndexOfAny':case 'LastIndexOfAny':{
                const reverse=name.startsWith('Last'),any=name.endsWith('Any');
                if(!count)return 0;
                const end=a.length-(any?1:count);
                for(let j=0;j<=end;j++){
                    S.step();
                    const i=reverse?end-j:j;
                    if(any){
                        const value=read(a,i);
                        for(let k=0;k<(sequence?count:args.length-1);k++){
                            S.step();
                            if(equals(value,sequence?read(b,k):args[k+1]))return i;
                        }
                    }else if(at(i))return i;
                }
                return -1;
            }
        }
        throw Error('Unsupported memory extension '+name);
    }
    function call(type,name,target,args,key,zero,kind=0,slot){
        const x=unbox(S.get(target)),[a,b,c]=args;
        if(type===idx||type===interval)return indices(type,name,target,x,a,b);
        if(type==='System.Buffers.ArrayPool`1')return pool(type,name,x,a,b,key,zero,kind);
        if(type==='System.Runtime.InteropServices.MemoryMarshal')return marshal(name,args,key);
        if(type==='System.MemoryExtensions')return memory(name,args,key,slot);
        if(name==='GetSubArray'){
            if(a==null)fail(nil,'An array is required');
            return array(create(span,a,b),key,zero,kind);
        }
        if(type==='System.String'&&name==='Create'){
            if(a<0)fail(outside,'Length must be nonnegative');
            if(!c)fail(nil,'String creation requires an action');
            if(!a)return '';
            const result=create(span,S.array(a,0));
            S.broadcast(c,[result,M.copy(b)]);
            return chars(result);
        }
        const isSegment=type===segment;
        if(isSegment&&x&&!['get_Array','get_Offset','get_Count','get_Item','set_Item','Equals','GetHashCode','.ctor'].includes(name))valid(x);
        switch(name){
            case 'get_Empty':return view(type,isSegment?emptyArray(key):null,0,0);
            case '.ctor':case 'AsSpan':case 'AsMemory':case 'op_Implicit':{
                if(isSegment&&name==='.ctor'){
                    if(a==null)fail(nil,'A backing array is required');
                    if(b>=0&&c>=0&&b>a.length-c)fail(arg,'Offset and count exceed array length');
                }
                return save(target,create(type,a,b,c));
            }
            case 'get_Length':case 'get_Count':return x.length;
            case 'get_Array':return x.values;
            case 'get_Offset':return x.first;
            case 'get_Span':return slice(type===mem?span:readSpan,x);
            case 'get_IsEmpty':return +!x.length;
            case 'get_IsReadOnly':return 1;
            case 'op_Equality':case 'op_Inequality':return +(same(a,b)===(name==='op_Equality'));
            case 'Equals':{
                const other=unbox(a);
                return +((other?.$type===type||((type===mem||type===readMem)&&
                    (other?.$type===mem||other?.$type===readMem)))&&same(x,other));
            }
            case 'GetHashCode':return memoryHash(x);
            case 'get_Item':{
                const location=item(x,a);
                return isSegment?M.copy(S.get(location)):location;
            }
            case 'set_Item':item(x,a);S.put(x.values,x.first+a,b);return;
            case 'Slice':return slice(type,x,a,b);
            case 'ToArray':return array(x,key,zero,kind);
            case 'CopyTo':{
                if(a==null)fail(nil,'A destination is required');
                if(a?.$type===segment)valid(a);
                const dst=Array.isArray(a)?create(span,a,b):a;
                if(!move(x,dst))fail(arg,'Destination too short');
                return;
            }
            case 'TryCopyTo':return move(x,a);
            case 'Fill':case 'Clear':
                if(isSegment)fail('NotSupportedException','Array segment has a fixed length');
                for(let i=0;i<x.length;i++){S.step();S.put(x.values,x.first+i,name==='Fill'?a:zero)}
                return;
            case 'GetEnumerator':return struct(type+'+Enumerator',{$enumerator:true,span:M.copy(x),index:-1});
            case 'MoveNext':return +(++x.index<x.span.length);
            case 'get_Current':
                if(x.span.$type===segment){
                    if(x.index<0||x.index>=x.span.length)fail(invalid,'Enumerator is outside the segment');
                    return M.copy(read(x.span,x.index));
                }
                return item(x.span,x.index);
            case 'Reset':x.index=-1;return;
            case 'Dispose':return;
            case 'ToString':{
                if(key==='System.Char')return chars(x);
                const short=key.split(/[.+]/).pop();
                return type.slice(0,-2)+'<'+short+'>['+x.length+']';
            }
            case 'Contains':case 'IndexOf':{
                let hit=-1;
                for(let i=0;i<x.length;i++){
                    S.step();
                    if(key?S.comparisons.equal(key,null,read(x,i),a):S.collections.equal(read(x,i),a)){hit=i;break}
                }
                return name==='Contains'?+(hit>=0):hit;
            }
            case 'Insert':case 'RemoveAt':case 'Add':case 'Remove':
                fail('NotSupportedException','Array segment has a fixed length');
        }
        throw Error('Unsupported memory call '+name);
    }
    call.equalsOrdinal=(a,b)=>{
        if(a.length!==b.length)return 0;
        for(let i=0;i<a.length;i++)if(S.get(item(a,i))!==S.get(item(b,i)))return 0;
        return 1;
    };
    call.zero=type=>type===idx?index():type===interval?whole(index(),index()):
        type===segment||type===span||type===readSpan||type===mem||type===readMem?view(type,null,0,0):null;
    return call;
}
