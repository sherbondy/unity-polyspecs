// Borrow a typed Unity.Collections view over shared bytes. Access through
// DataView also handles packed fields at non-aligned offsets. Each access
// observes writes made through any other view of the same underlying data.
function polyStorageViews(S){
    const scalars={
        Byte:['Uint8',1],SByte:['Int8',1],Int16:['Int16',2],UInt16:['Uint16',2],
        Int32:['Int32',4],UInt32:['Uint32',4],Int64:['Int64',8],UInt64:['UInt64',8],
        Single:['Float32',4],Double:['Float64',8]
    };
    function codec(layout){
        if(typeof layout!=='string'){
            const [size,type,fields]=layout;
            if(layout[5]==='input')return polyInputPackets(S).storage(type,size);
            if(layout[4]){
                const [start,capacity,element]=layout[4],unit=codec(element);
                const zero=unit.read(new DataView(new ArrayBuffer(unit.size)),0);
                function validate(n){
                    if(!Number.isInteger(n)||n<0||n>capacity||start+n*unit.size>size)
                        throw S.exception('Invalid inline collection length','System.ArgumentException');
                }
                return {size,read(view,pos){
                    const length=view.getUint16(pos,true);
                    validate(length);
                    const v=S.fixedValues.zero(type,capacity,zero,unit.size);
                    for(let i=0;i<length;i++)v.values.push(unit.read(view,pos+start+i*unit.size));
                    return v;
                },write(view,pos,v){
                    const values=v?.values??[];
                    validate(values.length);
                    new Uint8Array(view.buffer,view.byteOffset+pos,size).fill(0);
                    view.setUint16(pos,values.length,true);
                    for(let i=0;i<values.length;i++)unit.write(view,pos+start+i*unit.size,values[i]);
                }};
            }
            if(layout[3])return {size,read(view,pos){
                const bytes=new Uint8Array(view.buffer,view.byteOffset+pos,size);
                return {$type:type,$struct:true,$inline:bytes.slice()};
            },write(view,pos,v){
                const bytes=new Uint8Array(view.buffer,view.byteOffset+pos,size);
                if(v?.$inline)bytes.set(v.$inline);else bytes.fill(0);
            }};
            // The VM represents Nullable<T> as null or T, even in a method
            // that also uses unsafe addresses. Its byte layout is different.
            // Read the tag before decoding a possibly uninitialized payload.
            if(type==='System.Nullable`1'){
                const tag=fields.find(f=>f[0]==='hasValue'),value=fields.find(f=>f[0]==='value');
                if(!tag||!value)throw S.exception('Invalid nullable layout','System.ArgumentException');
                const present=codec(tag[2]),payload=codec(value[2]);
                return {size,read(view,pos){
                    return present.read(view,pos+tag[1])?payload.read(view,pos+value[1]):null;
                },write(view,pos,item){
                    new Uint8Array(view.buffer,view.byteOffset+pos,size).fill(0);
                    if(item!=null){
                        payload.write(view,pos+value[1],item);
                        present.write(view,pos+tag[1],1);
                    }
                }};
            }
            const members=fields.map(([k,at,kind])=>[k,at,codec(kind)]);
            return {size,read(view,pos){
                const result={$type:type,$struct:true};
                for(const [key,offset,item] of members)result[key]=item.read(view,pos+offset);
                return result;
            },write(view,pos,value){
                for(const [key,offset,item] of members)item.write(view,pos+offset,value?.[key]);
            }};
        }
        if(layout==='Guid')return {size:16,read(d,o){
            return S.guids.call('.ctor',null,[Array.from(new Uint8Array(d.buffer,d.byteOffset+o,16))]);
        },write(d,o,x){
            const bytes=S.guids.call('ToByteArray',x||S.guids.value(),[]);
            new Uint8Array(d.buffer,d.byteOffset+o,16).set(bytes);
        }};
        if(layout==='Handle')return {size:8,read(d,o){
            const n=d.getInt32(o+4,true)*4294967296+d.getUint32(o,true);
            if(!Number.isSafeInteger(n))throw S.exception('Handle exceeds the local range');
            return n;
        },write(d,o,n){
            if(!Number.isSafeInteger(n))throw S.exception('Only numeric handles can use shared handle storage');
            d.setUint32(o,n,true);d.setInt32(o+4,Math.floor(n/4294967296),true);
        }};
        if(layout==='ManagedAddress')return {size:8,read:S.pointers.readAddress,write:S.pointers.writeAddress};
        if(layout==='Allocation')return {size:8,read:S.pointers.decode,write:S.pointers.encode};
        if(layout==='XRNativePtr')return {size:8,read(d,o){
            if(d.getUint32(o,true)||d.getUint32(o+4,true))throw S.exception('Native XR pointers cannot cross the Lens boundary','System.NotSupportedException');
            return 0;
        },write(d,o,x){
            if(x)throw S.exception('Native XR pointers cannot cross the Lens boundary','System.NotSupportedException');
            d.setUint32(o,0,true);d.setUint32(o+4,0,true);
        }};
        if(!scalars[layout])throw S.exception('Unsupported storage element '+layout);
        const [code,size]=scalars[layout];
        if(code.endsWith('Int64')){
            return {size,read(d,o){return S.i64.make(d.getUint32(o,true),d.getInt32(o+4,true))},
                write(d,o,x){
                    d.setUint32(o,x?.$i64?x.lo:x,true);
                    d.setInt32(o+4,x?.$i64?x.hi:Math.floor(x/4294967296),true);
                }};
        }
        return {size,read:(d,o)=>d['get'+code](o,true),write:(d,o,x)=>d['set'+code](o,x??0,true)};
    }
    function borrow(t,range,layout){
        const kind=codec(layout),stride=kind.size;
        if(!stride||range.length%stride)throw S.exception('Pixel byte length is not a multiple of element size');
        if(!t.views)t.views=new Map();
        const key=range.offset+':'+range.length+':'+JSON.stringify(layout);
        let view=t.views.get(key);
        if(!view){
            const pos=i=>range.offset+i*stride;
            const data=layout==='Byte'?t.data.subarray(range.offset,range.offset+range.length):{
                length:range.length/stride,
                loadItem(i){return kind.read(t.view,pos(i))},
                storeItem(i,v){kind.write(t.view,pos(i),v)}
            };
            view=S.buffers.borrow(data,stride);
            t.views.set(key,view);
        }
        return Object.assign({},view);
    }
    function release(t){
        if(t.views)for(const value of t.views.values()){
            value.block.live=false;value.block.data=null;
        }
        t.views=null;
    }
    function write(t,range,layout,source,start){
        const kind=codec(layout);
        if(source==null)throw S.exception('Missing pixel buffer');
        const native=!!source.$buffer,count=native?S.buffers.count(source):source.length;
        if(!Number.isInteger(start)||start<0||start>count||range.length>(count-start)*kind.size)
            throw S.exception('Pixel buffer is too short for this mip level');
        if(native)S.buffers.check(source);
        if(layout==='Byte'&&!native){
            const sub=source.subarray?source.subarray(start,start+range.length):source.slice(start,start+range.length);
            t.data.set(sub,range.offset);return;
        }
        const bytes=new Uint8Array(Math.ceil(range.length/kind.size)*kind.size);
        const view=new DataView(bytes.buffer);
        for(let i=0;i<bytes.length/kind.size;i++)
            kind.write(view,i*kind.size,native?S.buffers.get(source,start+i):source[start+i]);
        t.data.set(bytes.subarray(0,range.length),range.offset);
    }
    return {borrow,release,write,codec};
}
