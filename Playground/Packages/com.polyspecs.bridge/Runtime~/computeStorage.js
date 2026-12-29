// ComputeBuffer and GraphicsBuffer share byte storage. The CLR's declared
// element layout governs transfers. A structured kernel must agree with
// the bound stride, while raw and indirect arguments operate on bytes.
function polyComputeStorage(S){
    const views=polyStorageViews(S),max=16777216;
    let next=0,used=0;
    const fail=(message,type='System.ArgumentException')=>{throw S.exception(message,type)};
    const bufferType=x=>x?.$type==='ComputeBuffer'||x?.$type==='GraphicsBuffer';
    const raw=x=>x.$type==='ComputeBuffer'?x.flags&1:x.flags&32;
    function allocate(type,args){
        const graphics=type==='GraphicsBuffer',n=args.length;
        const count=graphics?args[n-2]:args[0],stride=graphics?args[n-1]:args[1];
        const flags=graphics?args[0]:args[2]??0,mode=graphics?(n===4?args[1]:flags<=3?1:0):args[3]??0;
        const bytes=count*stride;
        const valid=Number.isInteger(count)&&count>0&&Number.isInteger(stride)&&stride>0;
        if(graphics){
            const mesh=flags&3,compute=flags&496,copyOnly=(flags&12)===flags;
            if(!valid)fail('Invalid graphics buffer count or byte stride');
            if((flags&2)&&stride!==2&&stride!==4)fail('Index elements must be two or four bytes');
            if(!mesh&&!copyOnly&&stride%4)fail('Graphics buffer stride must be a multiple of four');
            if(mesh&&compute&&bytes%4)fail('Compute mesh buffers must have a multiple of four bytes');
            if((mode&1)&&(flags&8))fail('LockBufferForWrite is incompatible with CopyDestination');
        }else if(!valid||stride%4!==0||stride>2048){
            fail('Invalid buffer count or byte stride','System.ArgumentOutOfRangeException');
        }
        if(bytes>max-used)fail('GPU buffers exceed the 16 MiB working set','System.OutOfMemoryException');
        const data=new Uint8Array(bytes),counter=new Uint8Array(4);
        used+=bytes;
        return {$type:type,$gpuBuffer:true,id:++next,count,stride,flags,mode,data,counter,view:new DataView(data.buffer)};
    }
    // Both Mesh and Sprite expose the same sparse stream. A PerShape
    // record starts with its vertex, a PerVertex record with its frame.
    // Offsets are words (including the table), not byte or vertex indices.
    function blendBuffer(total,frames,layout){
        if(layout!==0&&layout!==1)fail('Invalid blend shape buffer layout');
        let n=0;
        for(const frame of frames)n+=frame.ids?frame.ids.length:frame.length/10;
        if(!n)fail('Cannot access an empty blend shape buffer');
        const header=layout?total+1:0,words=header+10*n;
        if(!Number.isSafeInteger(words)||words>max/4)
            fail('Blend buffer exceeds 16 MiB','System.OutOfMemoryException');
        const data=new Uint8Array(words*4),u=new Uint32Array(data.buffer),f=new Float32Array(data.buffer);
        const offsets=layout?new Uint32Array(total):null;
        if(layout){
            for(const row of frames){
                if(row.ids)for(const id of row.ids)offsets[id]+=10;
                else for(let j=0;j<row.length;j+=10)offsets[row[j]]+=10;
            }
            let at=header;
            for(let i=0;i<total;i++){
                const size=offsets[i];
                u[i]=offsets[i]=at;
                at+=size;
            }
            u[total]=at;
        }
        let next=0;
        for(let k=0;k<frames.length;k++){
            const frame=frames[k],split=!!frame.ids;
            const values=split?frame.values:frame;
            const count=split?frame.ids.length:values.length/10;
            for(let i=0;i<count;i++){
                const vertex=split?frame.ids[i]:values[i*10];
                const offset=layout?offsets[vertex]:next;
                u[offset]=layout?k:vertex;
                const from=split?i*9:i*10+1;
                for(let j=0;j<9;j++)f[offset+1+j]=values[from+j];
                if(layout)offsets[vertex]+=10;
                else next+=10;
            }
        }
        return {data,flags:16,stride:layout?4:40,live:true};
    }
    function meshBuffer(owner){
        if(owner.id==null)owner.id=++next;
        const {data,id,stride,flags}=owner;
        return {$type:'GraphicsBuffer',$gpuBuffer:true,owner,id,stride,flags,mode:0,
            count:data.length/stride,data,view:new DataView(data.buffer,data.byteOffset,data.byteLength)};
    }
    function requireBuffer(value,allowLock=false){
        const x=value?.$type==='GraphicsBufferHandle'?value.buffer:value;
        if(!bufferType(x)||x.$dead||x.owner&&!x.owner.live)fail('Invalid or released GPU buffer','System.ObjectDisposedException');
        if(x.lock&&!allowLock)fail('GPU buffer is mapped for writing','System.InvalidOperationException');
        return x;
    }
    function release(x){
        if(!bufferType(x)||x.$dead)return;
        if(x.lock)views.release(x.lock);
        if(!x.owner)used-=x.data.length;
        x.$dead=true;x.owner=null;x.data=null;x.view=null;x.lock=null;
    }
    function transfer(buffer,read,args,layout,record=false){
        const x=requireBuffer(buffer),[src,start=0,offset=0,total]=args;
        if(src==null)fail('Missing buffer data','System.ArgumentNullException');
        if(!layout)layout=S.doc.types?.$storage?.[S.boxes?.name(src)];
        if(!layout)fail('A GPU transfer needs an array of blittable value types');
        const codec=views.codec(layout),native=src.$buffer;
        const length=native?S.buffers.count(src):src.length;
        const count=total??length,bytes=count*codec.size,pos=offset*codec.size;
        if(![length,start,count,offset].every(Number.isInteger)||Math.min(count,start,offset)<0||
            start+count>length||pos+bytes>x.data.length)fail('GPU transfer exceeds the source or destination','System.ArgumentOutOfRangeException');
        if(native)S.buffers.check(src);
        if(read){
            if(native)S.buffers.check(src,true);
            for(let i=0;i<count;i++){
                const item=codec.read(x.view,pos+i*codec.size);
                if(native)S.buffers.put(src,i+start,item);else src[i+start]=item;
            }
            return;
        }
        if(record){
            const data=new Uint8Array(bytes);
            views.write({data},{offset:0,length:bytes},layout,src,start);
            return [buffer,data,pos];
        }
        views.write(x,{offset:pos,length:bytes},layout,src,start);
        x.owner?.commit(pos,bytes);
    }
    function begin(x,start,count,layout){
        const size=views.codec(layout).size;
        if(x.mode!==(x.$type==='ComputeBuffer'?4:1))fail('This buffer was not created for mapped writes','System.InvalidOperationException');
        if(start<0||count<0||(start+count)*size>x.data.length)fail('Write range exceeds the buffer');
        const data=new Uint8Array(count*size);
        x.lock={data,view:new DataView(data.buffer),size,pos:start*size,count};
        return views.borrow(x.lock,{offset:0,length:data.length},layout);
    }
    function end(x,count,layout){
        const lock=x.lock;
        if(!lock)fail('No write is in progress','System.InvalidOperationException');
        if(count<0||count>lock.count||views.codec(layout).size!==lock.size)fail('Invalid end of a mapped write');
        x.data.set(lock.data.subarray(0,count*lock.size),lock.pos);
        views.release(lock);x.lock=null;
        if(count)x.owner?.commit(lock.pos,count*lock.size);
    }
    function counter(x){
        requireBuffer(x);
        if(!(x.flags&(x.$type==='ComputeBuffer'?6:192)))fail('A counter requires an Append or Counter buffer');
        return x.counter;
    }
    // CopyBuffer transfers bytes between different element layouts. The
    // arguments are validated at command recording, the bytes are read at
    // execution. Mapped, disposed and replaced mesh buffers are not usable.
    function copyBuffer(source,dest,validate=false){
        if(source==null||dest==null)fail(source==null?'source':'dest','System.ArgumentNullException');
        const src=requireBuffer(source),dst=requireBuffer(dest),bytes=src.data.length;
        if(bytes!==dst.data.length)fail('CopyBuffer requires equal byte lengths');
        if(src.$type!=='GraphicsBuffer'||!(src.flags&4))fail('Source requires CopySource');
        if(dst.$type!=='GraphicsBuffer'||!(dst.flags&8))fail('Destination requires CopyDestination');
        if(validate)return;
        dst.data.set(src.data);
        dst.owner?.commit(0,bytes);
    }
    function copyCounter(src,dest,offset){
        requireBuffer(dest);
        if(offset<0||offset%4||offset+4>dest.data.length)fail('Invalid counter byte offset');
        dest.data.set(counter(src),offset);
        dest.owner?.commit(offset,4);
    }
    function call(type,name,x,args,layout){
        const [a,b,c]=args;
        if(type==='GraphicsBufferHandle'){
            const l=x||a,r=x?a:b,i=l?.buffer?.id??0,j=r?.buffer?.id??0;
            if(name==='GetHashCode')return i;
            if(name==='CompareTo')return Math.sign(i-j);
            const same=r?.$type===type&&i===j;
            return +(name==='op_Inequality'?!same:same);
        }
        switch(name){
            case '.ctor':return allocate(type,args);
            case 'Release':case 'Dispose':return release(x);
            case 'IsValid':return +(bufferType(x)&&!x.$dead&&(!x.owner||x.owner.live));
            case 'CopyCount':return copyCounter(a,b,c);
            case 'EndWrite':case 'UnlockBufferAfterWrite':return end(requireBuffer(x,true),a,layout);
        }
        requireBuffer(x,true);
        switch(name){
            case 'get_count':return x.count;
            case 'get_stride':return x.stride;
            case 'get_target':return x.flags;
            case 'get_usageFlags':return x.mode;
            case 'get_bufferHandle':return {$type:'GraphicsBufferHandle',$struct:true,buffer:x};
            case 'set_name':x.name=a;return;
            case 'SetCounterValue':return new DataView(counter(x).buffer).setUint32(0,a,true);
            case 'GetData':case 'SetData':return transfer(x,name==='GetData',args,layout);
            case 'BeginWrite':case 'LockBufferForWrite':return begin(requireBuffer(x),a,b,layout);
        }
        fail('Unknown buffer operation '+name,'System.NotSupportedException');
    }
    return {call,release,transfer,blendBuffer,meshBuffer,requireBuffer,copyCounter,copyBuffer,raw,counter,get allocated(){return used}};
}
