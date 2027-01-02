// Reusable pages for Unity.Collections. Page bytes and ordinary allocations
// draw from the same scene budget. A rewind retires every lease, including
// handles held by a copied list or by an unsafe view of a managed collection.
function polyArenas(S){
    const P=S.pointers,B=S.buffers,ns='Unity.Collections.',manager=ns+'AllocatorManager',handle=manager+'+AllocatorHandle',
        pool=ns+'AllocatorHelper`1',memory=ns+'RewindableAllocator',registry=new Map();
    const fail=(m,type='InvalidOperationException')=>{throw S.exception('Unity.Collections: '+m,'System.'+type)};
    const free=(p,id)=>P.utility('Free',[p,id]);
    const round=(n,a)=>Math.ceil(n/a)*a;
    const valid=id=>Number.isInteger(id)&&id>=64&&id<65536;
    const has=id=>valid(id)&&registry.has(id);
    // Never recycle a local index. A stale copy must not acquire access to
    // a later game allocator, even with collection safety checks disabled.
    let next=64;
    function create(registered){
        if(!valid(next))fail('Allocator handles exhausted','OutOfMemoryException');
        const a={id:next++,registered,auto:true,blocks:[],leases:new Set(),top:0,enable:false,dead:false};
        registry.set(a.id,a);
        return a;
    }
    function resolve(id){
        const a=registry.get(id);
        if(!a||a.dead)fail('Allocator has been unregistered','ObjectDisposedException');
        return a;
    }
    function current(a){
        if(!a?.blocks.length||a.dead)fail('Allocator is not initialized','ObjectDisposedException');
        return a;
    }
    function page(a,bytes){
        const p=P.utility('Malloc',[bytes,64,4]);
        a.blocks.push({p,bytes,offset:0,refs:0});
    }
    function reserve(a,n,alignment=1,onRelease=null){
        current(a);
        if(!Number.isSafeInteger(n)||n<0||!Number.isInteger(alignment)||alignment<0||
            alignment>65536||(alignment&(alignment-1)))fail('Invalid allocation size or alignment','ArgumentException');
        const align=Math.max(64,alignment);
        // Extra padding permits over-aligned allocations regardless of
        // where a 64-byte-aligned page begins.
        const space=round(n+(align>64?align:0),align);
        let i=a.blocks.findIndex(b=>b.bytes-b.offset>=space);
        if(i<0){
            i=a.blocks.length;
            page(a,Math.max(a.blocks[i-1].bytes*2,space));
        }
        const b=a.blocks[i],start=round(b.offset,align);
        const entry={release};
        function release(){
            if(!a.leases.delete(entry))return;
            if(a.enable&&--b.refs===0)b.offset=0;
            onRelease?.();
        }
        a.top=Math.max(i,a.top);
        b.offset+=space;b.refs++;
        a.leases.add(entry);
        return {page:b.p,start,entry,release,detach(){onRelease=null}};
    }
    function allocate(id,n,align){
        const a=resolve(id),slot=reserve(a,n,align);
        const p=P.lease(slot.page,slot.start,n,id,slot.release);
        slot.entry.release=()=>free(p,id);
        return p;
    }
    function storage(block,dynamic,borrowed){
        const a=resolve(block.allocator);
        const expire=()=>{
            block.live=false;block.data=null;block.refs=null;block.version++;block.generation++;
        };
        // A NativeList allocates its header separately from its payload.
        // Typed records stay in the same store as NativeArray, spans and
        // jobs. The reservation charges the page for the full native size.
        const header=dynamic?reserve(a,24,8,expire):null;
        let slot;
        try{slot=reserve(a,block.capacity*block.stride,1,expire)}
        catch(e){header?.release();throw e}
        const pages=[];
        let tableHeader,queuePage=0,read=0,written=0;
        function payload(bytes){
            const next=reserve(a,bytes,1,expire);
            // Reallocation expires pointers to the old storage while
            // preserving the owning list header and its elements.
            slot.detach();slot.release();slot=next;
        }
        function clear(){
            for(const page of pages)page.release();
            pages.length=read=written=0;
        }
        function capacity(n){
            const t=block.data;
            if(t.queue)return payload(n*block.stride);
            // Unity stores values, keys, entry links and bucket heads in a
            // single allocation. Parallel maps align each region separately.
            const values=t.set?(t.parallel?1:0):t.valSize;
            const size=v=>t.parallel?round(v,64):v;
            const buckets=t.parallel&&n?2**Math.ceil(Math.log2(n*2)):n*2;
            payload(size(n*values)+size(n*block.stride)+size(4*n)+size(4*buckets));
        }
        return {
            release(){clear();slot.release();tableHeader?.release();header?.release()},
            resize(n){
                if(borrowed)fail('A list allocated as a borrowed view cannot grow');
                payload(n*block.stride);
            },
            capacity,
            table(dynamic){
                const t=block.data;
                // The scalar jobs implementation has one thread-local slot.
                tableHeader=reserve(a,dynamic||t.parallel?128:64);
                if(dynamic)queuePage=Math.max(1,Math.floor(16368/block.stride));
                else capacity(block.capacity);
            },
            push(){
                if(!queuePage)return;
                if(written===0)pages.push(reserve(a,16384));
                written=(written+1)%queuePage;
            },
            pop(empty){
                if(!queuePage)return;
                if(empty){clear();return}
                if(++read===queuePage){pages.shift().release();read=0}
            },
            clear
        };
    }
    function rewind(a,dispose=false){
        if(S.executingJob)fail('Cannot rewind or dispose the allocator inside a job');
        for(const entry of a.leases)entry.release();
        const keep=dispose?0:a.top+1;
        while(a.blocks.length>keep)free(a.blocks.pop().p,4);
        for(const b of a.blocks)b.offset=b.refs=0;
        a.top=0;
    }
    function unregister(a){
        if(!a||a.dead)fail('Allocator has been unregistered','ObjectDisposedException');
        rewind(a,true);
        a.dead=true;registry.delete(a.id);
    }
    function packet(block,id,items,stride){
        const r=block.Range??={$type:manager+'+Range',$struct:true};
        if(id!=null)r.Allocator=id;
        if(items!=null){
            r.Items=items;
            block.BytesPerItem=stride;
            block.Log2Alignment=Math.min(3,31-Math.clz32(stride&-stride));
        }
        const h=r.Allocator,count=r.Items||0,bytes=count*(block.BytesPerItem||0);
        if(!Number.isSafeInteger(bytes)||count<0||bytes<0||(!r.Pointer&&count&&!bytes))return -1;
        if(r.Pointer){
            if(count)return -1;
            free(r.Pointer,h);
            if(!has(h)){r.Pointer=0;block.AllocatedItems=0}
            return 0;
        }
        try{
            r.Pointer=P.utility('Malloc',[bytes,1<<((block.Log2Alignment||0)&31),h]);
            block.AllocatedItems=count;
            return 0;
        }catch(e){
            if(e?.$type!=='System.OutOfMemoryException')throw e;
            return -1;
        }
    }
    function call(type,name,target,args,zero,stride){
        const x=S.get(target),[first,second,third,fourth]=args.map(S.get);
        if(type===manager+'+Range'&&name==='Dispose'){
            x.Items=0;
            packet({Range:x});return;
        }
        if(type===manager){
            if(name==='Register'){
                if(third||fourth)fail('Global allocator registration is unavailable','NotSupportedException');
                if(first?.arena?.registered||first?.arena?.dead)fail('Cannot register this allocator twice');
                const a=first?.arena||create(true);
                a.registered=true;a.auto=!!second;
                S.write(args[0],{$type:memory,$struct:true,arena:a});return;
            }
            if(name==='Unregister'){
                unregister(first?.arena);
                S.write(args[0],{$type:memory,$struct:true,arena:null});return;
            }
            if(name==='Try')return packet(first);
            if(name==='Allocate')return P.utility('Allocate',[first?.arena?.id??first,second,third,fourth]);
        }
        if(type===handle){
            if(name==='Try')return packet(first,x);
            if(name==='Dispose')return unregister(resolve(x));
            if(name==='AllocateBlock'||name==='TryAllocateBlock'){
                const block={$type:manager+'+Block',$struct:true};
                const code=packet(block,x,name==='AllocateBlock'?first:second,stride);
                if(name==='AllocateBlock'){
                    if(code)fail('Cannot allocate a memory block','OutOfMemoryException');
                    return block;
                }
                S.write(args[0],block);return code;
            }
        }
        if(type===pool){
            if(name==='.ctor'){
                if(first!==2&&first!==3&&first!==4)fail('Use a built-in backing allocator','ArgumentException');
                if(second||third)fail('Global allocator registration is unavailable','NotSupportedException');
                const a=create(true),value={$type:type,$struct:true,arena:a};
                a.value={$type:memory,$struct:true,arena:a};
                if(target?.$ref)S.write(target,value);
                return value;
            }
            if(name==='Dispose')return unregister(x?.arena);
            if(name==='get_Allocator'){
                const a=resolve(x?.arena?.id);
                return S.ref(a,'value');
            }
        }
        if(type===memory){
            let a=x?.arena;
            if(name==='Initialize'){
                if(!a){
                    a=create(false);
                    S.write(target,{$type:memory,$struct:true,arena:a});
                }
                if(a.dead||a.blocks.length)fail('Allocator is already initialized or disposed');
                try{page(a,Math.max(131072,first))}
                catch(e){if(!a.registered)unregister(a);throw e}
                a.enable=!!second;return;
            }
            if(name==='set_Handle'){
                if(a&&a.blocks.length)fail('Cannot change a live allocator handle');
                S.write(target,{$type:memory,$struct:true,arena:first?resolve(first):null});
                return;
            }
            if(a?.dead)fail('Allocator has been unregistered','ObjectDisposedException');
            if(name==='get_IsAutoDispose')return 1;
            if(name==='get_IsCustomAllocator')return +!!a?.registered;
            if(name==='get_Handle'||name==='get_ToAllocator')return a?.registered?a.id:0;
            current(a);
            switch(name){
                case 'get_EnableBlockFree':return +a.enable;
                case 'set_EnableBlockFree':a.enable=!!first;return;
                case 'get_BlocksAllocated':return a.blocks.length;
                case 'get_InitialSizeInBytes':return a.blocks[0].bytes;
                case 'Rewind':return rewind(a);
                case 'Dispose':return a.registered?rewind(a,true):unregister(a);
                case 'AllocateNativeArray':return B.make(ns+'NativeArray`1',first,a.id,zero,stride,true);
                case 'AllocateNativeList':return B.make(ns+'NativeList`1',first,a.id,zero,stride,true);
                case 'Try':return packet(first,a.id);
            }
        }
        fail('Unknown allocator operation '+type+'.'+name,'NotSupportedException');
    }
    function withAllocator(args){
        const owner=S.get(args[1]);
        args[1]=current(owner?.arena).id;
        return args;
    }
    const automatic=id=>!!registry.get(id)?.auto;
    return {call,allocate,storage,has,automatic,arguments:withAllocator};
}
