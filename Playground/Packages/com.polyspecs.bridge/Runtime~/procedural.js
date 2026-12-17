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
    function bounds(center=v(),size=v()){
        const extents=scale(size,.5);
        return {center,size,min:sub(center,extents),max:add(center,extents),extents};
    }
    function create(name=''){
        const item={$type:'Mesh',$asset:true,$clone:true,name,readable:1,vertexCount:0,format:0,
            parts:[empty()],bounds:bounds(),names:[],frames:[],revision:1,topology:1,users:new Set()};
        for(const c of channels)item[c]=[];
        return item;
    }
    function load(id){
        if(id==null)return null;
        if(pool[id])return pool[id];
        const source=S.doc.mutableMeshes[id];
        if(!source||source.n<0||source.n>262144||source.parts.length>1024)bad('invalid editable asset');
        const bytes=S.adapter.bytes(source.bytes),data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
        const m=create(source.name);
        m.$clone=false;m.vertexCount=source.n;m.format=source.format;
        m.bounds=bounds(vec(source.center),vec(source.size));
        let i=0;
        function f(){
            const a=data.getFloat32(i,true);i+=4;
            if(!Number.isFinite(a))bad('non-finite vertex');
            return a;
        }
        for(let j=0;j<channels.length;j++){
            if(j&&!(source.flags&(1<<(j-1))))continue;
            const dst=m[channels[j]];
            for(let k=0;k<source.n;k++)dst.push(j<2?v(f(),f(),f()):j===2?q(f(),f(),f(),f()):j===3?color(f(),f(),f(),f()):v2(f(),f()));
        }
        m.parts=source.parts.map(([n,base])=>{
            if(n%3||n<0||i+n*4>data.byteLength)bad('invalid asset indices');
            const indices=[];
            while(n-->0){
                const a=data.getInt32(i,true);i+=4;
                if(a+base<0||a+base>=source.n)bad('index outside vertices');
                indices.push(a);
            }
            return {indices,base,mode:0};
        });
        if(i!==data.byteLength)bad('invalid asset size');
        return pool[id]=m;
    }
    function clone(m,suffix='(Clone)'){
        const result=create(m.name+suffix);
        for(const c of channels)result[c]=m[c].map(copy);
        result.parts=m.parts.map(part=>({...part,indices:part.indices.slice()}));
        result.bounds=copy(m.bounds);result.format=m.format;result.vertexCount=m.vertexCount;
        return result;
    }
    function update(n){
        const stream=n.drawMesh,m=stream.mesh;
        stream.draws=null;
        n.bounds=m?{center:ar(m.bounds.center),size:ar(m.bounds.size)}:{center:[0,0,0],size:[0,0,0]};
    }
    function assign(n,m,instance){
        release(n);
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
            if(pool[n.filterId])assign(n,pool[n.filterId],false);
        }
        return result;
    }
    function addComponent(n,type){
        if(type==='MeshFilter')return attach(n);
        n.kind='MeshRenderer';blank(n);return S.attach(n,'MeshRenderer');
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
    function release(n){n.drawMesh?.mesh?.users.delete(n)}
    function destroy(m){
        if(!m?.$clone||m.$dead)return;
        m.$dead=true;for(const n of m.users)assign(n,null,false);
    }
    function dirty(m,topology=false){
        m.revision++;if(topology){m.topology++;m.batches=null}
        for(const n of m.users)update(n);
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
    function absolute(part,base=true){
        return base&&part.base?part.indices.map(i=>i+part.base):part.indices.slice();
    }
    function triangles(part,apply=true){
        const indices=absolute(part,apply);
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
        m.normals=out.map(p=>unit(p));dirty(m);
    }
    function tangents(m){
        if(!m.normals.length||!m.uv.length){
            m.tangents=m.vertices.map(()=>q(1,0,0,1));dirty(m);return;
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
        dirty(m);
    }
    function part(m,i){
        if(!m.parts[i])bad('submesh '+i+' is out of range');
        return m.parts[i];
    }
    function slice(data,start=0,count=data.length){
        if(start<0||count<0||start+count>data.length)bad('invalid source range');
        return data.slice(start,start+count);
    }
    function setIndices(m,data,slot,mode=0,calculate=1,base=0){
        part(m,slot);
        if(mode!==0&&mode!==2)bad('use triangles or quads for MeshRenderer geometry');
        if(data.length>1572864||data.length%(mode===2?4:3))bad('invalid index count');
        if(data.some(i=>!Number.isInteger(i)||i<0||i+base>=m.vertexCount||i+base<0||(!m.format&&i>65535)))
            bad('index outside vertex buffer');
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
    function write(m,key,arr,bytes){
        const values=(arr||[]).map(bytes?fromBytes:copy);
        if(values.some(p=>!p||ar(p).some(k=>!Number.isFinite(k))))bad('non-finite '+key);
        if(key==='vertices'){
            if(values.length>262144)bad('exceeded 262,144 vertices');
            if(m.vertexCount!==values.length)for(const k of channels){
                if(k===key||!m[k].length)continue;
                if(m[k].length>values.length)m[k].length=values.length;
                while(m[k].length<values.length)m[k].push(zero(k));
            }
            m.vertexCount=values.length;
        }else if(values.length&&values.length!==m.vertexCount)bad(key+' length must match vertexCount');
        const layout=m[key].length!==values.length;
        m[key]=values;
        if(key==='vertices'&&layout)measure(m);
        dirty(m,layout);
    }
    function call(type,name,m,args,flags=0){
        const [a,b,c,d,e,f,g]=args;
        if(type==='MeshFilter'){
            const n=m.$node,instance=name.endsWith('_mesh');
            if(name.startsWith('set_'))return assign(n,a,instance);
            return getMesh(n,instance);
        }
        if(name==='.ctor')return create();
        if(!m?.users)bad('geometry is unavailable on a skinned mesh');
        switch(name){
            case 'get_bounds':return copy(m.bounds);
            case 'set_bounds':m.bounds=copy(a);for(const n of m.users)update(n);return;
            case 'get_isReadable':return m.readable;
            case 'get_subMeshCount':return m.parts.length;
            case 'get_indexFormat':return m.format;
            case 'HasVertexAttribute':return +!!m[channels[a]]?.length;
            case 'GetTopology':return part(m,a).mode;
            case 'GetBaseVertex':return part(m,a).base;
            case 'GetIndexCount':return part(m,a).indices.length;
            case 'GetIndexStart':return m.parts.slice(0,a).reduce((n,p)=>n+p.indices.length,0);
            case 'MarkDynamic':m.dynamic=true;return;
            case 'MarkModified':return dirty(m);
            case 'UploadMeshData':if(a)m.readable=0;return;
        }
        if(!m.readable)bad('UploadMeshData released the readable copy');
        const byte=flags&2;
        switch(name){
            case 'Clear':
                for(const k of channels)m[k]=[];
                m.vertexCount=0;m.parts=[empty()];measure(m);dirty(m,true);return;
            case 'set_subMeshCount':
                if(a<0||a>1024)bad('invalid subMeshCount');
                while(m.parts.length<a)m.parts.push(empty());
                m.parts.length=a;dirty(m,true);return;
            case 'set_indexFormat':
                if(a!==m.format){m.format=a;m.parts=[empty()];dirty(m,true)}
                return;
            case 'get_triangles':return m.parts.flatMap(p=>triangles(p));
            case 'set_triangles':m.parts=[empty()];return setIndices(m,a||[],0);
            case 'GetIndices':case 'GetTriangles':{
                const dst=Array.isArray(a),i=dst?b:a,base=(dst?c:b)!==0;
                const out=(name==='GetIndices'?absolute:triangles)(part(m,i),base);
                if(dst)return fill(a,out);
                return out;
            }
            case 'SetTriangles':return flags&1?setIndices(m,slice(a,b,c),d,0,e,f):setIndices(m,a||[],b,0,c,d);
            case 'SetIndices':return flags&1?setIndices(m,slice(a,b,c),e,d,f,g):setIndices(m,a||[],c,b,d,e);
            case 'RecalculateBounds':return measure(m);
            case 'RecalculateNormals':return normals(m);
            case 'RecalculateTangents':return tangents(m);
            case 'set_colors32':return write(m,'colors',a,true);
            case 'get_colors32':return m.colors.map(toBytes);
            case 'GetUVs':case 'SetUVs':{
                if(a<0||a>=8)bad('invalid UV channel');
                if(name==='SetUVs')return write(m,uv(a),flags&1?slice(b,c,d):b);
                return fill(b,m[uv(a)].map(p=>flags&8?q(p.x,p.y,p.z||0,p.w||0):flags&4?v(p.x,p.y,p.z||0):v2(p.x,p.y)));
            }
        }
        const prop=name.slice(4),k=caps[name.slice(3)];
        if(k){
            if(name.startsWith('Get'))return fill(a,m[k].map(byte?toBytes:copy));
            return write(m,k,flags&1?slice(a,b,c):a,byte);
        }
        if(channels.includes(prop)){
            if(name.startsWith('get_'))return m[prop].map(p=>prop.startsWith('uv')?v2(p.x,p.y):copy(p));
            return write(m,prop,a);
        }
        bad('unsupported Mesh.'+name);
    }
    function batch(m,part){
        const indices=triangles(part);
        if(!indices.length||indices.some(i=>i>=m.vertexCount))return [];
        if(m.vertexCount<=65535)return [{indices}];
        const out=[];
        let source=[],map=new Map(),local=[];
        for(let i=0;i<indices.length;i++){
            if(i%3===0&&source.length>65532){
                out.push({indices:local,source});source=[];local=[];map.clear();
            }
            const idx=indices[i];
            if(!map.has(idx)){map.set(idx,source.length);source.push(idx)}
            local.push(map.get(idx));
        }
        if(local.length)out.push({indices:local,source});
        return out;
    }
    function draws(n){
        const state=n.drawMesh;
        if(state.draws)return state.draws;
        const m=state.mesh,result=state.draws=[];
        if(!m||m.$dead||!m.vertexCount||!m.parts.length||n.kind!=='MeshRenderer'&&!n.terrain)return result;
        if(!m.batches)m.batches=m.parts.map(part=>batch(m,part));
        blank(n);
        const slots=n.slots||n.parts;
        const single=n.selectedSubmesh!==undefined;
        for(let i=0;i<(single?1:Math.max(slots.length,m.parts.length));i++){
            const surface=slots[Math.min(i,slots.length-1)];
            const parts=m.batches[single?n.selectedSubmesh:Math.min(i,m.parts.length-1)];
            if(surface)for(const data of parts)result.push({mesh:m,part:surface,data});
        }
        return result;
    }
    function interleaved(draw,tangent=false,extended=false){
        const {mesh:m,part,data}=draw,uv=part.uv||[1,1,0,0],tint=m.colors.length!==0;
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
            derived=polyTangents(raw,data.indices);
        }
        for(let j=0,k=0;j<count;j++){
            const i=data.source?data.source[j]:j;
            const p=m.vertices[i],a=m.normals[i],t=m.uv[i];
            out[k++]=p.x;out[k++]=p.y;out[k++]=-p.z;
            out[k++]=a?.x||0;out[k++]=a?.y||0;out[k++]=a?-a.z:1;
            out[k++]=(t?.x||0)*uv[0]+uv[2];out[k++]=(t?.y||0)*uv[1]+uv[3];
            if(tint){
                const c=m.colors[i];
                out[k++]=c.r;out[k++]=c.g;out[k++]=c.b;out[k++]=c.a;
            }
            if(extended){out[k++]=t?.z||0;out[k++]=t?.w||0}
            if(authored){
                const u=m.tangents[i];
                out[k++]=u.x;out[k++]=u.y;out[k++]=-u.z;out[k++]=-u.w;
            }else if(derived){
                for(let d=0;d<4;d++)out[k++]=derived[4*j+d];
            }
        }
        return out;
    }
    function collider(records,frame,args){
        const result=polyColliderMesh(M,records,frame,args);
        if(!result.indices.length)return null;
        const m=create('Collider Mesh');
        m.vertices=result.vertices;m.vertexCount=m.vertices.length;
        m.format=+(m.vertexCount>65535);
        setIndices(m,result.indices,0);return m;
    }
    function unload(m){
        const i=pool.indexOf(m);
        if(i<0)return;
        for(const n of Array.from(m.users))assign(n,null,false);
        pool[i]=null;
    }
    return {load,call,clone,pool,unload,getMesh,addComponent,attach,release,destroy,draws,interleaved,collider,create,assign,dirty,measure,triangles,bounds};
}
