// NativeBitArray and UnsafeBitArray operate on the same little-endian
// storage used by native arrays, pointer loads, spans and packed streams.
function polyBitStorage(S){
    const P=S.pointers,ns='Unity.Collections.',raw=ns+'LowLevel.Unsafe.';
    const native=ns+'NativeBitArray',unsafe=raw+'UnsafeBitArray',max=16777216*8;
    const owns=type=>type===native||type===unsafe;
    const bad=(msg,kind='ArgumentOutOfRangeException')=>{throw S.exception(msg,'System.'+kind)};
    function length(n,limit=max){
        if(!Number.isSafeInteger(n)||n<0||n>limit)bad('Invalid bit count');
        return n;
    }
    const rounded=n=>Math.max(1,Math.ceil(length(n)/64))*64;
    const memory=(capacity,a)=>P.utility('Malloc',[capacity/8,8,a]);
    function make(type,p,n,capacity,alloc){
        const fields={Ptr:p,Length:n,Capacity:capacity,Allocator:alloc};
        const value={$type:type,$struct:true};
        if(type===native)value.owner={$type:'$storage',...fields};
        else Object.assign(value,fields);
        return value;
    }
    const get=x=>x?.owner||x;
    function verify(t){
        if(!t?.Ptr)bad('Bit array is not allocated','ObjectDisposedException');
        P.check(t.Ptr,0);
        return t;
    }
    function release(value){
        const t=get(value);
        if(t?.Ptr&&t.Allocator>=2)P.utility('Free',[t.Ptr,t.Allocator]);
        if(t){t.Ptr=0;t.Length=t.Capacity=0}
    }
    function reserve(t,n){
        if(n<t.Length)bad('Capacity below bit length');
        const capacity=rounded(n);
        if(capacity===t.Capacity)return;
        if(t.Allocator<2)bad('Cannot resize borrowed bit storage','InvalidOperationException');
        const p=memory(capacity,t.Allocator);
        try{
            P.transfer(p,P.bytes(t.Ptr,Math.ceil(t.Length/8)),true);
            P.utility('Free',[t.Ptr,t.Allocator]);
        }catch(e){P.utility('Free',[p,t.Allocator]);throw e}
        t.Ptr=p;t.Capacity=capacity;
    }
    function range(t,i,n,limit=max){
        length(i,t.Length);length(n,limit);
        if(n>t.Length-i)bad('Bit range exceeds length');
        const head=i&7,p=P.add(t.Ptr,Math.floor(i/8));
        return {p,head,n,bytes:P.bytes(p,Math.ceil((n+head)/8))};
    }
    const bit=(view,i)=>(view.bytes[(i+view.head)>>>3]>>>((i+view.head)&7))&1;
    function word(view,at){
        let out=0;
        for(let i=Math.min(view.n,at+32);i>at;){
            --i;out=(out<<1)|bit(view,i);
        }
        return out>>>0;
    }
    function update(view,read){
        for(let i=0;i<view.n;){
            const at=i+view.head,shift=at&7,n=Math.min(view.n-i,8-shift);
            const mask=((1<<n)-1)<<shift,j=at>>>3;
            view.bytes[j]=(view.bytes[j]&~mask)|((read(i)<<shift)&mask);
            i+=n;
        }
        P.transfer(view.p,view.bytes,true);
    }
    function write(t,at,val,n,flag){
        const view=range(t,at,n,flag?max:64);
        if(flag)return update(view,()=>val?255:0);
        const lo=val>>>0,hi=val?.$i64?val.hi:Math.floor(val/4294967296);
        update(view,i=>i>=32?hi>>>(i-32):i===0?lo:(lo>>>i)|(hi<<(32-i)));
    }
    function copy(dst,at,source,from,n){
        // Snapshot the source before changing any destination byte. This
        // also handles a forward or backward overlap within one word.
        const src=range(verify(source),from,n);
        update(range(dst,at,n),i=>{
            const pos=src.head+i,j=pos>>>3;
            return (src.bytes[j]|((src.bytes[j+1]||0)<<8))>>>(pos&7);
        });
    }
    const populations=new Uint8Array(256);
    for(let i=1;i<256;i++)populations[i]=populations[i>>>1]+(i&1);
    function population(view){
        let count=0;
        for(let i=0;i<view.n;){
            const at=view.head+i,shift=at&7,n=Math.min(view.n-i,8-shift);
            count+=populations[(view.bytes[at>>>3]>>>shift)&((1<<n)-1)];
            i+=n;
        }
        return count;
    }
    function find(t,at,n,wanted){
        if(!length(wanted))bad('Expected at least one bit');
        length(at,t.Length);length(n);
        if(n>t.Length-at)bad('Bit search exceeds length');
        if(n<wanted)return 2147483647;
        const v=range(t,at,n);
        let start=0;
        for(let i=0;i<n;){
            const pos=i+v.head;
            if(!(pos&7)&&n-i>=8&&v.bytes[pos>>>3]===255){i+=8;start=i;continue}
            if(bit(v,i))start=i+1;
            else if(i-start+1===wanted)return at+start;
            i++;
        }
        return 2147483647;
    }
    function counter(type,name,target,args){
        const wide=type.endsWith('64'),layout=wide?'Int64':'Int32';
        const [a,b]=args;
        if(name==='.ctor'){
            P.check(a,wide?8:4,true);
            const value={$type:type,$struct:true,Counter:a};
            if(target?.$ref)S.write(target,value);
            return value;
        }
        const p=S.get(target).Counter;
        if(name==='Reset')return P.store(p,layout,a);
        const cur=P.load(p,layout),add=name.startsWith('Add');
        const next=wide?S.i64.op(add?'add':'sub',cur,a):(add?cur+a:cur-a)|0;
        const compare=(a,b)=>wide?S.i64.compare(a,b):a-b;
        const overflow=compare(a,0)>=0&&(add?compare(next,cur)<0:compare(next,cur)>0);
        const clamped=name.endsWith('Sat')&&(overflow||(add?compare(next,b)>0:compare(next,b)<0));
        P.store(p,layout,clamped?b:next);
        return cur;
    }
    function call(type,name,target,args,shape){
        if(type.startsWith(raw+'UnsafeAtomicCounter'))return counter(type,name,target,args);
        const [a,b,c,d]=args,owner=S.get(target),t=get(owner);
        switch(name){
            case '.ctor':case 'Borrow':{
                let value;
                if(name==='Borrow'){
                    if(length(b)%8)bad('Bit storage must have a whole number of words','ArgumentException');
                    P.check(a,b,true);
                    value=make(type,a,b*8,b*8,c||1);
                }else{
                    const capacity=rounded(a);
                    value=make(type,memory(capacity,b),a,capacity,b);
                }
                if(target?.$ref)S.write(target,value);
                return value;
            }
            case 'SetAt':return write({Ptr:a,Length:max},b,c,1,true);
            case 'Dispose':release(owner);if(args.length)return S.jobs.done();return;
            case 'get_IsCreated':return +!!t?.Ptr;
            case 'get_IsEmpty':return +!t?.Length;
            case 'get_Length':return t?.Length||0;
            case 'get_Capacity':return t?.Capacity||0;
        }
        verify(t);
        switch(name){
            case 'SetCapacity':return reserve(t,a);
            case 'TrimExcess':return reserve(t,t.Length);
            case 'Resize':{
                length(a);
                const old=t.Length;
                if(a>t.Capacity)reserve(t,a);
                t.Length=a;
                if(b===1&&a>old)write(t,old,0,a-old,true);
                return;
            }
            case 'AsReadOnly':return {$type:type+'+ReadOnly',$struct:true,Length:t.Length,Ptr:P.window(t.Ptr,Math.ceil(t.Length/8),true)};
            case 'AsNativeArray':{
                const width=P.width(shape)*8;
                if(!t.Length||t.Length%width)bad('Bit length is not a whole number of elements','InvalidOperationException');
                return S.memoryViews.nativeView(ns+'NativeArray`1',t.Ptr,t.Length/width,shape);
            }
            case 'Clear':return P.utility('MemClear',[t.Ptr,Math.ceil(t.Length/8)]);
            case 'Set':return write(t,a,b,1,true);
            case 'SetRange':return write(t,a,b,c,true);
            case 'SetBits':return write(t,a,b,c,false);
            case 'GetBits':{
                const data=range(t,a,b,64);
                return S.i64.make(word(data,0),word(data,32));
            }
            case 'IsSet':return bit(range(t,a,1),0);
            case 'Copy':return args.length===3?copy(t,a,t,b,c):copy(t,a,get(S.get(b)),c,d);
            case 'Find':return args.length===2?find(t,a,t.Length-a,b):find(t,a,b,c);
            case 'TestAll':case 'TestAny':case 'TestNone':case 'CountBits':{
                const n=population(range(t,a,b));
                return name==='CountBits'?n:+(name==='TestAll'?n===b:name==='TestAny'?n!==0:n===0);
            }
        }
        bad('Unknown bit operation '+name,'NotSupportedException');
    }
    return {call,owns,release};
}
