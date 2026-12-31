// Writable meshes keep Unity numbering on the CPU. The renderer remaps
// only the draw indices that exceed a Lens UInt16 buffer. Topology and
// vertex data have separate revisions so deformation reuses index buffers.
function polyProcedural(M,S){
    const {v,v2,q,color,copy,ar,vec,add,sub,unit,dot,cross,scale,clamp}=M;
    const pool=[],channels=['vertices','normals','tangents','colors','uv','uv2','uv3','uv4','uv5','uv6','uv7','uv8'];
    const uv=i=>channels[i+4];
    const keys=['x','y','z'];
    const bad=message=>{throw S.exception('Mesh: '+message)};
    const empty=()=>({indices:[],base:0,mode:0});
    const primitiveWidth=mode=>mode===0?3:mode===2?4:mode===3?2:mode===4||mode===5?1:0;
    const complete=(mode,n)=>n%primitiveWidth(mode)===0;
    function bounds(center=v(),size=v()){
        const extents=scale(size,.5);
        return {center,size,min:sub(center,extents),max:add(center,extents),extents};
    }
    const buffers=S.doc.meshBuffers?polyMeshBuffers(M,S,{bad,channels,bounds,dirty,part,fill,complete}):null;
    const skins=S.doc.skinSources?polySkinSources(M,S,{channels,dirty,fill,bounds}):null;
    const assembly=S.doc.meshAssembly?polyMeshAssembly(M,S,{bad,channels,create,measure,dirty,buffers,skins}):null;
    function create(name=''){
        const item={$type:'Mesh',$asset:true,$clone:true,name,readable:1,vertexCount:0,format:0,
            parts:[empty()],bounds:bounds(),names:[],frames:[],revision:1,topology:1,users:new Set(),streamUsers:new Set()};
        for(const c of channels)item[c]=[];
        return item;
    }
    function load(id){
        if(id==null)return null;
        if(pool[id])return pool[id];
        const source=S.doc.mutableMeshes[id];
        if(!source)bad('missing editable asset');
        let bytes=S.adapter.bytes(source.bytes);
        if(source.basis!=null)bytes=polyMeshResiduals(source,bytes,S.doc.meshes?.[source.basis],s=>S.adapter.bytes(s));
        return pool[id]=decode(source,bytes);
    }
    function decode(source,bytes){
        if(!source||!Number.isInteger(source.n)||source.n<0||source.n>262144||!Array.isArray(source.parts)||source.parts.length>1024)
            bad('invalid editable asset');
        const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
        const m=create(source.name);
        m.$clone=false;m.vertexCount=source.n;m.format=source.format;m.layout=source.layout?.map(row=>row.slice());
        m.bounds=bounds(vec(source.center),vec(source.size));
        let i=0;
        function f(){
            const a=data.getFloat32(i,true);i+=4;
            if(!Number.isFinite(a))bad('non-finite vertex');
            return a;
        }
        for(let j=0;j<channels.length;j++){
            if(j?!(source.flags&(1<<(j-1))):source.flags&2048)continue;
            const dst=m[channels[j]],width=m.layout?.find(d=>d[0]===j)?.[2]??2;
            for(let k=0;k<source.n;k++)dst.push(j<2?v(f(),f(),f()):j===2?q(f(),f(),f(),f()):j===3?color(f(),f(),f(),f()):
                width===4?q(f(),f(),f(),f()):width===3?v(f(),f(),f()):v2(f(),f()));
        }
        m.parts=source.parts.map(([n,base,mode=0,start,firstVertex,vertexCount,center,size])=>{
            if(!Number.isInteger(n)||!Number.isInteger(base)||n>1572864||!complete(mode,n)||n<0||i+n*4>data.byteLength)bad('invalid asset indices');
            const indices=[];
            while(n-->0){
                const a=data.getInt32(i,true);i+=4;
                if(a+base<0||a+base>=source.n)bad('index outside vertices');
                indices.push(a);
            }
            const p={indices,base,mode};
            if(start!=null)p.start=start;
            if(center&&size)p.meta={firstVertex,vertexCount,bounds:bounds(vec(center),vec(size))};
            return p;
        });
        if(i!==data.byteLength)bad('invalid asset size');
        if(source.lods){
            const count=source.lodCount,curve=source.lodCurve;
            if(!Number.isInteger(count)||count<1||count>32||source.lods.length!==m.parts.length||
                !Array.isArray(curve)||curve.length!==2||!curve.every(Number.isFinite))bad('invalid mesh LODs');
            m.lodCount=count;
            m.lodCurve={$type:'Mesh+LodSelectionCurve',$struct:true,lodSlope:curve[0],lodBias:curve[1]};
            for(let j=0;j<m.parts.length;j++){
                const table=source.lods[j],p=m.parts[j];
                if(!Array.isArray(table)||table.length!==count)bad('missing mesh LOD range');
                p.lods=table.map(([indexStart,indexCount])=>{
                    if(!Number.isInteger(indexStart)||!Number.isInteger(indexCount)||indexStart<0||indexCount<0||
                        !complete(p.mode,indexCount)||indexStart+indexCount>p.indices.length)bad('invalid mesh LOD range');
                    return {$type:'MeshLodRange',$struct:true,indexStart,indexCount};
                });
            }
        }
        if(source.deformation)skins.rows(m,source.deformation);
        return m;
    }
    function clone(m,suffix='(Clone)'){
        const result=create(m.name+suffix);
        for(const c of channels)result[c]=m[c].map(copy);
        result.parts=m.parts.map(part=>({...part,indices:part.indices.slice(),meta:part.meta&&{...part.meta,bounds:copy(part.meta.bounds)}}));
        result.distribution=m.distribution?.slice();
        result.lodCount=m.lodCount;result.lodCurve=copy(m.lodCurve);
        for(let i=0;i<m.parts.length;i++)if(m.parts[i].lods)result.parts[i].lods=m.parts[i].lods.map(copy);
        result.layout=m.layout?.map(row=>row.slice());
        result.vertexBytes=m.vertexBytes?.map(data=>data.slice());
        result.extraChannels=m.extraChannels?.map(row=>row.map(copy));
        result.indexBytes=m.indexBytes?.slice();
        result.vertexTarget=m.vertexTarget;result.indexTarget=m.indexTarget;
        result.bounds=copy(m.bounds);result.format=m.format;result.vertexCount=m.vertexCount;
        result.deformation=m.deformation;result.names=m.names.slice();result.frames=m.frames.map(f=>f.slice());
        return result;
    }
    function update(n){
        const stream=n.drawMesh,m=stream.mesh;
        stream.draws=null;
        n.bounds=m?{center:ar(m.bounds.center),size:ar(m.bounds.size)}:{center:[0,0,0],size:[0,0,0]};
    }
    function assign(n,m,instance){
        n.drawMesh?.mesh?.users.delete(n);
        n.drawMesh={mesh:m,instance};
        if(m)m.users.add(n);
        update(n);
    }
    function blank(n){
        if(!n.parts?.length)n.parts=[{color:color(),metallic:0,roughness:.7}];
    }
    function attach(n,raw){
        if(n.components.MeshFilter)return n.components.MeshFilter;
        const result=S.attach(n,'MeshFilter');
        if(raw?.runtimeMesh!==undefined)assign(n,raw.runtimeMesh,false);
        else if(raw?.filterMesh!=null){
            // Keep the packed static visual and defer the larger editable
            // copy until the first access. A shared asset may have been
            // touched by an earlier renderer, including an inactive one.
            n.filterId=raw.filterMesh;
            if(pool[n.filterId]||S.doc.mutableMeshes[n.filterId]?.lods)assign(n,load(n.filterId),false);
        }
        return result;
    }
    function addComponent(n,type){
        if(type==='MeshFilter')return attach(n);
        n.kind=type;blank(n);n.materialCount=0;return S.attach(n,type);
    }
    function getMesh(n,instance){
        if(!n.drawMesh){
            const m=load(n.filterId);
            if(m){
                // MeshFilter.sharedMesh mutations must reach every filter,
                // even those that never execute a getter themselves.
                for(const other of S.nodes)if(other.filterId===n.filterId&&!other.dead&&!other.drawMesh)assign(other,m,false);
            }else assign(n,null,false);
        }
        const state=n.drawMesh;
        if(instance&&(!state.instance||!state.mesh))
            assign(n,state.mesh?clone(state.mesh,' Instance'):create(),true);
        return n.drawMesh.mesh;
    }
    function setStream(n,extra){
        n.vertexStream?.streamUsers.delete(n);
        n.vertexStream=extra&&!extra.$dead?extra:null;
        if(n.vertexStream){
            n.vertexStream.streamUsers.add(n);
            if(n.components.MeshFilter&&!n.drawMesh)getMesh(n,false);
        }
        if(n.drawMesh)n.drawMesh.draws=null;
    }
    function release(n){
        n.drawMesh?.mesh?.users.delete(n);
        n.vertexStream?.streamUsers.delete(n);
    }
    // Attribute overrides do not change MeshFilter.sharedMesh, its bounds,
    // physics, or submeshes. Cache the merged view only on this renderer.
    function renderMesh(n){
        const base=buffers?buffers.graphics(n.drawMesh?.mesh):n.drawMesh?.mesh;
        const extra=buffers?buffers.graphics(n.vertexStream):n.vertexStream;
        if(!base||!extra||extra.$dead||extra===base||base.vertexCount!==extra.vertexCount)return base;
        const out={...base};
        for(const key of channels)if(extra[key].length===base.vertexCount)out[key]=extra[key];
        return out;
    }
    function destroy(m){
        if(!m?.$clone||m.$dead)return;
        buffers?.invalidate(m);
        skins?.expire(m);
        S.cooking?.forget(m);
        m.$dead=true;for(const n of m.users)assign(n,null,false);
        for(const n of m.streamUsers)setStream(n,null);
    }
    function dirty(m,topology=false){
        buffers?.invalidate(m);
        S.cooking?.forget(m);
        m.revision++;if(topology){m.topology++;m.batches=m.lodBatches=null}
        if(skins)skins.touched(m);
        for(const n of m.users)update(n);
        for(const n of m.streamUsers)if(n.drawMesh)n.drawMesh.draws=null;
    }
    // Commit one complete geometry revision without exposing a partial
    // vertex/index pair. Preserve every reference to the destination Mesh.
    function replace(m,data,collider=null){
        if(!m||m.$dead||!m.readable)bad('expected a readable mesh');
        if(collider){
            if(!collider.shape||!S.cooking)bad('expected a live MeshCollider');
            S.cooking.replace(collider.shape,data,m);
        }
        m.vertexBytes=m.indexBytes=m.layout=null;m.extraChannels=[];
        if(skins)skins.clear(m,false);
        m.names=[];m.frames=[];
        for(const key of channels)m[key]=data[key];
        m.vertexCount=data.vertexCount;m.parts=data.parts;m.bounds=data.bounds;m.format=data.format;
        dirty(m,true);
    }
    function measure(m){
        let lo,hi;
        for(const p of m.vertices){
            if(!lo){lo=copy(p);hi=copy(p);continue}
            for(const k of keys){lo[k]=Math.min(lo[k],p[k]);hi[k]=Math.max(hi[k],p[k])}
        }
        m.bounds=lo?bounds(scale(add(lo,hi),.5),sub(hi,lo)):bounds();
        for(const n of m.users)update(n);
    }
    function absolute(part,base=true,level=0){
        const range=part.lods?.[level];
        if(range){
            const indices=part.indices.slice(range.indexStart,range.indexStart+range.indexCount);
            return base&&part.base?indices.map(i=>i+part.base):indices;
        }
        return base&&part.base?part.indices.map(i=>i+part.base):part.indices.slice();
    }
    function triangles(part,apply=true,level=0){
        const indices=absolute(part,apply,level);
        if(part.mode===0)return indices;
        const out=[];
        if(part.mode===2)for(let i=0;i<indices.length;i+=4){
            const a=indices[i],b=indices[i+1],c=indices[i+2],d=indices[i+3];
            out.push(a,b,c,a,c,d);
        }
        return out;
    }
    function normals(m){
        const out=m.vertices.map(()=>v());
        for(const part of m.parts){
            const ix=triangles(part);
            for(let i=0;i<ix.length;i+=3){
                const a=ix[i],b=ix[i+1],c=ix[i+2],p=m.vertices[a];
                if(!p||!m.vertices[b]||!m.vertices[c])continue;
                const n=cross(sub(m.vertices[b],p),sub(m.vertices[c],p));
                out[a]=add(out[a],n);out[b]=add(out[b],n);out[c]=add(out[c],n);
            }
        }
        m.normals=out.map(p=>unit(p));buffers?.channel(m,'normals',m.vertexCount,0,3);dirty(m);
    }
    function tangents(m){
        if(!m.normals.length||!m.uv.length){
            m.tangents=m.vertices.map(()=>q(1,0,0,1));buffers?.channel(m,'tangents',m.vertexCount,0,4);dirty(m);return;
        }
        const u=m.vertices.map(()=>v()),w=m.vertices.map(()=>v());
        for(const part of m.parts){
            const ix=triangles(part);
            for(let i=0;i<ix.length;i+=3){
                const a=ix[i],b=ix[i+1],c=ix[i+2],p=m.vertices[a],uv=m.uv[a];
                if(!p||!m.vertices[b]||!m.vertices[c])continue;
                const f=sub(m.vertices[b],p),g=sub(m.vertices[c],p);
                const x=m.uv[b].x-uv.x,y=m.uv[b].y-uv.y,h=m.uv[c].x-uv.x,j=m.uv[c].y-uv.y;
                const det=x*j-y*h;
                if(Math.abs(det)<1e-10)continue;
                const s=scale(sub(scale(f,j),scale(g,y)),1/det),t=scale(sub(scale(g,x),scale(f,h)),1/det);
                for(const k of [a,b,c]){u[k]=add(u[k],s);w[k]=add(w[k],t)}
            }
        }
        m.tangents=m.normals.map((n,i)=>{
            const t=unit(sub(u[i],scale(n,dot(n,u[i]))));
            if(!dot(t,t))return q(1,0,0,1);
            return q(t.x,t.y,t.z,dot(cross(n,t),w[i])<0?-1:1);
        });
        buffers?.channel(m,'tangents',m.vertexCount,0,4);dirty(m);
    }
    function part(m,i){
        if(!m.parts[i])bad('submesh '+i+' is out of range');
        return m.parts[i];
    }
    function source(name,data,start,count){
        const native=data?.$meshSource!==undefined,length=native?S.buffers.count(data.$meshSource):data?.length??0;
        if(start===undefined){start=0;count=length}
        if(start<0||count<0||start+count>length)
            throw S.exception('Mesh.'+name+' invalid source range','System.ArgumentOutOfRangeException');
        if(native)return buffers.nativeChannel(name,data,start,count);
        return {values:start===0&&count===length?data||[]:data.slice(start,start+count)};
    }
    function setIndices(m,data,slot,mode=0,calculate=1,base=0){
        part(m,slot);
        if(!primitiveWidth(mode))bad('invalid mesh topology');
        if(data.length>1572864||!complete(mode,data.length))bad('invalid index count');
        if(data.some(i=>!Number.isInteger(i)||i<0||i+base>=m.vertexCount||i+base<0||(!m.format&&i>65535)))
            bad('index outside vertex buffer');
        m.indexBytes=null;
        for(const p of m.parts)p.start=null;
        m.parts[slot]={mode,indices:data.slice(),base};
        if(calculate)measure(m);
        dirty(m,true);
    }
    function fill(dst,src){
        dst.length=0;for(const value of src)dst.push(value);
        dst.$version=(dst.$version||0)+1;
    }
    const fromBytes=p=>color(...ar(p).map(x=>x/255));
    const toBytes=p=>color(...ar(p).map(x=>Math.round(clamp(x)*255)));
    const caps={Vertices:'vertices',Normals:'normals',Tangents:'tangents',Colors:'colors'};
    function zero(key){
        if(key==='colors')return color(0,0,0,0);
        if(key==='tangents')return q(0,0,0,0);
        return key.startsWith('uv')?v2():v();
    }
    function write(m,key,arr,bytes,width){
        const values=(arr||[]).map(bytes?fromBytes:copy);
        if(values.some(p=>!p||ar(p).some(k=>!Number.isFinite(k))))bad('non-finite '+key);
        if(key==='vertices'){
            if(values.length>262144)bad('exceeded 262,144 vertices');
            if(m.vertexCount!==values.length)for(const k of channels){
                if(k===key||!m[k].length)continue;
                m[k]=m[k].slice(0,values.length);
                while(m[k].length<values.length)m[k].push(zero(k));
            }
            skins?.resize(m,values.length);
            m.vertexCount=values.length;
        }else if(values.length&&values.length!==m.vertexCount)bad(key+' length must match vertexCount');
        const layout=m[key].length!==values.length;
        buffers?.channel(m,key,values.length,bytes?2:0,width??(values.length?ar(values[0]).length:0));
        m[key]=values;
        if(key==='vertices'&&layout)measure(m);
        dirty(m,layout);
    }
    function call(type,name,m,args,flags=0){
        if(type==='Mesh'&&S.meshData&&name!=='UploadMeshData'&&(name.includes('MeshData')||name.includes('Lod')||name.includes('_lod')))
            return S.meshData.call(type,name,m,args,flags);
        const [a,b,c,d,e,f,g,h]=args;
        if(type==='MeshRenderer'){
            if(name==='get_additionalVertexStreams')return m.$node.vertexStream||null;
            if(name==='set_additionalVertexStreams')return setStream(m.$node,a);
        }
        if(type==='MeshFilter'){
            const n=m.$node,instance=name.endsWith('_mesh');
            if(name.startsWith('set_'))return assign(n,a,instance);
            return getMesh(n,instance);
        }
        if(name==='.ctor')return create();
        if(!m?.users)bad('geometry is unavailable on a skinned mesh');
        if(m.$dead)bad('mesh has been destroyed');
        switch(name){
            case 'get_bounds':return copy(m.bounds);
            case 'set_bounds':m.bounds=copy(a);for(const n of m.users)update(n);return;
            case 'get_isReadable':return m.readable;
            case 'get_subMeshCount':return m.parts.length;
            case 'get_indexFormat':return m.format;
            case 'HasVertexAttribute':return +(buffers?buffers.layout(m).some(row=>row[0]===a):!!m[channels[a]]?.length);
            case 'GetTopology':return part(m,a).mode;
            case 'GetBaseVertex':return part(m,a).base;
            case 'GetIndexCount':return S.meshData?S.meshData.lodRange(m,a,b).indexCount:part(m,a).indices.length;
            case 'GetIndexStart':return (part(m,a).start??m.parts.slice(0,a).reduce((n,p)=>n+p.indices.length,0))+
                (S.meshData?S.meshData.lodRange(m,a,b).indexStart:0);
            case 'MarkDynamic':m.dynamic=true;return;
            case 'MarkModified':return dirty(m);
            case 'UploadMeshData':if(a)m.readable=0;return;
        }
        if(assembly?.operations.has(name))return assembly.call(m,name,args);
        if(buffers&&(name.includes('VertexBuffer')||name.includes('VertexAttribute')||name.includes('IndexBuffer')||name.startsWith('SetSubMesh')||
            name==='GetSubMesh'||name==='get_vertexAttributeCount'||name==='get_vertexBufferCount'||name.endsWith('BufferTarget')))
            return buffers.call(m,name,args,flags);
        if(!m.readable)bad('UploadMeshData released the readable copy');
        const byte=flags&2;
        switch(name){
            case 'Clear':
                if(buffers)buffers.layout(m);
                if(a===0||a===false)m.layout=[];
                m.vertexBytes=m.indexBytes=null;m.extraChannels=[];
                for(const k of channels)m[k]=[];
                if(skins)skins.clear(m,!!m.layout&&a!==0&&a!==false);
                m.names=[];m.frames=[];
                m.vertexCount=0;m.parts=[empty()];dirty(m,true);return;
            case 'set_subMeshCount':
                if(a<0||a>1024)bad('invalid subMeshCount');
                while(m.parts.length<a)m.parts.push(empty());
                m.parts.length=a;dirty(m,true);return;
            case 'set_indexFormat':
                if(a!==m.format){m.format=a;m.parts=[empty()];m.indexBytes=null;dirty(m,true)}
                return;
            case 'get_triangles':return m.parts.flatMap(p=>triangles(p));
            case 'set_triangles':m.parts=[empty()];return setIndices(m,a||[],0);
            case 'GetIndices':case 'GetTriangles':{
                const dst=Array.isArray(a),i=dst?b:a,l=flags&32?(dst?c:b):0;
                const base=(flags&32?(dst?d:c):(dst?c:b))!==0;
                if(S.meshData)S.meshData.lodRange(m,i,l);
                const out=(name==='GetIndices'?absolute:triangles)(part(m,i),base,l);
                if(dst)return fill(a,out);
                return out;
            }
            case 'SetTriangles':case 'SetIndices':{
                const src=source(name,a,flags&1?b:undefined,c).values;
                let at=flags&1?3:1;
                const mode=name==='SetIndices'?args[at++]:0,slot=args[at++],level=flags&32?args[at++]:0;
                if((flags&32)||m.lodCount>1)return S.meshData.setLevel(m,src,slot,mode,args[at],args[at+1],level);
                return setIndices(m,src,slot,mode,args[at],args[at+1]);
            }
            case 'RecalculateBounds':return measure(m);
            case 'RecalculateNormals':return normals(m);
            case 'RecalculateTangents':return tangents(m);
            case 'set_colors32':return write(m,'colors',a,true);
            case 'get_colors32':return m.colors.map(toBytes);
            case 'GetUVs':case 'SetUVs':{
                if(a<0||a>=8)throw S.exception('The uv index is invalid. Must be in the range 0 to 7.','System.ArgumentOutOfRangeException');
                if(name==='SetUVs'){
                    const data=source(name,b,flags&1?c:undefined,d);
                    return write(m,uv(a),data.values,false,data.width);
                }
                return fill(b,m[uv(a)].map(p=>flags&8?q(p.x,p.y,p.z||0,p.w||0):flags&4?v(p.x,p.y,p.z||0):v2(p.x,p.y)));
            }
        }
        const prop=name.slice(4),k=caps[name.slice(3)];
        if(k){
            if(name.startsWith('Get'))return fill(a,m[k].map(byte?toBytes:copy));
            const data=source(name,a,flags&1?b:undefined,c);
            return write(m,k,data.values,byte||data.bytes,data.width);
        }
        if(channels.includes(prop)){
            if(name.startsWith('get_'))return m[prop].map(p=>prop.startsWith('uv')?v2(p.x,p.y):copy(p));
            return write(m,prop,a);
        }
        bad('unsupported Mesh.'+name);
    }
    // Select per renderer. An instanced submission can use a different
    // level from a second submission of the very same shared mesh.
    function meshLevel(n,camera=n.onlyCamera||S.map[S.doc.camera],capture=null){
        const m=n.drawMesh?.mesh,count=m?.lodCount||1;
        if(count<=1)return 0;
        const chosen=n.forceMeshLod??-1;
        if(chosen>=0)return Math.min(count-1,chosen);
        const bias=n.meshLodSelectionBias||0;
        let level=0;
        const slope=m.lodCurve?.lodSlope||0;
        if(slope>.0001&&camera?.projection){
            const viewer=!capture&&!S.doc.display&&S.adapter.viewer?.();
            const projection=capture?.projection||camera.projection;
            const pose=capture?.pose||(!viewer&&S.cameras.motion(camera));
            const lens=viewer?.image||S.cameras.output(projection,pose);
            const eye=viewer?.eye||pose.p;
            const height=Math.max(1,viewer?.height||S.cameras.pixels(projection).height||S.screen?.height||1);
            const box=S.rendererBounds(n),h=box.extents;
            const diameter=2*Math.sqrt(Math.max(1e-5,dot(h,h)));
            const size=lens.ortho?lens.size:2*Math.tan(lens.fov*.5)*M.len(sub(eye,box.center));
            const tolerance=S.host?.level?.meshLodThreshold??1;
            const error=tolerance*size/(height*diameter);
            if(error>0)level=Math.max(0,Math.log2(error)*slope+m.lodCurve.lodBias);
        }
        return Math.floor(clamp(level+bias,0,count-1));
    }
    function batch(m,part,level=0){
        const mode=part.mode===2?0:part.mode;
        const indices=mode?absolute(part,true,level):triangles(part,true,level);
        if(!indices.length||mode===4&&indices.length<2||indices.some(i=>!Number.isInteger(i)||i<0||i>=m.vertexCount))return [];
        if(m.vertexCount<=65535)return [mode?{mode,indices}:{indices}];
        const out=[],width=primitiveWidth(mode);
        let source=[],map=new Map(),local=[];
        function append(idx){
            if(!map.has(idx)){map.set(idx,source.length);source.push(idx)}
            local.push(map.get(idx));
        }
        function flush(){
            out.push(mode?{mode,indices:local,source}:{indices:local,source});
            source=[];local=[];map.clear();
        }
        for(let i=0;i<indices.length;i++){
            if(i%width===0&&source.length>65535-width){
                flush();
                if(mode===4)append(indices[i-1]);
            }
            append(indices[i]);
        }
        if(local.length)flush();
        return out;
    }
    function draws(n){
        const state=n.drawMesh;
        const deform=n.kind==='SkinnedMeshRenderer'&&!!skins;
        if(deform&&skins.changedShape(n))state.draws=null;
        const level=meshLevel(n);
        if(state.draws&&state.level===level)return state.draws;
        state.level=level;
        const m=buffers?buffers.graphics(state.mesh):state.mesh,result=state.draws=[];
        if(!m||m.$dead||!m.vertexCount||!m.parts.length||n.kind!=='MeshRenderer'&&!n.terrain&&!deform)return result;
        let batches;
        if(level){
            const cache=m.lodBatches??=[];
            batches=cache[level]??=m.parts.map(part=>batch(m,part,level));
        }else batches=m.batches??=m.parts.map(part=>batch(m,part));
        const view=deform?skins.drawView(n,m):renderMesh(n);
        const skin=deform?skins.palette(n,m):null;
        if(skin===false||view.vertices.length!==m.vertexCount)return result;
        blank(n);
        const slots=n.slots||n.parts;
        const single=n.selectedSubmesh!==undefined;
        for(let i=0;i<(single?1:Math.max(slots.length,m.parts.length));i++){
            const surface=slots[Math.min(i,slots.length-1)];
            const parts=batches[single?n.selectedSubmesh:Math.min(i,m.parts.length-1)];
            if(surface&&parts)for(const data of parts)result.push({mesh:view,part:surface,data,skin});
        }
        return result;
    }
    function interleaved(draw,tangent=false,extended=false,requireColors=false,secondary=false){
        const {mesh:m,part,data}=draw,uv=part.uv||[1,1,0,0],tint=requireColors||m.colors.length!==0;
        const authored=tangent&&m.tangents.length===m.vertexCount;
        const count=data.source?data.source.length:m.vertexCount;
        const out=Array(count*(8+(tint?4:0)+(tangent?4:0)+(extended?2:0)));
        // Derive on untransformed UVs. A negative texture scale changes
        // the sampled texel, not the authored tangent frame.
        let derived=null;
        if(tangent&&!authored){
            const raw=Array(count*8);
            for(let i=0,k=0;i<count;i++){
                const j=data.source?data.source[i]:i;
                const p=m.vertices[j],a=m.normals[j],t=m.uv[j];
                raw[k++]=p.x;raw[k++]=p.y;raw[k++]=-p.z;
                raw[k++]=a?.x||0;raw[k++]=a?.y||0;raw[k++]=a?-a.z:1;
                raw[k++]=t?.x||0;raw[k++]=t?.y||0;
            }
            derived=polyTangents(raw,data.mode?[]:data.indices);
        }
        for(let j=0,k=0;j<count;j++){
            const i=data.source?data.source[j]:j;
            const p=m.vertices[i],a=m.normals[i],t=m.uv[i];
            out[k++]=p.x;out[k++]=p.y;out[k++]=-p.z;
            out[k++]=a?.x||0;out[k++]=a?.y||0;out[k++]=a?-a.z:1;
            out[k++]=(t?.x||0)*uv[0]+uv[2];out[k++]=(t?.y||0)*uv[1]+uv[3];
            if(tint){
                const c=m.colors[i]||{r:1,g:1,b:1,a:1};
                out[k++]=c.r;out[k++]=c.g;out[k++]=c.b;out[k++]=c.a;
            }
            if(extended){
                // Distance fields use the upper UV0 pair. Mesh lightmaps
                // read the independent UV1 stream in the same GPU slot.
                const u=secondary?m.uv2[i]:null;
                out[k++]=(secondary?u?.x:t?.z)||0;
                out[k++]=(secondary?u?.y:t?.w)||0;
            }
            if(authored){
                const u=m.tangents[i];
                out[k++]=u.x;out[k++]=u.y;out[k++]=-u.z;out[k++]=-u.w;
            }else if(derived){
                for(let d=0;d<4;d++)out[k++]=derived[4*j+d];
            }
        }
        return draw.skin?skins.interleave(draw,out):out;
    }
    // Compare actual cooked shapes, including scale and child transforms.
    // A moved static collider or an edited path must not reuse stale points.
    // Capsule endpoints may be reversed. Polygon paths may start at any
    // vertex, in either winding. Edge chains preserve their direction.
    function matchesShape(current,stored){
        const [kind,radius,points]=stored,a=current.p,n=points.length;
        // Unity stores body-local vertices after single-precision world
        // transforms. A rotated box can gain a fraction of a micrometre.
        const close=(x,y)=>Math.fround(x)===Math.fround(y)||Math.abs(x-y)<=1e-6;
        if(current.type!==kind||n!==a.length||Math.fround(current.r||0)!==Math.fround(radius))return false;
        function same(from,step){
            for(let i=0,j=from;i<n;i+=2,j=(j+step+n)%n)
                if(!close(a[i],points[j])||!close(a[i+1],points[j+1]))return false;
            return true;
        }
        if(same(0,2))return true;
        if(kind===1)return same(2,2);
        if(kind===2)for(let j=0;j<n;j+=2)if(same(j,2)||same(j,-2))return true;
        return false;
    }
    function captured(saved,records,frame,[position,rotation,delaunay]){
        if(!saved||!records.length||records.length!==saved.records.length)return;
        const id=delaunay?saved.delaunay:saved.plain;
        if(id<0||!records.every((r,i)=>matchesShape(r,saved.records[i])))return;
        const bytes=S.adapter.bytes(S.doc.colliderTriangles[id]);
        const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
        const count=view.getUint32(0,true),size=view.getUint32(4,true),stride=count>65535?4:2;
        if(!count||count>262144||!size||size%3||8+count*8+size*stride!==bytes.length)
            bad('invalid 2D collider topology');
        // Each CreateMesh result can be edited or destroyed independently.
        const vertices=new Array(count),indices=new Array(size);
        let at=8;
        for(let i=0;i<count;i++,at+=8){
            let p=v(view.getFloat32(at,true),view.getFloat32(at+4,true));
            if(rotation)p=M.rotate(frame.q,p);
            if(position)p=add(p,frame.pos);
            vertices[i]=p;
        }
        for(let i=0;i<size;i++,at+=stride){
            const k=stride===2?view.getUint16(at,true):view.getUint32(at,true);
            if(k>=count)bad('invalid 2D collider index');
            indices[i]=k;
        }
        return {vertices,indices};
    }
    function collider(records,frame,args,saved){
        const result=captured(saved,records,frame,args)||polyColliderMesh(M,records,frame,args);
        if(!result.indices.length)return null;
        const m=create('Collider Mesh');
        m.vertices=result.vertices;m.vertexCount=m.vertices.length;
        m.format=+(m.vertexCount>65535);
        setIndices(m,result.indices,0);return m;
    }
    function unload(m){
        const i=pool.indexOf(m);
        if(i<0)return;
        buffers?.invalidate(m);
        for(const n of Array.from(m.users))assign(n,null,false);
        for(const n of m.streamUsers)setStream(n,null);
        pool[i]=null;
    }
    return {skins,buffers,assembly,load,decode,call,clone,setIndices,pool,unload,getMesh,addComponent,attach,release,destroy,setStream,renderMesh,meshLevel,draws,interleaved,collider,create,assign,dirty,replace,measure,triangles,bounds};
}
