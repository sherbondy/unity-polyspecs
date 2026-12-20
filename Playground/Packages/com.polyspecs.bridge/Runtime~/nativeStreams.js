// NativeStream and UnsafeStream are sequences of append-only, untyped
// buffers. Copies of a reader have separate cursors, while payloads (and
// returned managed references) belong to the allocation, including in jobs.
function polyNativeStreams(S){
    const B=S.buffers,P=S.pointers,ns='Unity.Collections.';
    const unsafe=ns+'LowLevel.Unsafe.UnsafeStream';
    const fail=(why,kind='InvalidOperationException')=>{throw S.exception(why,'System.'+kind)};
    const size=n=>{
        // Unity's 4 KiB stream block reserves one link on a 64-bit player.
        if(!Number.isInteger(n)||n<0||n>4088)fail('Invalid stream item size','ArgumentException');
        return n;
    };
    const range=(i,n)=>{
        if(!Number.isInteger(i)||i<0||i>=n)fail('Invalid stream buffer index','ArgumentOutOfRangeException');
        return i;
    };
    function make(type,n,allocator){
        if(!Number.isInteger(n)||n<=0||n>1000000)fail('Invalid stream buffer count','ArgumentException');
        const handle=B.make(type,0,allocator,0,1);
        const block=handle.block;
        block.data={length:n,items:0,lanes:new Map(),blocks:[],offset:4096};
        block.free=()=>{
            for(const p of block.data.blocks)if(!p.region.dead)P.utility('Free',[p,allocator]);
            block.data.lanes.clear();
        };
        return handle;
    }
    function child(handle,type){
        return {$type:type,$struct:true,block:handle.block,index:-1,position:0};
    }
    function current(view,write){
        const q=B.check(view,write).data;
        if(view.index<0)fail('Call BeginForEachIndex first');
        const lane=q.lanes.get(view.index);
        if(write&&(!lane||lane.closed))fail('Stream writer already finished this index');
        return lane;
    }
    function append(x,n){
        const lane=current(x,true),q=x.block.data;
        size(n);
        if(q.items>=1000000)fail('Too many stream items','OutOfMemoryException');
        if(q.offset+n>4096||q.offset===4096){
            q.blocks.push(P.utility('Malloc',[4096,8,x.block.allocator]));
            q.offset=8;
        }
        const offset=q.offset;
        const p=q.blocks.at(-1);
        // A page offset fits in 24 bits under the shared allocation limit.
        lane.address.push((q.blocks.length-1)*4096+offset);
        lane.width.push(n);
        q.offset+=n;
        q.items++;
        return P.window(P.add(p,offset),n);
    }
    function at(q,lane,i,n){
        if(!lane||i>=lane.address.length)fail('Read past end of stream buffer','ArgumentException');
        if(n!==lane.width[i])fail('Stream read width differs from the recorded item','ArgumentException');
        const offset=lane.address[i];
        return P.window(P.add(q.blocks[Math.floor(offset/4096)],offset%4096),n);
    }
    function read(x,n,skip){
        const lane=current(x,false);
        const p=at(x.block.data,lane,x.position,size(n));
        if(skip)x.position++;
        return p;
    }
    function flatten(x,shape,allocator,zero){
        const q=B.check(x).data,n=P.width(shape);
        const out=B.make(ns+'NativeArray`1',q.items,allocator,zero,n);
        try{
            let k=0;
            for(let index=0;index<q.length;index++){
                const lane=q.lanes.get(index);
                if(!lane)continue;
                if(!lane.closed)fail('Finish all writers before copying a stream');
                for(let i=0;i<lane.address.length;i++)B.put(out,k++,P.load(at(q,lane,i,n),shape));
            }
            return out;
        }catch(error){B.dispose(out);throw error}
    }
    function call(type,name,self,args,shape,zero){
        const x=S.get(self),a=S.get(args[0]);
        switch(name){
            case '.ctor':{
                const v=make(type,a,args[1]);
                if(self?.$ref)S.write(self,v);
                return v;
            }
            case 'ScheduleConstruct':{
                const c=S.get(args[1]);
                B.check(c);
                const n=c.$type===ns+'NativeList`1'?B.count(c):B.get(c,0);
                S.write(args[0],make(type,n,args[3]));
                return S.jobs.done();
            }
            case 'Dispose':
                B.dispose(x);
                if(args.length)return S.jobs.done();
                return;
            case 'get_IsCreated':return +!!x?.block;
            case 'IsEmpty':return +(!x?.block||!B.check(x).data.items);
            case 'GetUnsafeForEachCountPtr':{
                const q=B.check(a).data;
                if(!q.count){
                    const p=P.utility('Malloc',[4,4,a.block.allocator]);
                    P.store(p,'Int32',q.length);
                    q.count=P.window(p,4,true);
                    q.blocks.push(p);
                    q.offset=4096;
                }
                return q.count;
            }
        }
        const q=B.check(x).data;
        const writing=type.endsWith('+Writer');
        switch(name){
            case 'Count':return q.items;
            case 'get_ForEachCount':return q.length;
            case 'AsReader':return child(x,type+'+Reader');
            case 'AsWriter':return child(x,type+'+Writer');
            case 'PatchMinMaxRange':x.restrict=range(a,q.length);return;
            case 'BeginForEachIndex':{
                range(a,q.length);
                const lane=q.lanes.get(a);
                if(writing){
                    if(x.index!==-1||lane)fail('Each buffer needs one completed writer','ArgumentException');
                    if(x.restrict!==undefined&&a!==x.restrict)fail('Index outside the writer range','IndexOutOfRangeException');
                    q.lanes.set(a,{address:[],width:[],closed:false});
                }else if(lane&&!lane.closed)fail('Cannot read an open buffer');
                x.index=a;x.position=0;
                if(!writing)return lane?.address.length||0;
                return;
            }
            case 'EndForEachIndex':{
                const lane=current(x,writing);
                if(writing)lane.closed=true;
                else if((lane?.address.length||0)!==x.position)fail('Unread items in stream buffer','ArgumentException');
                x.index=-1;x.position=0;return;
            }
            case 'Write':P.store(append(x,P.width(shape)),shape,a);return;
            case 'Allocate':return shape?P.reference(append(x,P.width(shape)),shape):append(x,a);
            case 'ReadUnsafePtr':return read(x,a,true);
            case 'Read':case 'Peek':return P.reference(read(x,P.width(shape),name==='Read'),shape);
            case 'get_RemainingItemCount':return x.index<0?0:(current(x,false)?.address.length||0)-x.position;
            case 'GetUnsafeReader':return {...x,$type:unsafe+'+Reader'};
            case 'get_State':return {...x,$type:unsafe+'+ReaderState'};
            case 'set_State':
                if(a?.block!==x.block)fail('Reader state belongs to a different stream','ArgumentException');
                x.index=a.index;x.position=a.position;return;
            case 'ToNativeArray':return flatten(x,shape,a,zero);
        }
        fail('Unknown stream operation '+name,'NotSupportedException');
    }
    return {call};
}
