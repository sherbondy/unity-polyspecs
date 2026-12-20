// A reader or writer is a value cursor over shared bytes. A C# struct copy
// can reserve and patch a header while the original continues the payload.
function polyDataStreams(S){
    const P=S.pointers,views=S.memoryViews,codes=S.doc.dataStreams;
    const ns='Unity.Collections.',writer='DataStreamWriter',reader='DataStreamReader';
    const invalid=(msg,kind='ArgumentException')=>{throw S.exception(msg,'System.'+kind)};
    const count=(n,max=16777216)=>{
        if(!Number.isSafeInteger(n)||n<0||n>max)invalid('Invalid data stream size','ArgumentOutOfRangeException');
        return n;
    };
    function create(owner,base,size){
        const write=owner===writer;
        let p,n;
        if(base?.$buffer){
            p=P.array(base,'Byte');n=S.buffers.count(base);
        }else if(base?.$ptr||!base&&size===0){
            p=base;n=count(size);
        }else{
            if(size!==2)invalid('Automatic data stream storage requires Allocator.Temp');
            n=count(base);p=P.utility('Malloc',[n,8,2]);
        }
        if(p)P.check(p,n,write);
        return {$type:ns+owner,$struct:true,p,n,bits:0,failures:0,m_SendHandleData:0};
    }
    const used=x=>Math.ceil((x.bits||0)/8);
    const bad=x=>{x.failures=(x.failures||0)+1;return 0};
    const room=(x,n)=>x.bits+n<=x.n*8;
    const position=(x,at)=>P.add(x.p,at);
    function flush(x,write){
        if(!(x.bits&7))return;
        if(write){
            const p=position(x,Math.floor(x.bits/8));
            P.store(p,'Byte',P.load(p,'Byte')&((1<<(x.bits&7))-1));
        }
        x.bits=used(x)*8;
    }
    // Byte-oriented operations align first, but a failed operation must
    // leave the cursor (including the partial byte) where it was.
    function putBytes(x,data){
        const at=used(x),n=data.length;
        if(at+n>x.n)return bad(x);
        flush(x,true);
        if(n)P.transfer(position(x,at),data,true);
        x.bits+=n*8;return 1;
    }
    function takeBytes(x,n){
        const at=used(x);
        if(at+n>x.n){bad(x);return new Uint8Array(n)}
        const value=n?P.bytes(position(x,at),n):new Uint8Array(0);
        x.bits=(at+n)*8;
        return value;
    }
    // Bit fields are low bit first. Preserve the unused part of a shared
    // byte until Flush pads it, even when the writer is a copy.
    function writeBits(x,v,n){
        if(!room(x,n))return bad(x);
        if(!n)return 1;
        const start=x.bits&7,p=position(x,Math.floor(x.bits/8));
        const data=P.bytes(p,Math.ceil((start+n)/8));
        for(let i=0,shift=start;n;i++,shift=0){
            const w=Math.min(n,8-shift),mask=((1<<w)-1)<<shift;
            data[i]=(data[i]&~mask)|((v<<shift)&mask);
            x.bits+=w;n-=w;v>>>=w;
        }
        P.transfer(p,data,true);
        return 1;
    }
    function peek(x,n){
        if(!n)return 0;
        const start=x.bits&7,data=P.bytes(position(x,Math.floor(x.bits/8)),Math.ceil((start+n)/8));
        let v=0;
        for(let i=0,shift=start,pos=0;n;i++,shift=0){
            const w=Math.min(n,8-shift);
            v|=((data[i]>>>shift)&((1<<w)-1))<<pos;
            n-=w;pos+=w;
        }
        return v>>>0;
    }
    function readBits(x,n){
        if(!room(x,n))return bad(x);
        const value=peek(x,n);
        x.bits+=n;
        return value;
    }
    const kinds={Byte:'Byte',Short:'Int16',UShort:'UInt16',Int:'Int32',UInt:'UInt32',Long:'Int64',ULong:'UInt64',Float:'Single',Double:'Double'};
    const codec=polyStorageViews(S).codec;
    function encode(type,v){
        const cell=codec(kinds[type]),data=new Uint8Array(cell.size);
        cell.write(new DataView(data.buffer),0,v);
        return data;
    }
    function plain(x,type,write,value){
        const network=type.endsWith('NetworkByteOrder');
        if(network)type=type.slice(0,-16);
        if(!Object.prototype.hasOwnProperty.call(kinds,type))invalid('Unknown stream operation '+type,'NotSupportedException');
        if(write){
            const data=encode(type,value);
            return putBytes(x,network?data.reverse():data);
        }
        const cell=codec(kinds[type]),data=takeBytes(x,cell.size);
        if(network)data.reverse();
        return cell.read(new DataView(data.buffer),0);
    }
    // The compiler derives the default prefix codebook from Unity. Never
    // assume that another version of Collections has the same buckets.
    function bucket(v){
        v>>>=0;
        let lo=0,hi=codes.length;
        while(lo+1<hi){
            const mid=(lo+hi)>>>1;
            if(codes[mid][0]<=v)lo=mid;else hi=mid;
        }
        return lo;
    }
    const maxPrefix=codes.reduce((n,row)=>Math.max(n,row[2]),0);
    function pack(x,v){
        v>>>=0;
        const [base,width,prefix,tag]=codes[bucket(v)];
        if(!room(x,width+prefix))return bad(x);
        writeBits(x,tag,prefix);
        return writeBits(x,v-base,width);
    }
    function unpack(x){
        const code=peek(x,Math.min(maxPrefix,Math.max(0,x.n*8-x.bits)));
        for(const [base,width,prefix,tag] of codes){
            if((code&((1<<prefix)-1))!==tag)continue;
            if(!room(x,width+prefix))return bad(x);
            x.bits+=prefix;
            return (base+readBits(x,width))>>>0;
        }
        return bad(x);
    }
    const fold=n=>((n<<1)^(n>>31))>>>0,unfold=n=>(n>>>1)^-(n&1);
    const high=v=>v?.$i64?v.hi:Math.floor(v/4294967296);
    function packed(x,type,write,value,base){
        const delta=type.endsWith('Delta');
        if(delta)type=type.slice(0,-5);
        const signed=delta||type==='Int'||type==='Long';
        if(type==='Int'||type==='UInt'){
            if(write){
                const v=delta?(base-value)|0:value;
                return pack(x,signed?fold(v):v);
            }
            const raw=unpack(x),v=signed?unfold(raw):raw;
            const out=delta?base-v:v;
            return type==='Int'?out|0:out>>>0;
        }
        if(type==='Long'||type==='ULong'){
            const {op,make}=S.i64;
            if(write){
                let v=delta?op('sub',base,value):value;
                if(signed)v=op('xor',op('shl',v,1),op('shr',v,63));
                // Each word has its own bounds check and commit point.
                const a=pack(x,v),b=pack(x,high(v));
                return a&b;
            }
            const lo=unpack(x),hi=unpack(x);
            let v=make(lo,hi);
            if(signed)v=op('xor',op('shr.un',v,1),-(lo&1));
            return delta?op('sub',base,v):v;
        }
        if(type!=='Float'&&type!=='Double')invalid('Unknown packed field '+type,'NotSupportedException');
        if(!delta)base=0;
        const bytes=type==='Float'?4:8;
        if(write){
            if(value===base)return writeBits(x,0,1);
            if(!room(x,1+bytes*8))return bad(x);
            writeBits(x,1,1);
            const data=new DataView(encode(type,value).buffer);
            for(let offset=0;offset<bytes;offset+=4)writeBits(x,data.getUint32(offset,true),32);
            return 1;
        }
        if(!readBits(x,1))return base;
        const data=new DataView(new ArrayBuffer(bytes));
        for(let offset=0;offset<bytes;offset+=4)data.setUint32(offset,readBits(x,32),true);
        return codec(kinds[type]).read(data,0);
    }
    function writeString(x,text,base){
        const data=text?.values??[];
        if(base===undefined){
            const buffer=new Uint8Array(2+data.length);
            new DataView(buffer.buffer).setUint16(0,data.length,true);
            buffer.set(data,2);
            return putBytes(x,buffer);
        }
        const saved=x.bits,prior=base?.values??[];
        let ok=pack(x,fold(prior.length-data.length));
        for(let i=0;ok&&i<data.length;i++)ok=pack(x,i<prior.length?fold(prior[i]-data[i]):data[i]);
        if(!ok)x.bits=saved;
        return ok;
    }
    function readString(x,out,size,base){
        const delta=base!==undefined,failed=x.failures;
        const n=delta?base.length-unfold(unpack(x)):plain(x,'UShort',false);
        if(n<0||n>size||n>65535||failed!==x.failures){
            if(failed===x.failures)bad(x);
            return 0;
        }
        const data=delta?new Uint8Array(n):takeBytes(x,n);
        if(delta){
            for(let i=0;i<n;i++){
                const part=unpack(x);
                if(failed!==x.failures)return 0;
                data[i]=i<base.length?base[i]-unfold(part):part;
            }
        }
        if(failed!==x.failures)return 0;
        if(out?.$fixed)out.values=Array.from(data);
        else if(n)P.transfer(out,data,true);
        return n;
    }
    function range(value,n){
        if(value?.$buffer)return [P.array(value,'Byte'),S.buffers.count(value)];
        if(value?.$type?.includes('Span`1'))return [views.address(value,'Byte'),value.length];
        return [value,count(n)];
    }
    function call(owner,name,self,args,empty){
        if(name==='get_IsLittleEndian')return 1;
        let x=S.get(self);
        if(owner==='StreamCompressionModel'){
            if(name==='get_Default')return {$type:ns+owner,$struct:true,model:true};
            if(!x?.model)invalid('Use StreamCompressionModel.Default');
            const i=bucket(args[0]);
            if(name==='CalculateBucket')return i;
            if(name==='GetCompressedSizeInBits')return codes[i][1]+codes[i][2];
        }
        if(name==='.ctor'||name==='Create'){
            const v=create(name==='Create'?writer:owner,args[0],args[1]);
            if(self?.$ref)S.write(self,v);
            return v;
        }
        if(owner==='DataStreamExtensions'){
            x=S.get(args[0]);
            args=args.slice(1);
            owner=x.$type===ns+writer?writer:reader;
        }
        const write=owner===writer;
        const a=S.get(args[0]),b=S.get(args[1]);
        switch(name){
            case 'get_IsCreated':return +!!x?.p;
            case 'get_HasFailedReads':case 'get_HasFailedWrites':return +!!x.failures;
            case 'get_Capacity':return x.n||0;
            case 'get_Length':return write?used(x):x.n||0;
            case 'get_LengthInBits':case 'GetBitsRead':return x.bits||0;
            case 'GetBytesRead':return used(x);
            case 'Clear':x.bits=0;x.failures=0;return;
            case 'Flush':return flush(x,write);
            case 'SeekSet':{
                if(!Number.isInteger(a)||a<0||a>x.n){bad(x);return}
                x.bits=a*8;return;
            }
            case 'GetUnsafeReadOnlyPtr':return x.p?P.window(x.p,x.n,true):0;
            case 'AsNativeArray':return views.nativeView(ns+'NativeArray`1',x.p,used(x),'Byte');
            case 'WriteRawBits':return writeBits(x,a,count(b,32));
            case 'ReadRawBits':return readBits(x,count(a,32));
            case 'WriteBytes':case 'WriteBytesUnsafe':case 'ReadBytes':case 'ReadBytesUnsafe':{
                const [p,n]=range(a,b);
                if(n)P.check(p,n,!write);
                if(write)return putBytes(x,n?P.bytes(p,n):new Uint8Array(0));
                const data=takeBytes(x,n);
                if(n)P.transfer(p,data,true);
                return;
            }
        }
        const compressed=name.includes('Packed');
        if(compressed&&!S.get(args[args.length-1])?.model)invalid('Use StreamCompressionModel.Default');
        if(name.includes('FixedString')){
            if(write)return writeString(x,a,compressed?b:undefined);
            if(empty){
                readString(x,empty,empty.capacity,compressed?a?.values??[]:undefined);
                return empty;
            }
            const [p,n]=range(a,b);
            let base;
            if(compressed){
                const [q,m]=a?.$buffer?range(b):range(args[2],args[3]);
                base=m?P.bytes(q,m):new Uint8Array(0);
            }
            return readString(x,p,n,base);
        }
        const type=name.slice(write?5:4);
        if(compressed)return packed(x,type.slice(6),write,a,write?b:a);
        return plain(x,type,write,a);
    }
    return {call};
}
