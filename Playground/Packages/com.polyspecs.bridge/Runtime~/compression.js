// Zlib stream boundary used by the installed Mono class library. Route
// every read and write through the caller's actual Stream overrides.
// Never allocate from an archive's claimed decompressed size.
function polyCompression(S){
    const lib=polyCompressionLibrary(),slots=S.doc.compression;
    const chunk=4096,ok=0,end=1,bufferError=-5,syncFlush=2,finish=4;
    const io=msg=>{throw S.exception(msg,'System.IO.IOException')};
    function call(h,slot,bytes,count){
        const stream=h.source;
        return S.run(S.method(slots[slot],stream),[stream,bytes,0,count]);
    }
    function create(source,mode,gzip){
        const z=new lib.ZStream(),bits=gzip?31:-15;
        const status=mode?lib.deflateInit2(z,-1,8,bits,8,0):lib.inflateInit2(z,bits);
        if(status!==ok)io('Cannot initialize compression');
        const scratch=S.array(chunk,0);
        if(S.boxes)S.boxes.tag(scratch,'System.Byte[]');
        z.input=new Uint8Array(chunk);
        z.output=new Uint8Array(chunk);
        return {$type:'System.IO.Compression.DeflateStreamNative',source,z,scratch,encode:!!mode,eof:false,writing:false};
    }
    function read(h,buffer,offset,count){
        const z=h.z;
        if(!z||h.encode)io('Invalid stream for reading');
        let n=0;
        while(n<count&&!h.eof){
            S.step();
            if(!z.avail_in){
                const size=call(h,0,h.scratch,chunk);
                if(!Number.isInteger(size)||size<0||size>chunk)io('Invalid compressed byte count');
                // A final length/distance pair can expand across several
                // short reads after its last input byte has been consumed.
                // Let inflate drain that pending match before reporting EOF.
                for(let i=0;i<size;i++)z.input[i]=h.scratch[i];
                z.next_in=0;z.avail_in=size;
            }
            const before=z.avail_in;
            z.next_out=0;
            z.avail_out=Math.min(count-n,chunk);
            const status=lib.inflate(z,0);
            if(!before&&!z.next_out&&status===bufferError)break;
            if(status===end)h.eof=true;
            else if(status!==ok&&status!==bufferError||z.next_out===0&&before===z.avail_in)
                io(z.msg||'Invalid compressed data');
            for(let j=0;j<z.next_out;j++)buffer[offset+n++]=z.output[j];
        }
        return n;
    }
    function compress(h,buffer,offset,count,flush){
        const z=h.z;
        if(!z||!h.encode||h.eof)io('Invalid stream for writing');
        if(!count&&!h.writing)return;
        h.writing=true;
        do{
            S.step();
            if(!z.avail_in){
                z.avail_in=Math.min(count,chunk);z.next_in=0;
                for(let i=0;i<z.avail_in;i++)z.input[i]=buffer[offset++];
                count-=z.avail_in;
            }
            z.next_out=0;z.avail_out=chunk;
            const before=z.avail_in,status=lib.deflate(z,flush);
            if(status===bufferError&&flush===syncFlush&&!z.avail_in&&!z.next_out)return;
            if(status!==ok&&status!==end)io(z.msg||'Compression failed');
            if(z.next_out){
                for(let i=0;i<z.next_out;i++)h.scratch[i]=z.output[i];
                call(h,1,h.scratch,z.next_out);
            }
            if(status===end){h.eof=true;return}
            if(!z.next_out&&before===z.avail_in)io('Compression made no progress');
        }while(count||z.avail_in||flush===finish||flush===syncFlush&&!z.avail_out);
    }
    function dispose(h){
        if(!h.z)return;
        try{
            if(h.encode)compress(h,null,0,0,finish);
        }finally{
            if(h.encode)lib.deflateEnd(h.z);else lib.inflateEnd(h.z);
            h.z=h.scratch=h.source=null;
        }
    }
    return (name,[x,a,b,c])=>{
        switch(name){
            case 'Create':return create(x,a,b);
            case 'ReadInternal':return read(x.native,a,b,c);
            case 'WriteInternal':return compress(x.native,a,b,c,0);
            case 'Flush':if(x.encode)compress(x,null,0,0,syncFlush);return;
            case 'Dispose':return dispose(x);
        }
        throw Error('Unknown compression operation '+name);
    };
}
