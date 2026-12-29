// Read back a snapshot of the game's GPU storage. Rendering and transfer
// are distinct operations. A texture's pending CPU edits are invisible to
// the request until Apply. No panel or camera environment can be sampled.
function polyReadback(M,S){
    const fmt=polyPixelFormat(M,S),views=polyStorageViews(S);
    const limit=16777216,requests=new Set(),requestType='Rendering.AsyncGPUReadbackRequest';
    let used=0,closed=false;
    const error=(text,type='ArgumentException')=>{throw S.exception(text,'System.'+type)};
    const bad=text=>error(text,'InvalidOperationException');
    function budget(size){
        if(!Number.isSafeInteger(size)||size<=0)error('Invalid readback length');
        if(size>limit-used||requests.size>=4096)error('Readback staging exceeds the 16 MiB or request limit','OutOfMemoryException');
    }
    function source(t,m){
        if(!t||t.$dead)error('Missing source texture','ArgumentNullException');
        if(t.panel)bad('Use an explicit, game-owned render target');
        if(!Number.isInteger(m)||m<0)error('Invalid readback mip level');
        m+=S.host?.mipLimit(t)||0;
        if(m>=(t.mipmapCount||1))error('Invalid readback mip level');
        let bytes,format=t.uploaded&&t.$uploadFormat||t.format,srgb=t.sRGB,width=t.width,height=t.height,depth=1,integer=0;
        if(t.dimension===4&&!t.target&&!t.gpuFaces)S.cubes.image(t);
        if(t.gpuLayout&&!t.uploaded){
            const {levels,blockWidth,blockHeight,stride}=t.gpuLayout;
            const l=levels[m];
            const bytes=S.pixels.unpack(t,t.byteCount).subarray(l.offset,l.offset+l.length);
            // A native texture can have a different channel layout than
            // its import setting (for example RGB24 backed by RGBA).
            let nativeFormat;
            try{nativeFormat=fmt.formatOf(t.graphicsFormat)[0]}catch(e){if(!e.managed)throw e}
            return {width:l.width,height:l.height,depth:1,format:nativeFormat,
                bytes:l.length,integer:nativeFormat?0:stride,stride,blockWidth,blockHeight,
                graphicsFormat:t.graphicsFormat,data:bytes,view:new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)};
        }
        if(t.readable&&!t.uploaded&&!t.target&&!t.$volume&&t.byteCount>0&&!t.data)S.pixels.prepare(t);
        if(m&&t.target&&S.transfers){
            const level=S.transfers.download(t,m);
            ({width,height,format,depth,data:bytes}=level);
            if(format===9||format===63)srgb=false;
        }else if(t.dimension===4&&(t.target||t.gpuFaces)){
            width=height=Math.max(1,t.width>>m);depth=6;
            bytes=S.cubes.download(t,m);format=4;
        }else if(t.target){
            if(m)bad('The render target must contain the requested mip');
            depth=t.volumeDepth||1;
            if(t.computePixels){
                bytes=t.computePixels;
                const layout=S.compute.images.layout(t.computeId);
                format=layout.format;
                if(!format)integer=layout.stride;
            }else{
                if(depth!==1)bad('The volume has no completed GPU output');
                if(t.channel&&t.cpu){
                    bytes=new Uint8Array(t.channel.buffer,t.channel.byteOffset,t.channel.byteLength);
                    format=t.channel.BYTES_PER_ELEMENT===2?9:63;srgb=false;
                }else{bytes=S.targets.data(t);format=4}
            }
        }else if(t.$volume||t.uploaded){
            const level=(t.uploadLevels||t.levels)[m];
            width=level.width;height=level.height;depth=level.depth||1;
            if(!t.uploaded)bad('Upload texture data before requesting its contents');
            bytes=t.uploaded.subarray(level.offset,level.offset+level.length);
        }else{
            if(m)bad('Upload this texture mip before requesting its contents');
            bytes=S.targets.data(t);format=4;
        }
        const plan=integer?{stride:integer,bytes:width*height*integer}:fmt.plan(width,height,format,1,srgb);
        if(bytes.length!==plan.bytes*depth)bad('Stored image dimensions changed');
        return {...plan,width,height,depth,integer,format,graphicsFormat:integer?t.graphicsFormat:plan.graphicsFormat,
            data:bytes,view:new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)};
    }
    function rgba(t){
        const layer=source(t,0);
        if(!layer.format)bad('No RGBA conversion for this GPU format');
        if(layer.format===4)return layer.data;
        if(layer.width*layer.height>4194304)bad('RGBA staging exceeds 16 MiB');
        const bytes=new Uint8Array(layer.width*layer.height*4);
        const mip={offset:0,width:layer.width,height:layer.height};
        for(let i=0,j=0;i<layer.width*layer.height;i++){
            const p=fmt.read(layer,mip,i);
            bytes[j++]=fmt.q8(p.r);bytes[j++]=fmt.q8(p.g);
            bytes[j++]=fmt.q8(p.b);bytes[j++]=fmt.q8(p.a);
        }
        return bytes;
    }
    function image(t,args,kind){
        const src=source(t,args[0]??0);
        const [x,w,y,h,z,d]=args.length>=7?args.slice(1):[0,src.width,0,src.height,0,src.depth];
        if(![x,y,z,w,h,d].every(Number.isInteger)||Math.min(x,y,z)<0||Math.min(w,h,d)<1||
            x+w>src.width||y+h>src.height||z+d>src.depth)error('Texture region is outside the requested mip');
        const format=args[args.length-1];
        const same=!kind||kind==='g'&&format===src.graphicsFormat||kind==='t'&&format===src.format;
        const target=same?src.format:kind==='t'?format:fmt.formatOf(format)[0];
        const packed=fmt.compressed(src.format),identical=target===src.format;
        if(src.integer&&!same)bad('Integer compute images require a matching readback format');
        if(!identical&&fmt.compressed(target))bad('Compressed readback needs a matching source format');
        const blockWidth=src.blockWidth??(packed?4:1),blockHeight=src.blockHeight??(packed?4:1);
        const plan=src.integer?{stride:src.integer,bytes:Math.ceil(w/blockWidth)*Math.ceil(h/blockHeight)*src.integer}:
            fmt.plan(w,h,target,1,false);
        budget(plan.bytes*d);
        const data=new Uint8Array(plan.bytes*d);
        if(identical){
            if(x%blockWidth||y%blockHeight||w%blockWidth&&x+w!==src.width||h%blockHeight&&y+h!==src.height)
                error('Compressed texture readback requires aligned blocks');
            const stride=Math.ceil(src.width/blockWidth)*src.stride,n=Math.ceil(w/blockWidth)*src.stride;
            for(let k=0;k<d;k++){
                let offset=src.bytes*(k+z)+stride*(y/blockHeight)+(x/blockWidth)*src.stride;
                for(let j=0;j<Math.ceil(h/blockHeight);j++,offset+=stride)
                    data.set(src.data.subarray(offset,offset+n),k*plan.bytes+j*n);
            }
        }else{
            const dst={...plan,data,view:new DataView(data.buffer)};
            const level={offset:0,width:src.width,height:src.height};
            let out=0;
            for(let k=z;k<z+d;k++){
                level.offset=k*src.bytes;
                for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++){
                    const c=fmt.read(src,level,j*src.width+i);
                    fmt.write(dst,plan.levels[0],out++,c.r,c.g,c.b,c.a);
                }
            }
        }
        return {width:w,height:h,depth:d,data};
    }
    function buffer(input,args){
        const b=S.compute.storage.requireBuffer(input);
        const [count=b.data.length,offset=0]=args;
        if(!Number.isInteger(offset)||!Number.isInteger(count)||offset<0||offset+count>b.data.length)
            error('GPU buffer readback exceeds the requested byte range','ArgumentOutOfRangeException');
        budget(count);
        return {width:count,height:1,depth:1,data:b.data.slice(offset,offset+count)};
    }
    // Retain a bounded view over the caller's allocation. The lock ends
    // before a callback or awaited continuation can inspect the data.
    function acquire(r,dst,layout){
        const b=S.buffers.check(dst,true);
        if(b.allocator===2||b.allocator===3)error('Readback requires persistent storage');
        const codec=views.codec(layout);
        if(codec.size!==b.stride||S.buffers.count(dst)*codec.size<r.data.length)
            error('Destination is too short or has the wrong stride');
        r.output={dst:M.copy(dst),block:b,codec,layout:JSON.stringify(layout)};
        b.readback=r;
    }
    function unlock(r){
        const block=r.output?.block;
        if(block?.readback===r)block.readback=null;
    }
    function transfer(r){
        const {dst,codec}=r.output;
        S.buffers.check(dst,true);
        let pos=0,i=0;
        for(;pos+codec.size<=r.data.length;pos+=codec.size,i++)S.buffers.put(dst,i,codec.read(r.view,pos));
        if(pos<r.data.length){
            const last=new Uint8Array(codec.size),view=new DataView(last.buffer);
            codec.write(view,0,S.buffers.get(dst,i));
            last.set(r.data.subarray(pos));
            S.buffers.put(dst,i,codec.read(view,0));
        }
    }
    // GetData<U> can reinterpret an output written into NativeArray<T>.
    // Read and patch the overlapping elements so both views stay coherent
    // even at a partial element boundary or nonzero NativeSlice offset.
    function mirror(r,codec,offset,count,layout){
        const o=r.output,size=o.codec.size,id=JSON.stringify(layout);
        const same=o.layout===id&&offset%size===0,key=offset+':'+count+':'+id;
        if(!r.views)r.views=new Map();
        const cached=r.views.get(key);
        if(cached)return {...cached};
        // Reuse the staging bytes for reinterpretation. This keeps padding
        // between struct fields intact. Only an incomplete destination element
        // needs a scratch buffer to preserve bytes beyond the readback.
        function access(i,write,value){
            const pos=offset+i*codec.size;
            const start=Math.floor(pos/size),stop=Math.ceil((pos+codec.size)/size);
            if(same)return write?S.buffers.put(o.dst,start,value):S.buffers.get(o.dst,start);
            const end=r.data.length;
            for(let j=start;j<stop;j++){
                const at=j*size,entry=S.buffers.get(o.dst,j);
                if(at+size<=end)o.codec.write(r.view,at,entry);
                else{
                    if(!o.tail){
                        o.bytes=new Uint8Array(size);
                        o.tail=new DataView(o.bytes.buffer);
                    }
                    o.bytes.set(r.data.subarray(at));
                    o.codec.write(o.tail,0,entry);
                    r.data.set(o.bytes.subarray(0,end-at),at);
                }
            }
            if(!write)return codec.read(r.view,pos);
            codec.write(r.view,pos,value);
            for(let j=start;j<stop;j++){
                const at=j*size;
                if(at+size<=end)S.buffers.put(o.dst,j,o.codec.read(r.view,at));
                else{
                    o.bytes.set(r.data.subarray(at));
                    S.buffers.put(o.dst,j,o.codec.read(o.tail,0));
                }
            }
        }
        const data={length:count,loadItem:i=>access(i,false),storeItem:(i,v)=>access(i,true,v)};
        const array=S.buffers.borrow(data,codec.size);
        r.views.set(key,array);
        return {...array};
    }
    function release(r){
        unlock(r);
        views.release(r);
        used-=r.data.length;
        requests.delete(r);
        r.expired=r.done=r.error=true;
        r.view=r.data=r.output=r.callback=r.awaiter=null;
    }
    const handle=r=>({$type:requestType,$struct:true,request:r});
    function finish(r){
        if(!r||r.done)return;
        r.done=true;r.completed=S.time.frameCount;
        unlock(r);
        if(r.output){
            try{transfer(r)}
            catch(e){r.error=true}
        }
        const cb=r.callback,a=r.awaiter;
        r.callback=r.awaiter=null;
        try{
            if(cb)S.broadcast(cb,[handle(r)]);
            if(a)S.awaits.finish(a,handle(r),null,true);
        }catch(e){S.reportCallback(e,'AsyncGPUReadback')}
    }
    function tick(){
        const scheduled=Array.from(requests);
        for(const r of scheduled)if(r.done&&r.completed<S.time.frameCount)release(r);
        for(const r of scheduled)if(!r.done&&r.frame<S.time.frameCount)finish(r);
    }
    function issue(args,mode){
        if(closed)bad('Readback after shutdown');
        const offset=mode.into?1:0,src=args[offset];
        const params=args.slice(offset+1,mode.async?args.length:args.length-1);
        if(!src)error('Missing readback source','ArgumentNullException');
        const info=mode.texture?image(src,params,mode.format):buffer(src,params);
        const r={...info,$type:'$readback',frame:S.time.frameCount,force:true,done:false,error:false,
            view:new DataView(info.data.buffer,info.data.byteOffset,info.data.byteLength)};
        if(mode.into)acquire(r,args[0],mode.layout);
        if(mode.async)r.awaiter=S.awaits.make(true);
        else r.callback=args[args.length-1];
        used+=r.data.length;
        requests.add(r);
        return r.awaiter||handle(r);
    }
    function call(name,x,args,mode){
        const r=x?.request;
        switch(name){
            case 'WaitAllAsyncReadbackRequests':case 'WaitAllRequests':
                for(const item of Array.from(requests))finish(item);
                return;
            case 'get_done':return +(!r||r.done);
            case 'get_hasError':return +(!r||r.error);
            case 'get_layerDataSize':return r?.done&&!r.error?r.data.length/r.depth:0;
            case 'get_layerCount':case 'get_depth':return !r||r.expired?0:r.depth;
            case 'get_width':case 'get_height':return !r||r.expired?0:r[name.slice(4)];
            case 'get_forcePlayerLoopUpdate':return +!!r?.force;
            case 'set_forcePlayerLoopUpdate':if(r)r.force=!!args[0];return;
            case 'Update':if(r&&r.frame<S.time.frameCount)finish(r);return;
            case 'WaitForCompletion':finish(r);return;
            case 'GetData':{
                if(!r?.done||r.error)bad('Cannot access the data as it is not available');
                const layer=args[0]??0;
                if(!Number.isInteger(layer)||layer<0||layer>=r.depth)error('Layer index is out of range');
                const bytes=r.data.length/r.depth,offset=layer*bytes;
                const codec=views.codec(mode.layout),count=Math.floor(bytes/codec.size);
                if(r.output)return mirror(r,codec,offset,count,mode.layout);
                return views.borrow(r,{offset,length:count*codec.size},mode.layout);
            }
        }
        if(!name.startsWith('Request')||!mode)bad('Unknown GPU readback operation '+name);
        return issue(args,mode);
    }
    function close(){
        closed=true;
        for(const r of requests)release(r);
    }
    return {call,close,tick,rgba,get bytes(){return used}};
}
