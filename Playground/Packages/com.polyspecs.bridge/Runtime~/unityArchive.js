// UnityFS block container. All sizes and offsets are relative to the
// selected bundle, including files starting at a nonzero stream offset.
function polyUnityArchive(native,decode,fail){
    const limit=32*1024*1024,metadataLimit=4*1024*1024;
    function require(ok,message='Invalid AssetBundle data'){
        if(!ok)fail(message);
    }
    function reader(bytes,little=false){
        const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
        let at=0;
        function goto(n){
            require(Number.isSafeInteger(n)&&n>=0&&n<=bytes.length,'Truncated AssetBundle');
            at=n;
        }
        function advance(n){
            const start=at;
            require(Number.isSafeInteger(n)&&n>=0&&n<=bytes.length-start,'Truncated AssetBundle');
            at+=n;return start;
        }
        const skip=n=>{advance(n)};
        const raw=n=>bytes.subarray(advance(n),at);
        function string(max=4096){
            const begin=at;
            while(at<bytes.length&&at-begin<=max&&bytes[at])at++;
            require(at<bytes.length&&at-begin<=max,'Unterminated archive string');
            return decode(bytes.subarray(begin,at++));
        }
        const i32=()=>view.getInt32(advance(4),little);
        const u32=()=>view.getUint32(advance(4),little);
        function length(max=65536){
            const n=i32();
            require(n>=0&&n<=max,'Invalid archive collection size');
            return n;
        }
        function u64(){
            const a=u32(),b=u32(),value=little?b*4294967296+a:a*4294967296+b;
            require(Number.isSafeInteger(value),'Archive offset is too large');
            return value;
        }
        function pair(){
            const a=u32(),b=u32();
            return little?[a,b]:[b,a];
        }
        return {goto,skip,raw,string,i32,u32,u64,pair,length,
            at:()=>at,remaining:()=>bytes.length-at,align:n=>goto(Math.ceil(at/n)*n),
            u8:()=>view.getUint8(advance(1)),i8:()=>view.getInt8(advance(1)),
            u16:()=>view.getUint16(advance(2),little),i16:()=>view.getInt16(advance(2),little),
            f32:()=>view.getFloat32(advance(4),little),f64:()=>view.getFloat64(advance(8),little)};
    }
    function unpack(type,packed,out){
        if(type===0){
            require(packed.length===out.length,'Inconsistent uncompressed block');
            out.set(packed);return;
        }
        require(type===1||type===2||type===3,'Unknown AssetBundle compression');
        const size=type===1?native.lzma(packed,out):native.lz4(packed,out);
        require(size===out.length,'Invalid compressed AssetBundle block');
    }
    function checksum(data){
        const result=new Uint8Array(4);
        require(native.crc(data,result)===4,'Could not compute CRC');
        return new DataView(result.buffer).getUint32(0,true);
    }
    function read(bytes,crc=0,offset=0){
        require(bytes&&Number.isSafeInteger(offset)&&offset>=0&&offset<bytes.length,'Invalid AssetBundle offset');
        const source=bytes.subarray(offset),r=reader(source);
        require(r.string(16)==='UnityFS','Expected a UnityFS bundle');
        const format=r.u32();
        require(format>=6&&format<=9,'Unknown UnityFS version');
        const player=r.string(128),engine=r.string(128),size=r.u64();
        const packed=r.u32(),plain=r.u32(),flags=r.u32();
        require(size<=source.length&&size<=limit&&size>packed&&packed<=metadataLimit&&plain<=metadataLimit,
            'Invalid bundle size or archive exceeds 32 MiB');
        require((flags&64)!==0&&(flags&~0x3ff)===0,'Unsupported archive flags');
        if(format>=7)r.align(16);
        const start=r.at(),atEnd=(flags&128)!==0,end=atEnd?size-packed:size;
        if(atEnd)r.goto(end);
        const info=new Uint8Array(plain);
        unpack(flags&63,r.raw(packed),info);
        if(atEnd)r.goto(start);
        if(flags&512)r.align(16);
        require(r.at()<=end);
        const table=reader(info);
        const hash=table.raw(16),blocks=[],count=table.length();
        const base=r.at(),available=end-base;
        let total=0,cursor=0;
        for(let i=0;i<count;i++){
            const n=table.u32(),k=table.u32(),mode=table.u16();
            // UnityFS 9 stores a byte offset from the start of storage.
            // Blocks can have alignment gaps. CRC covers expanded bytes only.
            const pos=format>=9?table.u64():cursor;
            require(n>0&&k>0&&total+n<=limit&&pos<=available-k,'Invalid or oversized AssetBundle block');
            blocks.push({n,k,mode,pos});total+=n;cursor=pos+k;
        }
        if(format>=9){
            let previous=0;
            for(const {k,pos} of blocks.slice().sort((a,b)=>a.pos-b.pos)){
                require(pos>=previous,'Overlapping AssetBundle blocks');
                previous=pos+k;
            }
        }
        const files=[],paths=new Set(),entries=table.length();
        for(let i=0;i<entries;i++){
            const pos=table.u64(),len=table.u64(),kind=table.u32(),path=table.string();
            require(pos<=total&&len<=total-pos&&path.length&&!paths.has(path),'Invalid AssetBundle file table');
            files.push({pos,len,kind,path});paths.add(path);
        }
        require(files.length&&blocks.length,'Empty AssetBundle');
        const data=new Uint8Array(total);
        let where=0;
        for(const {n,k,mode,pos} of blocks){
            r.goto(base+pos);
            unpack(mode&63,r.raw(k),data.subarray(where,where+n));
            where+=n;
        }
        // Uncompressed bundles can carry alignment padding in the final
        // storage block. Its bytes are part of the content checksum.
        if(crc)require(checksum(data)===(crc>>>0),'AssetBundle CRC mismatch');
        const extract=file=>data.subarray(file.pos,file.pos+file.len);
        return {format,player,engine,size,hash,blocks,files,data,extract};
    }
    // Recompression changes the block table and storage only. Object bytes,
    // relative file offsets, content checksum and engine version stay intact.
    function repack(source,method){
        require(method===0||method===2,'Use BuildCompression.UncompressedRuntime or LZ4Runtime');
        const chunks=[],stride=131072,offsets=source.format===9;
        const align=n=>Math.ceil(n/16)*16;
        let compressed=0;
        for(let i=0;i<source.data.length;i+=stride){
            const block=source.data.subarray(i,i+stride);
            // A chunk table is independently seekable. Unity sets the
            // stream bit only on a single continuous storage block.
            let output=block,mode=0;
            if(method===2){
                const temp=new Uint8Array(block.length+Math.floor(block.length/255)+16);
                const n=native.pack(block,temp);
                require(n>0&&n<=temp.length,'LZ4 compression failed');
                if(n<block.length){output=temp.subarray(0,n);mode|=2;}
            }
            chunks.push({output,mode,n:block.length,pos:compressed});
            compressed+=offsets?align(output.length):output.length;
        }
        const text=s=>polyUtf8(s+'\0');
        const files=source.files.map(f=>({...f,name:text(f.path)}));
        const prefix=text('UnityFS'),player=text(source.player),engine=text(source.engine);
        const header=prefix.length+4+player.length+engine.length+20;
        const table=24+chunks.length*(offsets?18:10)+files.reduce((sum,f)=>sum+20+f.name.length,0);
        const start=align(header),payload=align(start+table),size=payload+compressed;
        require(size<=limit&&table<=metadataLimit,'Recompressed bundle exceeds the archive limit');
        const bytes=new Uint8Array(size),view=new DataView(bytes.buffer);
        let at=0;
        const u16=n=>{view.setUint16(at,n);at+=2;};
        const u32=n=>{view.setUint32(at,n);at+=4;};
        const u64=n=>{u32(0);u32(n);};
        const put=v=>{bytes.set(v,at);at+=v.length;};
        put(prefix);u32(offsets?9:8);put(player);put(engine);u64(size);
        u32(table);u32(table);u32(64|512);
        at=start;
        put(source.hash);u32(chunks.length);
        for(const part of chunks){
            u32(part.n);u32(part.output.length);u16(part.mode);
            if(offsets)u64(part.pos);
        }
        u32(files.length);
        for(const file of files){u64(file.pos);u64(file.len);u32(file.kind);put(file.name);}
        require(at===start+table);
        for(const chunk of chunks){at=payload+chunk.pos;put(chunk.output);}
        return bytes;
    }
    return {require,reader,checksum,unpack,read,repack};
}
