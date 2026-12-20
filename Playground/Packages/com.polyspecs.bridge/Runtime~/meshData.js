// MeshData structs share an allocation. The lifetime belongs to the array,
// including when a borrowed NativeArray is copied into a scheduled job.
// No Unity object points at the writable data before the entire batch passes
// validation. Transfer the buffers once and invalidate all of their views.
function polyMeshData(M,S){
    const meshes=S.meshes,b=meshes.buffers,buf=S.buffers,storage=polyStorageViews(S);
    const {v,v2,q,color,copy,ar,clamp}=M;
    const dataType='Mesh+MeshData',arrayType='Mesh+MeshDataArray',lodType='MeshLodRange',curveType='Mesh+LodSelectionCurve';
    const fail=(msg,type='InvalidOperationException')=>{throw S.exception('Mesh data: '+msg,'System.'+type)};
    const arg=msg=>fail(msg,'ArgumentException');
    const within=(n,limit)=>Number.isInteger(n)&&n>=0&&n<limit;
    const channels=b.channels,tag=(type,fields)=>({$type:type,$struct:true,...fields});
    const level=(indexStart=0,indexCount=0)=>tag(lodType,{indexStart,indexCount});
    const curve=(lodSlope=0,lodBias=0)=>tag(curveType,{lodSlope,lodBias});
    const checked=(i,n)=>within(i,n)?i:fail('Index '+i+' outside '+n,'IndexOutOfRangeException');
    function descriptor(type,name,target,args){
        const x=S.get(target),[a,d]=args;
        if(name==='.ctor'){
            const value=type===lodType?level(a,d):curve(a,d);
            if(target?.$ref)S.write(target,value);
            else if(target)Object.assign(target,value);
            return value;
        }
        if(name==='ToString')return 'MeshLodRange start:'+x.indexStart+' count:'+x.indexCount+')';
        if(name==='IsValid')return +(x.lodSlope>0);
        const k=name.slice(4);
        if(name.startsWith('get_'))return x?.[k]??0;
        const value=x||(type===lodType?level():curve());
        value[k]=a;
        if(target?.$ref)S.write(target,value);
    }
    function checkMesh(m){
        if(!m)fail('Null mesh','ArgumentNullException');
        if(m.$type!=='Mesh'||!m.users||m.$dead)arg('Expected a live mesh asset');
        if(!m.readable)fail('A readable mesh is required');
    }
    const list=a=>Array.isArray(a)?a:[a];
    function allocate(a,readOnly){
        const count=typeof a==='number';
        if(count&&(readOnly||!within(a,4097)))arg('Use 0 to 4096 writable meshes');
        const input=count?null:list(a),length=count?a:input.length;
        if(input){
            if(length>4096)arg('At most 4096 meshes per snapshot');
            for(const m of input)checkMesh(m);
        }
        // Owner is a reference; copies of the array and element structs must
        // never deep-copy it or its view cache.
        const owner={live:true,readOnly,items:[],bytes:0};
        for(let i=0;i<length;i++){
            const m=input?meshes.clone(input[i],''):meshes.create();
            if(!input)m.parts=[];
            owner.items.push({m,slots:new Map(),owner});
        }
        return tag(arrayType,{owner,length});
    }
    function used(holder){
        const owner=holder?.owner;
        if(!owner?.live)fail('MeshDataArray has been disposed','ObjectDisposedException');
        return owner;
    }
    function mutable(owner){
        if(owner.readOnly)fail('AcquireReadOnlyMeshData returns a snapshot');
    }
    function at(array,index){
        const owner=used(array);
        return tag(dataType,{owner,index:checked(index,owner.items.length)});
    }
    function remove(item,key){
        const slot=item.slots.get(key);
        if(slot){
            storage.release(slot);item.owner.bytes-=slot.data.length;
            slot.view=slot.data=null;item.slots.delete(key);
        }
    }
    function dispose(array){
        if(!array?.owner)return;
        const owner=used(array);
        owner.live=false;
        for(const item of owner.items){
            for(const i of item.slots.keys())remove(item,i);
            item.m=null;
        }
        owner.items.length=0;
        array.length=0;
    }
    function view(item,i,layout){
        const m=item.m;
        if(i!==-1)checked(i,b.call(m,'get_vertexBufferCount',[]));
        const buffer=i===-1?b.indexData(m):b.vertexData(m,i);
        const size=storage.codec(layout).size;
        if(!(size>0)||buffer.length%size)arg('Buffer length must be a multiple of the element size');
        let slot=item.slots.get(i);
        if(!slot){
            if(item.owner.bytes+buffer.length>67108864)fail('MeshData view budget exceeds 64 MiB');
            slot={data:buffer,view:new DataView(buffer.buffer,buffer.byteOffset,buffer.length)};
            item.slots.set(i,slot);item.owner.bytes+=buffer.length;
        }
        const out=storage.borrow(slot,{offset:0,length:buffer.length},layout);
        if(item.owner.readOnly)out.readOnly=true;
        return out;
    }
    function refresh(item,indices=true){
        if(item.owner.readOnly)return;
        const m=item.m;
        for(const [i,slot] of item.slots){
            if(i<0){
                if(!indices)continue;
                for(let p=0;p<m.parts.length;p++){
                    const part=m.parts[p];
                    part.indices=b.unpack(m,b.indexStart(m,p),part.indices.length,false);
                }
            }else b.decode(m,i,slot.data,0,slot.data.length);
        }
    }
    function apply(source,destination,flags=0){
        const owner=used(source);mutable(owner);
        const output=list(destination);
        if(output.length!==owner.items.length)arg('Destination mesh count must equal MeshDataArray length');
        for(const m of output)checkMesh(m);
        for(const item of owner.items){
            refresh(item);
            const m=item.m;
            if(!(flags&1))for(const p of m.parts)
                for(const i of p.indices)if(!within(i+p.base,m.vertexCount))arg('Index outside vertex data');
        }
        for(const [i,item] of owner.items.entries()){
            const out=output[i],m=item.m;
            // Apply replaces the streams, not the name, object identity,
            // renderer references, user-specified bounds or buffer targets.
            for(const k of [...channels,'parts','extraChannels','layout','vertexCount','vertexBytes',
                'indexBytes','format','lodCount','lodCurve','deformation','names','frames'])out[k]=m[k];
            meshes.dirty(out,true);
        }
        dispose(source);
    }
    function fill(dst,count,get){
        buf.check(dst,true);
        if(buf.count(dst)<count)arg('NativeArray destination is too small');
        for(let i=0;i<count;i++)buf.put(dst,i,get(i));
    }
    function attribute(m,name,dst,channel,flags){
        const id=name==='GetUVs'?4+checked(channel,8):['GetVertices','GetNormals','GetTangents','GetColors'].indexOf(name);
        const source=m[channels[id]];
        if(!b.layout(m).some(r=>r[0]===id))fail('Mesh has no '+channels[id]+' component');
        fill(dst,m.vertexCount,i=>{
            const p=source[i];
            if(id===3&&(flags&2))return color(...ar(p).map(x=>Math.round(clamp(x)*255)));
            if(id<4)return copy(p);
            return flags&8?q(p.x,p.y,p.z??0,p.w??0):flags&4?v(p.x,p.y,p.z??0):v2(p.x,p.y);
        });
    }
    function lodRange(m,i,l=0){
        const p=m.parts[checked(i,m.parts.length)];
        checked(l,m.lodCount||1);
        return p.lods?.[l]?copy(p.lods[l]):level(0,p.indices.length);
    }
    function lodList(m,i){
        return Array.from({length:m.lodCount||1},(_,l)=>lodRange(m,i,l));
    }
    function validate(m,i,x){
        const p=m.parts[checked(i,m.parts.length)];
        if(!within(x.indexStart,p.indices.length+1)||!within(x.indexCount,p.indices.length-x.indexStart+1))
            arg('LOD range outside submesh');
        if(x.indexCount%(p.mode===0?3:p.mode===2?4:p.mode===3?2:1))arg('Incomplete primitives');
        return level(x.indexStart,x.indexCount);
    }
    function selected(p,l=0){
        const r=p.lods?.[l];
        return r?{...p,lods:null,indices:p.indices.slice(r.indexStart,r.indexStart+r.indexCount)}:p;
    }
    function lod(m,name,args,flags){
        const [a,c,d,e]=args;
        switch(name){
            case 'get_lodCount':return m.lodCount||1;
            case 'get_lodSelectionCurve':return copy(m.lodCurve||curve());
            case 'set_lodSelectionCurve':m.lodCurve=copy(a);break;
            case 'set_lodCount':
                if(!within(a-1,32))arg('Expected 1 to 32 mesh LODs');
                for(let i=0;i<m.parts.length;i++){
                    const p=m.parts[i],list=lodList(m,i).slice(0,a);
                    while(list.length<a)list.push(copy(list[list.length-1]));
                    p.lods=list;
                }
                m.lodCount=a;break;
            case 'GetLod':return lodRange(m,a,c);
            case 'GetLods':
                if(args.length===1)return lodList(m,a);
                b.fill(a,lodList(m,c));return;
            case 'SetLod':{
                const list=lodList(m,a);
                list[checked(c,list.length)]=validate(m,a,d);
                m.parts[a].lods=list;break;
            }
            case 'SetLods':{
                const group=flags&1?e:c,first=flags&1?c:0,n=flags&1?d:a.length;
                if(!within(first,a.length+1)||!within(n,a.length-first+1)||n!==(m.lodCount||1))arg('Expected one range per LOD');
                const list=[];
                for(let i=0;i<n;i++)list.push(validate(m,group,a[first+i]));
                m.parts[group].lods=list;break;
            }
            default:fail('Unknown mesh level property '+name);
        }
        meshes.dirty(m,true);
    }
    function setLevel(m,data,slot,mode,calculate,base,l){
        checked(l,m.lodCount||1);
        const p=m.parts[checked(slot,m.parts.length)],levels=lodList(m,slot),indices=[];
        if(data.length>1572864)arg('Invalid index count');
        for(let i=0;i<levels.length;i++){
            const range=levels[i],start=indices.length;
            const src=i===l?data:p.indices.slice(range.indexStart,range.indexStart+range.indexCount);
            if(src.length+start>1572864)arg('Combined mesh LOD buffer is too large');
            for(const x of src)indices.push(x);
            levels[i]=level(start,src.length);
        }
        meshes.setIndices(m,indices,slot,mode,calculate,base);
        m.parts[slot].lods=levels;
    }
    function call(type,name,x,args,flags=0){
        const [a,c,d,e]=args;
        if(type==='Mesh'){
            if(name==='AcquireReadOnlyMeshData'||name==='AllocateWritableMeshData')return allocate(a,name==='AcquireReadOnlyMeshData');
            if(name==='ApplyAndDisposeWritableMeshData')return apply(a,c,d);
            return lod(x,name,args,flags);
        }
        if(type===arrayType){
            if(name==='get_Length')return x?.length??0;
            if(name==='get_Item')return at(x,a);
            if(name==='Dispose')return dispose(x);
        }
        const owner=used(x),item=owner.items[x.index],m=item.m;
        if(name.startsWith('Set')||name.startsWith('set_'))mutable(owner);
        switch(name){
            case 'get_vertexCount':return m.vertexCount;
            case 'GetVertexData':return view(item,checked(a??0,4),flags);
            case 'GetIndexData':return view(item,-1,flags);
            case 'SetVertexBufferParams':
                b.call(m,name,args);
                for(const k of item.slots.keys())if(k>=0)remove(item,k);
                return;
            case 'SetIndexBufferParams':
                b.call(m,name,args);remove(item,-1);return;
            case 'GetVertices':case 'GetNormals':case 'GetTangents':case 'GetColors':case 'GetUVs':
                refresh(item,false);
                return attribute(m,name,name==='GetUVs'?c:a,a,flags);
            case 'GetIndices':{
                refresh(item);
                const indices=meshes.call('Mesh',name,m,args.slice(1),flags);
                return fill(a,indices.length,i=>flags&64?indices[i]&65535:indices[i]);
            }
            case 'SetSubMesh':refresh(item,false);break;
        }
        return meshes.call('Mesh',name,m,args,flags);
    }
    return {call,descriptor,dispose,selected,lod,lodRange,setLevel};
}
