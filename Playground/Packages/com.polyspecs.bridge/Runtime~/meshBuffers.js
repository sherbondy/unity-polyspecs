// Mesh buffer offsets and sizes are in declared element units. Store the
// authoring layout separately from the channels consumed by MeshBuilder.
function polyMeshBuffers(M,S,api){
    const {v,v2,q,color,ar,copy}=M;
    const {bad,channels,bounds,dirty,part,fill,complete}=api;
    const attrib='Rendering.VertexAttributeDescriptor',sub='Rendering.SubMeshDescriptor';
    const formats=['Float32','Float16','UNorm8','SNorm8','UNorm16','SNorm16','UInt8','SInt8','UInt16','SInt16','UInt32','SInt32'];
    const widths=[4,2,1,1,2,2,1,1,2,2,4,4];
    const attrs=['Position','Normal','Tangent','Color','TexCoord0','TexCoord1','TexCoord2','TexCoord3','TexCoord4','TexCoord5','TexCoord6','TexCoord7','BlendWeight','BlendIndices'];
    const storage=polyStorageViews(S),pixels=polyPixelFormat(M,S);
    const vd=(attribute=0,format=0,dimension=0,stream=0)=>({$type:attrib,$struct:true,attribute,format,dimension,stream});
    const sd=(indexStart=0,indexCount=0,topology=0)=>({$type:sub,$struct:true,indexStart,indexCount,topology,baseVertex:0,firstVertex:0,vertexCount:0,bounds:bounds()});
    function descriptor(type,name,target,args){
        const x=S.get(target),a=args[0],attr=type===attrib;
        if(name==='.ctor'){
            const out=attr?vd(...args):sd(...args);
            if(target?.$ref)S.write(target,out);
            else if(target)Object.assign(target,out);
            return out;
        }
        const k=name.slice(4);
        if(name.startsWith('get_'))return copy(x?.[k]??(k==='bounds'?bounds():0));
        if(name.startsWith('set_')){
            const d=x||(attr?vd():sd());
            d[k]=copy(a);
            if(target?.$ref)S.write(target,d);
            return;
        }
        if(name==='Equals')return +!!(a&&x.attribute===a.attribute&&x.dimension===a.dimension&&x.stream===a.stream&&x.format===a.format);
        if(name==='GetHashCode')return ((((391+x.attribute)*23+x.format)*23+x.dimension)*23+x.stream)|0;
        if(name==='ToString'){
            if(attr)return '(attr='+attrs[x.attribute]+' fmt='+formats[x.format]+' dim='+x.dimension+' stream='+x.stream+')';
            const topology=['Triangles','TriangleStrip','Quads','Lines','LineStrip','Points'][x.topology];
            const vec=p=>'('+[p.x,p.y,p.z].map(t=>t.toFixed(2)).join(', ')+')';
            return '(topo='+topology+' indices='+x.indexStart+','+x.indexCount+' vertices='+x.firstVertex+','+x.vertexCount+
                ' basevtx='+x.baseVertex+' bounds=Center: '+vec(x.bounds.center)+', Extents: '+vec(x.bounds.extents)+')';
        }
        bad(type+'.'+name);
    }
    // Generic Mesh.Set* consumes T as bytes. Use the same Unity layout as
    // raw buffer APIs, even for packed, nested or non-vector records. One
    // scratch record suffices; the mesh owns only the requested snapshot.
    function nativeChannel(name,source,begin,count){
        const {layout,$meshSource:array}=source;
        const codec=storage.codec(layout),size=codec.size;
        const indices=name==='SetIndices',colors=name==='SetColors',bytes=colors&&size===4;
        const invalid=message=>{throw S.exception(name+' with NativeArray should use '+message,'System.ArgumentException')};
        if(indices){
            if(size!==2&&size!==4)invalid('type is 2 or 4 bytes in size');
        }else if(colors){
            if(size!==16&&!bytes)invalid('struct type that is 16 bytes (4x float) or 4 bytes (4x unorm) in size');
        }else if(name==='SetUVs'){
            if(size%4)invalid('struct type that is multiple of 4 bytes in size');
            if(size<4||size>16)invalid('struct type that is 1..4 floats in size');
        }else{
            const lanes=name==='SetTangents'?4:3;
            if(size!==lanes*4)invalid('struct type that is '+(lanes*4)+' bytes ('+lanes+'x float) in size');
        }
        if(array?.block)S.buffers.check(array);
        if(count>(indices?1572864:262144))bad('mesh source too large');
        const temp=new Uint8Array(size),d=new DataView(temp.buffer),values=new Array(count);
        for(let i=0;i<count;i++){
            temp.fill(0);
            codec.write(d,0,S.buffers.get(array,begin+i));
            if(indices)values[i]=size===2?d.getUint16(0,true):d.getUint32(0,true);
            else if(bytes)values[i]=color(temp[0],temp[1],temp[2],temp[3]);
            else{
                const x=d.getFloat32(0,true),y=size>=8?d.getFloat32(4,true):0;
                values[i]=size<=8?v2(x,y):size===12?v(x,y,d.getFloat32(8,true)):
                    (colors?color:q)(x,y,d.getFloat32(8,true),d.getFloat32(12,true));
            }
        }
        return {values,bytes,width:bytes?4:size/4};
    }
    function layout(m){
        if(!m.layout){
            m.layout=[];
            for(let i=0;i<channels.length;i++)if(m[channels[i]].length){
                const n=i<2?3:i<4?4:ar(m[channels[i]][0]).length;
                m.layout.push([i,0,n,0]);
            }
            if(m.deformation?.layout&&S.meshes?.skins)m.layout.push(...S.meshes.skins.attributes(m.deformation,1));
        }
        return m.layout;
    }
    function channel(m,key,size,format,width){
        const i=channels.indexOf(key),decl=layout(m);
        const old=decl.find(d=>d[0]===i);
        if(!size){
            if(old)decl.splice(decl.indexOf(old),1);
        }else if(old){
            old[1]=format;old[2]=width;
        }else{
            decl.push([i,format,width,0]);decl.sort((a,b)=>a[0]-b[0]);
        }
        m.vertexBytes=null;
    }
    const entry=(m,attr)=>layout(m).find(row=>row[0]===attr);
    function stride(m,stream,before=99){
        let total=0;
        for(const [attr,fmt,n,id] of layout(m))if(id===stream&&attr<before)total+=widths[fmt]*n;
        return total;
    }
    const small=(x,max)=>Number.isInteger(x)&&x>=0&&x<=max;
    function checkLength(n,max=16777216){
        if(!small(n,max))bad('buffer size outside supported range');
        return n;
    }
    function value(i,d,x=0,y=0,z=0,w=0){
        return i===3?color(x,y,z,w):i===2||d===4?q(x,y,z,w):d===3||i<2?v(x,y,z):v2(x,y);
    }
    function configure(m,n,list){
        checkLength(n,262144);
        if(!list?.length||list.length>14)bad('supply a vertex layout');
        const seen=new Set(),streams=new Set(),rows=[];
        let bytes=0;
        for(const desc of list){
            const {attribute:i,format:f,dimension:d,stream:s}=desc;
            if(!small(i,13)||seen.has(i)||!small(s,3)||!small(f,11)||!small(d,4)||!d||(widths[f]*d)%4)
                bad('expected unique, four-byte aligned vertex attributes in streams 0 to 3');
            seen.add(i);streams.add(s);bytes+=widths[f]*d;rows.push([i,f,d,s]);
        }
        if(Math.max(...streams)!==streams.size-1)bad('supply contiguous streams starting at zero');
        checkLength(bytes*n);
        rows.sort((a,b)=>a[0]-b[0]);
        for(let i=1;i<rows.length;i++)if(rows[i][3]<rows[i-1][3])bad('vertex streams must be ordered by attribute');
        // Validate skin descriptors against the new streams before
        // replacing the mesh or retiring any borrowed buffers.
        const next={layout:rows,vertexCount:n,vertexBytes:[],extraChannels:[],deformation:m.deformation};
        for(const key of channels)next[key]=[];
        for(const [i,,d] of rows){
            const target=i<channels.length?next[channels[i]]:next.extraChannels[i]=[];
            for(let j=0;j<n;j++)target.push(value(i,d));
        }
        S.meshes?.skins?.direct(next,true);
        Object.assign(m,next);
        dirty(m,true);
    }
    // These use the same conversion rules for partial typed writes and for
    // reading a mesh that was first edited with the high level channel API.
    function read(d,pos,f){
        switch(f){
            case 0:return d.getFloat32(pos,true);
            case 1:return pixels.unhalf(d.getUint16(pos,true));
            case 2:return d.getUint8(pos)/255;
            case 3:return Math.max(-1,d.getInt8(pos)/127);
            case 4:return d.getUint16(pos,true)/65535;
            case 5:return Math.max(-1,d.getInt16(pos,true)/32767);
            case 6:return d.getUint8(pos);
            case 7:return d.getInt8(pos);
            case 8:return d.getUint16(pos,true);
            case 9:return d.getInt16(pos,true);
            case 10:return d.getUint32(pos,true);
            case 11:return d.getInt32(pos,true);
        }
    }
    function write(d,pos,f,x){
        const norm=(scale,min=0)=>Math.round(Math.max(min,Math.min(1,x))*scale);
        switch(f){
            case 0:return d.setFloat32(pos,x,true);
            case 1:return d.setUint16(pos,pixels.half(x),true);
            case 2:return d.setUint8(pos,norm(255));
            case 3:return d.setInt8(pos,norm(127,-1));
            case 4:return d.setUint16(pos,norm(65535),true);
            case 5:return d.setInt16(pos,norm(32767,-1),true);
            case 6:return d.setUint8(pos,x);
            case 7:return d.setInt8(pos,x);
            case 8:return d.setUint16(pos,x,true);
            case 9:return d.setInt16(pos,x,true);
            case 10:return d.setUint32(pos,x,true);
            case 11:return d.setInt32(pos,x,true);
        }
    }
    function vertexData(m,s){
        if(!small(s,3)||!stride(m,s))bad('vertex stream is absent');
        if(!m.vertexBytes)m.vertexBytes=[];
        if(m.vertexBytes[s])return m.vertexBytes[s];
        const len=stride(m,s);
        const bytes=new Uint8Array(checkLength(m.vertexCount*len)),view=new DataView(bytes.buffer);
        let at=0;
        for(const [i,f,d,stream] of layout(m)){
            if(stream!==s)continue;
            const src=m[channels[i]]||m.extraChannels?.[i]||[],size=widths[f];
            const skin=i>=12&&m.deformation?.offset&&S.meshes?.skins;
            for(let j=0;j<(skin?m.vertexCount:src.length);j++){
                const a=skin?skin.channel(m,i,d,j):ar(src[j]);
                if(!a)bad("invalid vertex skin data");
                for(let k=0;k<d;k++)write(view,at+j*len+k*size,f,a[k]??0);
            }
            at+=size*d;
        }
        return m.vertexBytes[s]=bytes;
    }
    function decode(m,s,bytes,begin,end){
        const len=stride(m,s),first=Math.floor(begin/len),last=Math.ceil(end/len);
        if(!len||!Number.isInteger(first)||!Number.isInteger(last)||first<0||first>last||last>m.vertexCount)
            bad('invalid vertex stream range');
        // A submitted frame can still own the old arrays. Commit new
        // lanes together, only after validation. This also isolates a
        // failed GPU write from the CPU view and from the previous draw.
        const next={extraChannels:(m.extraChannels||[]).slice()};
        const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
        let at=0;
        for(const [i,f,d,stream] of layout(m)){
            if(stream!==s)continue;
            const key=channels[i],prior=key?m[key]:next.extraChannels[i];
            const dst=first===0&&last===m.vertexCount?new Array(last):(prior||[]).slice(),size=widths[f];
            if(key)next[key]=dst;else next.extraChannels[i]=dst;
            for(let j=first;j<last;j++){
                const pos=at+j*len;
                const x=read(view,pos,f),y=d>1?read(view,pos+size,f):0,
                    z=d>2?read(view,pos+2*size,f):0,w=d>3?read(view,pos+3*size,f):i===3?1:0;
                if(!(Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(z)&&Number.isFinite(w)))
                    bad('non-finite vertex data');
                dst[j]=value(i,d,x,y,z,w);
            }
            at+=size*d;
        }
        if(layout(m).some(([i,,,id])=>i>=12&&id===s)&&S.meshes?.skins){
            Object.assign(next,{vertexCount:m.vertexCount,layout:m.layout,deformation:m.deformation});
            S.meshes.skins.direct(next);
        }
        Object.assign(m,next);
    }
    function transfer(data,src,from,to,count,shape){
        const kind=storage.codec(shape);
        if(!src||!small(from,src.length)||!small(count,src.length-from)||!small(to,Math.floor(data.length/kind.size)-count))
            bad('typed data range exceeds buffer');
        const pos=to*kind.size,length=count*kind.size;
        const view=new DataView(data.buffer,data.byteOffset+pos,length);
        const before=data.slice(pos,pos+length);
        try{
            for(let j=0;j<count;j++)kind.write(view,j*kind.size,src[from+j]);
        }catch(error){data.set(before,pos);throw error}
        return [pos,pos+length,before];
    }
    function vertexWrite(m,args,shape){
        const [data,from,to,count,s=0]=args;
        const dst=vertexData(m,s);
        const range=transfer(dst,data,from,to,count,shape);
        if(!count)return;
        try{decode(m,s,dst,range[0],range[1])}
        catch(error){dst.set(range[2],range[0]);throw error}
        dirty(m);
    }
    function indexStart(m,i){
        const p=part(m,i);
        if(p.start!=null)return p.start;
        let at=0;
        for(let j=0;j<i;j++)at+=m.parts[j].indices.length;
        return at;
    }
    function indexData(m){
        if(m.indexBytes)return m.indexBytes;
        const size=m.format?4:2;
        let n=0;
        for(let i=0;i<m.parts.length;i++)n=Math.max(n,indexStart(m,i)+m.parts[i].indices.length);
        const bytes=new Uint8Array(checkLength(n*size)),view=new DataView(bytes.buffer);
        for(let i=0;i<m.parts.length;i++){
            const start=indexStart(m,i)*size;
            m.parts[i].indices.forEach((x,j)=>write(view,start+j*size,m.format?10:8,x));
        }
        return m.indexBytes=bytes;
    }
    function unpack(m,start,n,validate=false,base=0){
        const bytes=indexData(m),size=m.format?4:2,view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
        if(!small(start,bytes.length/size)||!small(n,bytes.length/size-start))bad('submesh outside index data');
        const ix=new Array(n);
        for(let i=0;i<n;i++){
            const j=read(view,(start+i)*size,m.format?10:8);
            if(validate&&!small(j+base,m.vertexCount-1))bad('submesh index outside vertex data');
            ix[i]=j;
        }
        return ix;
    }
    function summary(m,p,calculate=true){
        let lo=Infinity,hi=-1;
        const min=v(Infinity,Infinity,Infinity),max=v(-Infinity,-Infinity,-Infinity);
        for(const k of p.indices){
            const index=k+p.base;
            // firstVertex is relative to baseVertex. Bounds use the
            // resolved vertex, just as a draw or GetIndices(true) does.
            if(k<lo)lo=k;
            if(k>hi)hi=k;
            const point=m.vertices[index];
            if(!calculate||!point)continue;
            for(const axis of ['x','y','z']){
                if(point[axis]<min[axis])min[axis]=point[axis];
                if(point[axis]>max[axis])max[axis]=point[axis];
            }
        }
        return {firstVertex:lo===Infinity?0:lo,vertexCount:lo===Infinity?0:hi-lo+1,
            bounds:min.x===Infinity?bounds():bounds(M.scale(M.add(min,max),.5),M.sub(max,min))};
    }
    function range(m,i){
        const p=part(m,i);
        return {...sd(indexStart(m,i),p.indices.length,p.mode),baseVertex:p.base,...(p.meta?{...p.meta,bounds:copy(p.meta.bounds)}:summary(m,p))};
    }
    function submesh(m,x,flags){
        if(!x)bad('missing submesh');
        const {indexStart:start,indexCount:n,topology:mode,baseVertex:base}=x;
        if(!Number.isInteger(base)||!complete(mode,n))bad('expected complete mesh primitives');
        const p={start,mode,base,indices:unpack(m,start,n,!(flags&1),base)};
        p.meta=flags&8?{firstVertex:x.firstVertex,vertexCount:x.vertexCount,bounds:copy(x.bounds)}:summary(m,p);
        return p;
    }
    function indexWrite(m,args,shape){
        const [src,from,to,count,flags]=args;
        const dst=indexData(m);
        const [start,end,before]=transfer(dst,src,from,to,count,shape);
        if(!count)return;
        const width=m.format?4:2,updates=[];
        try{
            for(let i=0;i<m.parts.length;i++){
                const p=m.parts[i],at=indexStart(m,i),n=p.indices.length;
                if((at+n)*width<=start||at*width>=end||!n)continue;
                updates.push([p,unpack(m,at,n,!(flags&1),p.base)]);
            }
        }catch(error){dst.set(before,start);throw error}
        for(const [p,indices] of updates){p.indices=indices;p.meta=null}
        dirty(m,true);
    }
    function setIndices(m,n,format){
        checkLength(n,1572864);
        if(format!==0&&format!==1)bad('expected UInt16 or UInt32 indices');
        m.indexBytes=new Uint8Array(n*(format?4:2));m.format=format;
        for(let i=0;i<m.parts.length;i++){
            const p=m.parts[i],start=indexStart(m,i);
            if(start+p.indices.length<=n){p.start=start;p.indices.fill(0)}
            else m.parts[i]={indices:[],start:0,base:0,mode:0};
        }
        dirty(m,true);
    }
    // GraphicsBuffer exposes a second copy of the vertex/index bytes. GPU
    // writes affect subsequent draws, never Mesh.GetVertices or ray casts.
    // Dispose closes one handle. Rebuilding a CPU buffer retires them all.
    function invalidate(m){
        if(!m?.gpu)return;
        for(const owner of m.gpu.owners.values()){owner.live=false;owner.commit=null}
        m.gpu=null;
        for(const n of m.users)n.drawMesh.draws=null;
        for(const n of m.streamUsers)if(n.drawMesh)n.drawMesh.draws=null;
    }
    const graphics=m=>m?.gpu?.view||m;
    function publish(m,index,bytes,from,to){
        const gpu=m.gpu;
        if(!gpu||from===to)return;
        const out={...(gpu.view||m),revision:++gpu.revision};
        if(index===-1){
            out.indexBytes=bytes;out.batches=null;
            out.parts=m.parts.map((p,i)=>({...p,indices:unpack(out,indexStart(m,i),p.indices.length)}));
        }else decode(out,index,bytes,from,to);
        gpu.view=out;
        for(const n of m.users)n.drawMesh.draws=null;
        for(const n of m.streamUsers)if(n.drawMesh)n.drawMesh.draws=null;
    }
    function borrow(m,index){
        if(index!==-1&&!small(index,3))bad('expected a vertex stream in 0 to 3');
        if(!m.gpu)m.gpu={owners:new Map(),revision:m.revision};
        let owner=m.gpu.owners.get(index);
        if(!owner){
            const element=index===-1?(m.format?4:2):stride(m,index);
            const skin=index!==-1&&entry(m,13)?.[3]===index;
            const flags=index===-1?(m.indexTarget??2):(m.vertexTarget??1)|(skin?16:4);
            const bytes=index===-1?indexData(m):vertexData(m,index);
            if(!element||!bytes.length)bad('mesh has no corresponding buffer');
            // Raw index buffers are padded to the next 32-bit word.
            const data=new Uint8Array(flags&32?(bytes.length+3)&~3:bytes.length);
            data.set(bytes);
            owner={live:true,flags,data,stride:element,commit:(at=0,n=data.length)=>publish(m,index,data,at,at+n)};
            m.gpu.owners.set(index,owner);
        }
        return S.compute.storage.meshBuffer(owner);
    }
    function call(m,name,args,flags){
        const [a,b,c,d]=args;
        switch(name){
            case 'get_vertexBufferTarget':return m.vertexTarget??1;
            case 'get_indexBufferTarget':return m.indexTarget??2;
            case 'set_vertexBufferTarget':invalidate(m);m.vertexTarget=a|1;return;
            case 'set_indexBufferTarget':invalidate(m);m.indexTarget=a|2;return;
            case 'GetVertexBuffer':return borrow(m,a);
            case 'GetIndexBuffer':return borrow(m,-1);
            case 'get_vertexAttributeCount':return layout(m).length;
            case 'get_vertexBufferCount':return m.vertexCount?new Set(layout(m).map(r=>r[3])).size:0;
            case 'GetVertexAttribute':{
                const row=layout(m)[a];
                if(!row)bad('no such vertex attribute');
                return vd(...row);
            }
            case 'GetVertexAttributes':{
                const list=layout(m).map(row=>vd(...row));
                if(!args.length)return list;
                if(!a)bad('missing vertex attribute destination');
                if(flags&16){
                    const n=Math.min(a.length,list.length);
                    for(let j=0;j<n;j++)a[j]=list[j];
                    return n;
                }
                fill(a,list);return list.length;
            }
            case 'GetVertexAttributeDimension':return entry(m,a)?.[2]??0;
            case 'GetVertexAttributeFormat':return entry(m,a)?.[1]??0;
            case 'GetVertexAttributeStream':return entry(m,a)?.[3]??-1;
            case 'GetVertexAttributeOffset':{
                const row=entry(m,a);return row?stride(m,row[3],a):-1;
            }
            case 'GetVertexBufferStride':return stride(m,a);
            case 'GetSubMesh':return range(m,a);
        }
        if(!m.readable)bad('UploadMeshData released the readable copy');
        switch(name){
            case 'SetVertexBufferParams':return configure(m,a,b);
            case 'SetVertexBufferData':return vertexWrite(m,args,flags);
            case 'SetIndexBufferParams':return setIndices(m,a,b);
            case 'SetIndexBufferData':return indexWrite(m,args,flags);
            case 'SetSubMesh':
                part(m,a);m.parts[a]=submesh(m,b,c);
                return dirty(m,true);
            case 'SetSubMeshes':{
                const start=args.length>=3?b:0,count=args.length>=3?c:a.length;
                if(!small(start,a.length)||!small(count,a.length-start)||count>1024)bad('invalid submesh range');
                indexData(m);
                const list=[];
                for(let i=0;i<count;i++)list.push(submesh(m,a[start+i],args.length>=3?d:b));
                m.parts=list;return dirty(m,true);
            }
            default:bad('unknown buffer operation '+name);
        }
    }
    return {descriptor,call,channel,nativeChannel,layout,summary,indexStart,graphics,invalidate,
        vertexData,indexData,unpack,decode,channels,fill};
}
