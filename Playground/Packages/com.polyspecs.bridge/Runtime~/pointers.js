// A managed address names a byte range of a live storage owner. Addresses
// stay relative when an array moves and cannot expose JS or process memory.
// Distinct views of the same NativeArray, pinned array or stack allocation
// share an owner and absolute byte offsets, including through P/Invoke.
function polyPointers(S){
    const codec=polyStorageViews(S).codec,limit=16*1024*1024;
    const handles=new Map(),allocations=new Set(),pinned=new Map();
    let serial=0,total=0;
    function fail(message,kind='InvalidOperationException'){throw S.exception(message,'System.'+kind)}
    function size(n){
        if(!Number.isSafeInteger(n)||n<0||n>limit)fail('Memory range exceeds the 16 MiB limit','ArgumentOutOfRangeException');
        return n;
    }
    const cells=new Map();
    function element(shape){
        if(typeof shape!=='string')return codec(shape);
        if(!cells.has(shape))cells.set(shape,codec(shape));
        return cells.get(shape);
    }
    const pointer=(region,offset=0)=>({$ptr:true,region,offset});
    const constants=new Map();
    function constant(id){
        if(!constants.has(id)){
            const bytes=new Uint8Array(S.adapter.bytes(S.doc.constantBlobs[id]));
            constants.set(id,pointer({key:bytes,begin:0,end:size(bytes.length),readOnly:true,bytes}));
        }
        return constants.get(id);
    }
    // The backing store belongs to a packet. Two views of the same event
    // compare equal and observe each other's writes until its owner expires.
    // A structured owner can expose a checked byte view without splitting
    // ownership between its regular properties and a second backing array.
    function accessor(key,n,transfer,check){
        return pointer({key,begin:0,end:size(n),transfer,check});
    }
    function borrow(bytes,key,validate){
        return pointer({key,begin:0,end:size(bytes.length),bytes,check:validate});
    }
    function native(v){
        if(v?.$ref)return local(v);
        if(v?.$ptr||!v)return v;
        if(!Number.isSafeInteger(v)||v<4294967296)fail('Address is not a native allocation');
        const base=v-(v>>>0);
        return pointer({key:base,begin:0,end:limit,native:true},v-base);
    }
    function check(p,n=0,write=false){
        if(!p?.$ptr)fail('Expected a valid memory address','NullReferenceException');
        const r=p.region;
        if(r.dead||r.pin?.released)fail('Storage has been released','ObjectDisposedException');
        if(write&&r.readOnly)fail('Cannot write to a read-only memory range');
        r.check?.(write);
        if(!Number.isSafeInteger(p.offset)||p.offset<r.begin||n>r.end-p.offset)
            fail('Memory access outside the available storage','IndexOutOfRangeException');
        return r;
    }
    // Elements may be packed and a view can cut through a field. Only
    // materialize the affected part of a typed range, then merge writes.
    function typed(key,start,count,shape,load,store,readOnly=false){
        const item=element(shape),stride=item.size;
        const begin=start*stride,end=begin+size(count*stride);
        return pointer({key,begin,end,readOnly,
            transfer(from,bytes,write){
                let cursor=0;
                const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
                while(cursor<bytes.length){
                    const pos=from+cursor,i=Math.floor(pos/stride),left=pos-i*stride;
                    const n=Math.min(bytes.length-cursor,stride-left);
                    if(!left&&n===stride){
                        if(write)store(i,item.read(view,cursor));
                        else item.write(view,cursor,load(i));
                    }else{
                        const scratch=new DataView(new ArrayBuffer(stride));
                        item.write(scratch,0,load(i));
                        const part=new Uint8Array(scratch.buffer,left,n);
                        if(write){
                            copyCells(bytes,cursor,part,0,n);
                            part.set(bytes.subarray(cursor,cursor+n));
                            store(i,item.read(scratch,0));
                        }else{
                            copyCells(part,0,bytes,cursor,n);
                            bytes.set(part,cursor);
                        }
                    }
                    cursor+=n;
                }
            }
        },begin);
    }
    function array(value,shape){
        if(value==null)return 0;
        if(value.$range)return value.$range.p;
        if(typeof value==='string')return typed(value,0,value.length+1,'UInt16',i=>value.charCodeAt(i)||0,null,true);
        if(value.$buffer){
            const owner=S.buffers.check(value);
            if(owner.origin){
                const p=add(owner.origin,value.start*owner.stride);
                const access=p.region.check;
                const length=S.buffers.count(value);
                const end=length?p.offset+(length-1)*owner.stride+owner.width:p.offset;
                return pointer({...p.region,readOnly:value.readOnly||p.region.readOnly,
                    begin:p.offset,end,check(write){access?.(write);S.buffers.check(value,write)}},p.offset);
            }
            if(element(shape).size!==owner.stride)fail('Native collection element width mismatch');
            const base=value.start;
            const p=typed(owner,base,S.buffers.count(value),shape,
                i=>S.buffers.get(value,i-base),(i,x)=>S.buffers.put(value,i-base,x),value.readOnly);
            p.region.check=write=>S.buffers.check(value,write);
            return p;
        }
        if(!Array.isArray(value)&&!ArrayBuffer.isView(value))fail('Pinning requires a blittable array','ArgumentException');
        if(!shape)shape=S.doc.pointers?.[S.boxes?.name(value)];
        if(!shape)fail('No blittable layout for the pinned object','ArgumentException');
        return typed(value,0,value.length,shape,i=>value[i],(i,x)=>S.set(value,i,x));
    }
    const localKeys=new WeakMap();
    function local(ref,shape=ref.shape){
        if(ref.$pointer!==undefined)return ref.$pointer;
        if(!shape)fail('No storage layout for this address','NotSupportedException');
        if(ref.nativeList)return add(array(ref.nativeList,shape),ref.key*element(shape).size);
        if(ref.element)return add(array(ref.owner,shape),ref.key*element(shape).size);
        let keys=localKeys.get(ref.owner);
        if(!keys)localKeys.set(ref.owner,keys=new Map());
        if(!keys.has(ref.key))keys.set(ref.key,{});
        const p=typed(keys.get(ref.key),0,1,shape,()=>S.get(ref),(i,x)=>S.write(ref,x));
        p.region.reference=ref;
        return p;
    }
    function listHeader(header,list){
        const region={key:header,begin:0,end:24,header,deferredList:list,check:write=>S.buffers.check(list,write),
            transfer(from,data,write){
                // The first field is a managed address. Only typed access
                // may read it. Never invent a numeric host address.
                if(from<8)fail('Read list pointers through typed fields','NotSupportedException');
                if(write)fail('Set list size through the typed header','NotSupportedException');
                const d=new DataView(new ArrayBuffer(24));
                d.setInt32(8,header.m_length,true);d.setInt32(12,header.m_capacity,true);d.setInt32(16,header.Allocator,true);
                data.set(new Uint8Array(d.buffer,from,data.length));
            }};
        return pointer(region);
    }
    function opaque(ref,type){
        if(!ref?.$ref)fail('Expected typed job data');
        let keys=localKeys.get(ref.owner);
        if(!keys)localKeys.set(ref.owner,keys=new Map());
        if(!keys.has(ref.key))keys.set(ref.key,{});
        return pointer({key:keys.get(ref.key),begin:0,end:0,reference:ref,type});
    }
    function mark(ref,shape,isElement=false){
        // Mono can pin either the string object (+ OffsetToStringData)
        // or its first character directly, including for an empty string.
        if(typeof ref.owner==='string'&&ref.key==='_firstChar'&&shape==='UInt16')
            return reference(array(ref.owner),shape);
        ref.shape=shape;ref.element=isElement;
        if(ref.owner.$fields)ref.$pointer=ref.owner.$fields[ref.key];
        return ref;
    }
    // A ref on the CLI stack can be used at another element width by
    // unaligned loads, stores and generic ref returns. Preserve the
    // caller's owner and element type until a new type is requested.
    function bind(value,shape){
        if(!value||value.$ptr||!value.$ref||value.shape||!shape)return value;
        return {...value,shape};
    }
    function argument(value,shape){
        if(value?.$ptr||typeof value==='number')return reference(native(value),shape);
        return value;
    }
    function retype(value,shape){
        if(!value||!shape)return value;
        if(value.$ptr)return reference(value,shape);
        if(typeof value==='number')return reference(native(value),shape);
        if(!value.shape||value.shape===shape)return bind(value,shape);
        return reference(local(value),shape);
    }
    function arithmetic(op,x,y){
        if(x?.$ref&&y?.$ref&&(!x.shape||!y.shape)&&(op==='==='||op==='!==')){
            const equal=x.owner===y.owner&&x.key===y.key;
            return equal===(op==='===');
        }
        return compare(op,convert(x),convert(y));
    }
    function convert(v,offset=0){
        if(v?.$ref)return local(v);
        if(typeof v==='string')return add(array(v),-offset);
        return v==null?0:v;
    }
    function add(p,n){
        if(p?.$ptr){
            if(!Number.isSafeInteger(n))fail('Invalid pointer offset');
            return pointer(p.region,p.offset+n);
        }
        if(n?.$ptr)return add(n,p);
        return S.i64.op('add',p,n);
    }
    function compare(op,a,b){
        if(op==='+')return add(a,b);
        if(op==='-'&&!b?.$ptr)return add(a,-b);
        const same=a?.$ptr&&b?.$ptr&&a.region.key===b.region.key;
        const equal=same?a.offset===b.offset:!a?.$ptr&&!b?.$ptr&&S.i64.compare(a||0,b||0)===0;
        if(op==='===')return equal;
        if(op==='!==')return !equal;
        if(!same&&a?.$ptr&&b?.$ptr)fail('Address arithmetic requires the same storage');
        const x=same?a.offset:a?.$ptr?1:a,y=same?b.offset:b?.$ptr?1:b;
        if(op==='-'){
            if(!same)fail('Address subtraction requires the same storage');
            return x-y;
        }
        return op==='<'?x<y:op==='<='?x<=y:op==='>'?x>y:x>=y;
    }
    // A managed pointer cell retains its owner with the destination buffer.
    // The two words make byte comparisons meaningful, but are never used
    // to look up an address. Only a complete in-scene copy moves the
    // reference. Partial writes invalidate it, even at unaligned offsets.
    const cellsByBuffer=new WeakMap(),addressIds=new WeakMap();
    let nextAddress=0;
    function idOf(p){
        const owner=p.region.key;
        const key=owner!==null&&typeof owner==='object'?owner:p.region;
        let id=addressIds.get(key);
        if(!id){
            if(nextAddress===4294967295)fail('Address number exhausted','OutOfMemoryException');
            addressIds.set(key,id=++nextAddress);
        }
        return id;
    }
    function visitCells(map,lo,hi,visit){
        if(!map?.size)return;
        if(hi-lo<map.size){
            for(let i=lo;i<hi;i++)if(map.has(i))visit(i,map.get(i));
        }else for(const [k,v] of map)if(k>=lo&&k<hi)visit(k,v);
    }
    const outgoing=new WeakSet();
    function copyToPlugin(p,data){
        outgoing.add(data.buffer);
        try{transfer(p,data)}finally{outgoing.delete(data.buffer)}
    }
    function noExport(){fail('A managed address cannot cross a native plugin boundary','NotSupportedException')}
    function copyCells(from,src,to,dst,count){
        const a=cellsByBuffer.get(from.buffer);
        let b=cellsByBuffer.get(to.buffer);
        if(!a&&!b)return;
        const start=from.byteOffset+src,at=to.byteOffset+dst;
        if(outgoing.has(to.buffer))visitCells(a,start-7,start+count,noExport);
        const hits=[];
        visitCells(a,start,start+count-7,(k,v)=>hits.push([at+k-start,v]));
        visitCells(b,at-7,at+count,k=>b.delete(k));
        if(hits.length){
            if(!b)cellsByBuffer.set(to.buffer,b=new Map());
            for(const [k,v] of hits)b.set(k,v);
        }else if(b&&!b.size)cellsByBuffer.delete(to.buffer);
    }
    function writeAddress(d,o,p){
        if(p?.$ref)p=local(p);
        if(p&&outgoing.has(d.buffer))noExport();
        const k=d.byteOffset+o;
        let slots=cellsByBuffer.get(d.buffer);
        if(p){
            if(!p.$ptr||p.region.native||typeof p.region.key==='number')fail('Expected a managed address','NotSupportedException');
            check(p);
            if(!slots)cellsByBuffer.set(d.buffer,slots=new Map());
        }
        visitCells(slots,k-7,k+8,i=>slots.delete(i));
        d.setUint32(o,p?p.offset:0,true);
        d.setUint32(o+4,p?idOf(p):0,true);
        if(p)slots.set(k,p);
    }
    function readAddress(d,o){
        const id=d.getUint32(o+4,true),offset=d.getUint32(o,true);
        if(!id&&!offset)return 0;
        const p=cellsByBuffer.get(d.buffer)?.get(d.byteOffset+o);
        if(!p||idOf(p)!==id||p.offset!==offset)fail('Invalid managed address');
        check(p);
        return p;
    }
    function transfer(p,bytes,write=false){
        if(write&&(!p?.$ptr||p.region.native)&&!p?.$ref&&cellsByBuffer.has(bytes.buffer))
            fail('Managed addresses cannot be passed to a native plugin','NotSupportedException');
        if(!bytes.length)return;
        if(p?.$ref)p=local(p);
        if(!p?.$ptr){
            if(!S.plugins?.transfer||!p)fail('Invalid native address','NullReferenceException');
            const copy=(v,i)=>{
                const a=new Uint8Array(v.buffer,v.byteOffset+i,bytes.length);
                if(write)a.set(bytes);else bytes.set(a);
            };
            return S.plugins.transfer(p,bytes.length,write?null:copy,write?copy:null);
        }
        const r=check(p,bytes.length,write);
        if(r.native)return transfer(r.key+p.offset,bytes,write);
        if(r.bytes){
            if(write){
                copyCells(bytes,0,r.bytes,p.offset,bytes.length);
                r.bytes.set(bytes,p.offset);
            }else{
                copyCells(r.bytes,p.offset,bytes,0,bytes.length);
                bytes.set(r.bytes.subarray(p.offset,p.offset+bytes.length));
            }
        }else r.transfer(p.offset,bytes,write);
    }
    // A borrowed range preserves the owner's identity and liveness, but
    // cannot be freed independently or used to reach an adjacent record.
    function window(p,n,readOnly=false){
        if(!p?.$ptr)p=native(p);
        const source=check(p,size(n));
        return pointer({key:source.key,begin:p.offset,end:p.offset+n,readOnly:readOnly||source.readOnly,
            check:write=>check(p,n,write),
            transfer:(at,data,write)=>transfer(pointer(source,at),data,write)},p.offset);
    }
    function bytes(p,n){
        const a=new Uint8Array(size(n));
        transfer(p,a);
        return a;
    }
    function load(p,shape){
        if(p?.region?.header&&p.offset===0){
            check(p);
            if(shape==='Allocation')return p.region.header.Ptr;
            if(shape?.[1]===p.region.header.$type)return {...p.region.header};
        }
        if(p?.$ref){
            if(!shape||!p.shape||p.shape===shape)return S.val(S.get(p));
            p=local(p);
        }
        if(!shape)fail('Memory read has no storage type');
        const cell=element(shape);
        return cell.read(new DataView(bytes(p,cell.size).buffer),0);
    }
    function store(p,shape,value){
        if(p?.$ref){
            if(!shape||!p.shape||p.shape===shape)return S.write(p,value);
            p=local(p);
        }
        if(!shape)fail('Memory write has no storage type');
        const cell=element(shape),data=new Uint8Array(cell.size);
        cell.write(new DataView(data.buffer),0,value);
        transfer(p,data,true);
    }
    function reference(p,shape){
        if(!p)return nullRef();
        const ref=S.ref({get value(){return Array.isArray(shape)?receiver(p,shape):load(p,shape)},
            set value(x){store(p,shape,x)}},'value');
        ref.$pointer=p;ref.shape=shape;return ref;
    }
    // Field addresses in an explicit union point into the same storage even
    // when the whole value is reassigned through another reference. Keep the
    // owner's checks and identity, including array stride and pin lifetime.
    function alias(owner,shape,offset){
        if(!owner)fail('Null field owner','NullReferenceException');
        if(!shape?.[3]||!Number.isSafeInteger(offset)||offset<0||offset>=shape[0])
            fail('Invalid field offset','ArgumentOutOfRangeException');
        let p;
        if(owner.$ref)p=owner.$pointer??owner.owner?.$fields?.[owner.key]??local(owner,shape);
        else if(owner.$ptr||typeof owner==='number')p=native(owner);
        else {
            const data=owner.$inline??=new Uint8Array(size(shape[0]));
            p=pointer({key:data,begin:0,end:data.length,bytes:data});
        }
        check(p,shape[0]);
        return offset?add(p,offset):p;
    }
    function receiver(p,shape,fieldAddress=false){
        if(shape?.[1]==='System.Nullable`1')return load(p,shape);
        if(p?.region?.header&&p.offset===0&&p.region.header.$type===shape?.[1]){check(p);return p.region.header}
        if(!p?.$ptr&&typeof p!=='number'){
            const obj=S.get(p);
            // A reference to the first field of sequential storage may
            // back a span over its siblings. Retain the containing record's
            // bounds and write back through the original checked location.
            if(!shape[3]){
                if(!fieldAddress||obj==null||obj.$fields)return obj;
                if(p?.$ref)p=local(p,shape);
                else p=typed(obj,0,1,shape,()=>obj,(_,x)=>Object.assign(obj,x));
            }else if(p?.$pointer)p=p.$pointer;
            else {
                const bytes=obj.$inline??=new Uint8Array(size(shape[0]));
                p=pointer({key:bytes,begin:0,end:bytes.length,bytes});
            }
        }
        if(shape[4])return load(p,shape);
        const obj={$struct:true,$type:shape[1]};
        if(shape[5]){
            // A packed value can have overlapping fields. Reading and writing
            // through the codec preserves the other bits of a shared word.
            for(const key of Object.keys(load(p,shape))){
                if(key[0]==='$')continue;
                Object.defineProperty(obj,key,{enumerable:true,
                    get:()=>load(p,shape)[key],
                    set:value=>{const row=load(p,shape);row[key]=value;store(p,shape,row)}});
            }
            return obj;
        }
        if(shape[3])Object.defineProperty(obj,'$inline',{get:()=>bytes(p,shape[0])});
        Object.defineProperty(obj,'$fields',{value:{}});
        for(const [key,offset,type] of shape[2]){
            const address=obj.$fields[key]=add(p,offset);
            Object.defineProperty(obj,key,{get:()=>Array.isArray(type)?receiver(address,type):load(address,type),set:x=>store(address,type,x),enumerable:true});
        }
        return obj;
    }
    function stack(n){
        const key={};
        return pointer({key,begin:0,end:size(n),bytes:new Uint8Array(n)});
    }
    // Persistent context storage counts against the same allocation
    // budget. It has no public allocator handle and cannot be freed early.
    function permanent(n){
        if(size(n)>limit-total)fail('Unsafe allocations exceed the 16 MiB limit','OutOfMemoryException');
        const p=stack(n);
        total+=n;
        return p;
    }
    // A suballocation shares its page's byte storage and budget. It has
    // a distinct lifetime, so recycling a page cannot revive an old token.
    function lease(page,start,n,allocator,expire){
        const r=check(page,start+size(n),true);
        if(!allocations.has(r)||page.offset||start<0||!Number.isSafeInteger(start)||r.lease||!expire)
            fail('Invalid backing allocation');
        const p=pointer({key:{},begin:0,end:n,bytes:r.bytes.subarray(start,start+n),allocator,lease:expire});
        allocations.add(p.region);
        return p;
    }
    function alloc(n,alignment,allocator){
        if(S.arenas&&Number.isInteger(allocator)&&(allocator&65535)>=64)
            return S.arenas.allocate(allocator,size(n),alignment);
        if(!Number.isInteger(allocator)||allocator<2||allocator>4||!Number.isInteger(alignment)||alignment<0||alignment>65536||(alignment&(alignment-1)))fail('Invalid allocation parameters','ArgumentException');
        if(size(n)>limit-total)fail('Unsafe allocations exceed the 16 MiB limit','OutOfMemoryException');
        const p=stack(n);
        p.region.allocator=allocator;
        allocations.add(p.region);total+=n;
        return p;
    }
    // A serialized list header contains an offset and a Lens-local allocation
    // number. Only owned, live storage has a number. Never encode native,
    // pinned, borrowed or stack addresses, or resolve them through plugins.
    const records=new Map();
    let nextAllocation=0;
    function encode(d,o,p){
        if(!p){
            d.setUint32(o,0,true);d.setUint32(o+4,0,true);return;
        }
        if(!p.$ptr||!allocations.has(p.region))fail('Address does not belong to a live allocation');
        const r=check(p,0);
        if(!r.record){
            if(nextAllocation===4294967295)fail('Allocation id exhausted','OutOfMemoryException');
            r.record=++nextAllocation;
            records.set(r.record,r);
        }
        d.setUint32(o,p.offset,true);d.setUint32(o+4,r.record,true);
    }
    function decode(d,o){
        const id=d.getUint32(o+4,true),offset=d.getUint32(o,true);
        if(!id&&!offset)return 0;
        const r=records.get(id);
        if(!r)fail('Allocation is missing or released','ObjectDisposedException');
        const p=pointer(r,offset);
        check(p,0);
        return p;
    }
    function release(p,allocator){
        if(!p)return;
        if(!p.$ptr||p.offset||p.region.allocator!==allocator||!allocations.delete(p.region))fail('Invalid allocation base or allocator');
        if(p.region.record)records.delete(p.region.record);
        const r=p.region,bytes=r.bytes;
        if(r.lease){
            const cells=cellsByBuffer.get(bytes.buffer),at=bytes.byteOffset;
            visitCells(cells,at-7,at+bytes.length,k=>cells.delete(k));
            const expire=r.lease;
            r.lease=null;expire();
        }else total-=r.end;
        r.dead=true;r.bytes=null;
    }
    function endFrame(){for(const r of allocations)if(r.allocator===2)release(pointer(r),2)}
    function gc(name,owner,args){
        const self=S.get(owner),[a,b]=args;
        const token=v=>v?.token||0;
        const handle=n=>({$type:'System.Runtime.InteropServices.GCHandle',$struct:true,token:n});
        const record=n=>{if(!handles.has(n))fail('GC handle is not allocated');return handles.get(n)};
        switch(name){
            case 'Alloc':{
                if(b!=null&&b!==2&&b!==3)fail('Weak handles require host GC integration','NotSupportedException');
                const native=!!S.doc.plugins?.native;
                const id=native?S.plugins.memory('AllocHGlobal',[1]):++serial;
                handles.set(id,{target:a,pin:b===3,native});return handle(id);
            }
            case 'Free':{
                const id=token(self),r=record(id);
                r.released=true;
                if(r.native)S.plugins.memory('FreeHGlobal',[id]);
                handles.delete(id);self.token=0;return;
            }
            case 'get_IsAllocated':return +!!token(self);
            case 'get_Target':return record(token(self)).target;
            case 'set_Target':{
                const r=record(token(self));r.target=a;return;
            }
            case 'AddrOfPinnedObject':{
                const r=record(token(self));
                if(!r.pin)fail('The object is not pinned');
                const p=array(r.target);
                if(p)p.region.pin=r;
                return p;
            }
            case 'ToIntPtr':return token(a);
            case 'op_Explicit':if(a?.token!=null)return token(a); // fall through
            case 'FromIntPtr':if(!a)fail('GC handle is zero');record(a);return handle(a);
            case 'Equals':return +(token(self)===token(a?.$box?a.value:a));
            case 'op_Equality':return +(token(a)===token(b));
            case 'op_Inequality':return +(token(a)!==token(b));
            case 'GetHashCode':return token(self)|0;
        }
        fail('Unsupported GCHandle operation '+name,'NotSupportedException');
    }
    // System.Buffer offsets are measured in bytes even for multidimensional
    // arrays. Resolve the declared primitive storage, including enum arrays.
    const primitive={Boolean:'Byte',Char:'UInt16',Byte:'Byte',SByte:'SByte',
        Int16:'Int16',UInt16:'UInt16',Int32:'Int32',UInt32:'UInt32',
        Int64:'Int64',UInt64:'UInt64',Single:'Single',Double:'Double'};
    function bufferRegion(x){
        if(!x)fail('An array is required','ArgumentNullException');
        const name=S.boxes?.name(x);
        let shape=S.doc.pointers?.[name];
        if(!shape&&name?.startsWith('System.'))shape=primitive[name.substring(7).split('[')[0]];
        if(!shape&&x instanceof Uint8Array)shape='Byte';
        if(typeof shape!=='string'||!Object.prototype.hasOwnProperty.call(primitive,shape))
            fail('Expected an array of primitives','ArgumentException');
        return array(x,shape);
    }
    function buffer(name,[a,b,c,d,e]){
        if(name==='MemoryCopy'){
            const cap=Number(c?.$i64?S.i64.string(c,false):c),count=Number(d?.$i64?S.i64.string(d,false):d);
            if(count>cap||count<0)fail('Invalid copy size','ArgumentOutOfRangeException');
            if(count)transfer(b,bytes(a,count),true);
            return;
        }
        const p=bufferRegion(a),len=p.region.end-p.offset;
        if(name==='ByteLength'||name==='_ByteLength')return len;
        if(name==='GetByte'||name==='SetByte'){
            if(!Number.isInteger(b)||b<0||b>=len)fail('Invalid byte index','ArgumentOutOfRangeException');
            if(name==='GetByte')return load(add(p,b),'Byte');
            return store(add(p,b),'Byte',c);
        }
        const q=bufferRegion(c);
        if(b<0||d<0||e<0)fail('Offsets and count cannot be negative','ArgumentOutOfRangeException');
        if(b>len-e||d>q.region.end-q.offset-e)fail('Invalid offset or count','ArgumentException');
        transfer(add(q,d),bytes(add(p,b),e),true);
        if(name==='InternalBlockCopy')return 1;
    }
    // Null byrefs may be passed and compared. Dereferencing one is a
    // managed failure. Test for it before resolving a backing allocation.
    function nullRef(){
        const fault=()=>fail('Null reference','NullReferenceException');
        const result=S.ref({get value(){return fault()},set value(x){fault()}},'value');
        result.$pointer=0;
        return result;
    }
    function managed(name,args,shape,other,returnsPointer=false,slot=0){
        const [a,b,c]=args;
        const isNull=x=>x==null||x===0||x?.$pointer===0;
        const point=x=>x?.$ref?local(x,shape):native(x);
        const asRef=(p,t)=>p?reference(p,t):nullRef();
        switch(name){
            case 'NullRef':return nullRef();
            case 'IsNullRef':return +isNull(a);
            case 'AsPointer':return point(a);
            case 'AsRef':return asRef(point(a),shape);
            case 'As':return asRef(point(a),other);
            case 'Read':case 'ReadUnaligned':return load(a,shape);
            case 'Write':case 'WriteUnaligned':return store(a,shape,b);
            case 'Copy':return transfer(point(a),bytes(point(b),element(shape).size),true);
            case 'CopyBlock':case 'CopyBlockUnaligned':return utility('MemCpy',args);
            case 'InitBlock':case 'InitBlockUnaligned':return utility('MemSet',args);
            case 'AreSame':case 'ByteOffset':case 'IsAddressGreaterThan':case 'IsAddressLessThan':{
                const op=name==='AreSame'?'===':name==='ByteOffset'?'-':name==='IsAddressGreaterThan'?'>':'<';
                if(slot&&!isNull(a)&&!isNull(b)){
                    if(op==='===')return +(a.owner===b.owner&&a.key===b.key);
                    if(a.owner!==b.owner||!a.element||!b.element)fail('Reference slots have different owners','NotSupportedException');
                    return op==='-'?(b.key-a.key)*slot:op==='>'?+(a.key>b.key):+(a.key<b.key);
                }
                if(isNull(a)||isNull(b)){
                    if(op==='===')return +(isNull(a)===isNull(b));
                    if(op==='-'&&isNull(a)!==isNull(b))fail('Reference has no common allocation','NotSupportedException');
                    return op==='>'?+(!isNull(a)&&isNull(b)):op==='<'?+(isNull(a)&&!isNull(b)):0;
                }
                const left=point(a),right=point(b);
                return op==='-'?compare('-',right,left):+compare(op,left,right);
            }
            case 'Add':case 'Subtract':case 'AddByteOffset':case 'SubtractByteOffset':{
                const n=b?.$i64?Number(S.i64.string(b,false)):b;
                const delta=n*(name.endsWith('ByteOffset')?1:slot||element(shape).size)*(name.startsWith('Subtract')?-1:1);
                if(!Number.isSafeInteger(delta))fail('Invalid managed offset','ArgumentOutOfRangeException');
                if(!delta)return a;
                if(isNull(a))fail('Cannot offset a null reference','NullReferenceException');
                if(slot){
                    if(!a.element||delta%slot)fail('A managed reference requires a whole array slot','NotSupportedException');
                    const key=a.key+delta/slot;
                    if(key<0||key>=a.owner.length)fail('Invalid reference slot','IndexOutOfRangeException');
                    return S.ref(a.owner,key,undefined,true);
                }
                const p=add(point(a),delta);
                return returnsPointer?p:reference(p,shape);
            }
            default:fail('Unknown managed memory operation '+name,'NotSupportedException');
        }
    }
    function utility(name,args,shape,other){
        const [a,b,c,d,e,f]=args;
        switch(name){
            case 'GetUnsafePtr':case 'GetUnsafeReadOnlyPtr':case 'GetUnsafeBufferPointerWithoutChecks':case 'GetUnsafePtrWithoutChecks':{
                const value=S.get(a);
                // Pin the current allocation identity. A new capacity must not
                // silently retarget an already issued pointer to a new list.
                const p=array(value?.$type==='Unity.Collections.NativeList`1'?
                    {...value,generation:S.buffers.check(value).generation}:value,shape);
                if(p&&name==='GetUnsafeReadOnlyPtr')p.region.readOnly=true;
                return p;
            }
            case 'Allocate':
                if(!Number.isInteger(b)||b<=0||!Number.isInteger(d)||d<0)
                    fail('Invalid element size or count','ArgumentOutOfRangeException');
                return alloc(b*d,c,a);
            case 'Malloc':case 'MallocTracked':return alloc(a,b,c);
            case 'Free':case 'FreeTracked':return release(a,b);
            case 'MemMove':case 'MemCpy':return transfer(a,bytes(b,c),true);
            case 'MemSet':case 'MemClear':return transfer(a,new Uint8Array(size(name==='MemSet'?c:b)).fill(name==='MemSet'?b:0),true);
            case 'MemSwap':{
                const x=bytes(a,c),y=bytes(b,c);
                transfer(a,y,true);transfer(b,x,true);return;
            }
            case 'MemCmp':{
                const x=bytes(a,c),y=bytes(b,c);
                for(let i=0;i<c;i++)if(x[i]!==y[i])return x[i]-y[i];
                return 0;
            }
            case 'MemCpyStride':{
                size(e*f);size(f);
                for(let i=0;i<f;i++)transfer(add(a,b*i),bytes(add(c,i*d),e),true);
                return;
            }
            case 'MemCpyReplicate':{
                const part=bytes(b,c),result=new Uint8Array(size(c*d));
                if(!part.length)return;
                for(let i=0;i<result.length;i+=part.length){
                    copyCells(part,0,result,i,part.length);
                    result.set(part,i);
                }
                return transfer(a,result,true);
            }
            case 'ReadArrayElement':return load(add(a,b*element(shape).size),shape);
            case 'WriteArrayElement':return store(add(a,b*element(shape).size),shape,c);
            case 'ReadArrayElementWithStride':return load(add(a,b*c),shape);
            case 'WriteArrayElementWithStride':return store(add(a,b*c),shape,d);
            case 'CopyPtrToStructure':return S.write(b,load(a,shape));
            case 'CopyStructureToPtr':return store(b,shape,S.get(a));
            case 'AddressOf':return local(a,shape);
            case 'AsRef':return reference(a,shape);
            case 'As':return reference(local(a,shape),other);
            case 'ArrayElementAsRef':return reference(add(a,b*element(shape).size),shape);
            case 'PinGCArrayAndGetDataAddress':{
                const id=++serial,p=array(a),r={};
                if(p)p.region.pin=r;
                pinned.set(id,r);S.write(b,id);return p;
            }
            case 'ReleaseGCObject':{
                const r=pinned.get(a);if(!r)fail('Invalid pinned object');
                r.released=true;pinned.delete(a);return;
            }
            case 'IsValidAllocator':return +(a>=2);
            case 'EnumEquals':return +(S.i64.compare(a,b)===0);
            case 'EnumToInt':return a|0;
        }
        fail('Unsupported memory operation '+name,'NotSupportedException');
    }
    // Never scan beyond a live owner's extent. A plugin validates each
    // access itself, so fetch one unit at a time for native addresses.
    function terminated(p,width){
        const owner=check(p);
        const length=Math.floor(Math.min(limit,owner.end-p.offset)/width);
        const step=owner.native?1:512;
        for(let base=0;base<length;base+=step){
            const block=bytes(add(p,base*width),Math.min(step,length-base)*width);
            for(let k=0;k<block.length;k+=width)
                if(!block[k]&&(width===1||!block[k+1]))return base+k/width;
        }
        fail('No terminating zero within storage','ArgumentException');
    }
    // C# char* constructors use UTF-16 code units, including unpaired
    // surrogates. Check the whole range against the original owner before
    // copying data. No host or arbitrary numeric address is dereferenced.
    function readString(p,start=0,count){
        if(!Number.isInteger(start)||start<0||count!==undefined&&(!Number.isInteger(count)||count<0))
            fail('Invalid string range','ArgumentOutOfRangeException');
        if(!count&&count!==undefined)return '';
        if(!p){
            if(count===undefined)return '';
            fail('Pointer startIndex and length do not refer to a valid string.','ArgumentOutOfRangeException');
        }
        p=add(p,2*start);
        let result='';
        if(count===undefined)count=terminated(p,2);
        if(!count)return '';
        const raw=bytes(p,2*count);
        const block=new Uint16Array(Math.min(1024,count));
        for(let base=0;base<count;base+=block.length){
            const n=Math.min(block.length,count-base);
            for(let i=0,k=base*2;i<n;i++,k+=2)block[i]=raw[k]+256*raw[k+1];
            result+=String.fromCharCode(...block.subarray(0,n));
        }
        return result;
    }
    return {lease,argument,accessor,borrow,typed,opaque,listHeader,encode,decode,readAddress,writeAddress,copyToPlugin,window,readString,terminated,buffer,permanent,constant,bind,retype,arithmetic,width:shape=>element(shape).size,native,mark,array,reference,alias,receiver,managed,utility,stack,compare,add,local,convert,load,store,bytes,transfer,gc,endFrame,check};
}
