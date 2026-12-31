// Mesh.CombineMeshes, vertex remapping and CPU index optimization operate
// on Unity's source channels, before any Lens index splitting or winding.
function polyMeshAssembly(M,S,api){
    const {bad,channels,create,measure,dirty,buffers,skins}=api;
    const {v,v2,q,color,add,scale,dot,cross,sub,vec,ar,copy}=M;
    const f=Math.fround;
    const operations=new Set(['CombineMeshes','Optimize','OptimizeIndexBuffers','OptimizeReorderVertexBuffer',
        'GetUVDistributionMetric','RecalculateUVDistributionMetric','RecalculateUVDistributionMetrics']);
    function instance(name,target,args){
        const x=S.get(target)||{$type:'CombineInstance',$struct:true},key=name.slice(4);
        if(name.startsWith('set_')){
            x[key]=copy(args[0]);
            if(target?.$ref)S.write(target,x);
            return;
        }
        if(key==='mesh')return x.mesh?.$dead?null:x.mesh||null;
        if(key==='subMeshIndex')return x.subMeshIndex||0;
        return copy(x[key]||(key==='transform'?S.values.zero('Matrix4x4'):q(0,0,0,0)));
    }
    function unit(p){
        const d=Math.hypot(p.x,p.y,p.z);
        return d?v(f(p.x/d),f(p.y/d),f(p.z/d)):v();
    }
    function matrix(t){
        const col=i=>v(t['m0'+i],t['m1'+i],t['m2'+i]);
        const a=col(0),b=col(1),c=col(2),d=col(3);
        const x=cross(b,c),y=cross(c,a),z=cross(a,b),det=dot(a,x);
        const sign=det<0?-1:1;
        if(!Number.isFinite(det)||!ar(d).every(Number.isFinite))bad('invalid combination matrix');
        const product=(u,v,w,p)=>add(add(scale(u,p.x),scale(v,p.y)),scale(w,p.z));
        return {
            sign,
            position(p){
                const r=add(d,product(a,b,c,p));
                return v(f(r.x),f(r.y),f(r.z));
            },
            normal:p=>det?unit(scale(product(x,y,z,p),sign)):v(),
            tangent(p){
                const r=unit(product(a,b,c,p));
                return q(r.x,r.y,r.z,f(p.w*sign));
            }
        };
    }
    // Copy only the continuous vertex range of each selected submesh.
    // Resolve baseVertex before cropping, including meshes built with
    // SetIndices where the descriptor may use a relative firstVertex.
    function plan(entries,useMatrices){
        if(!Array.isArray(entries))bad('CombineMeshes requires an array');
        const list=[],layout=[],declared=new Map();
        let count=0,total=0;
        for(const item of entries){
            const m=item?.mesh;
            if(!m||m.$dead)continue;
            if(!m.readable)bad('CombineMeshes source needs Read/Write enabled');
            const part=m.parts?.[item.subMeshIndex||0];
            if(!part)continue;
            const tx=matrix(item.transform||S.values.zero('Matrix4x4'));
            let lo=Infinity,hi=-1;
            const p=part.lods?S.meshData.selected(part,0):part;
            for(const index of p.indices){
                const i=index+p.base;
                if(i<0||i>=m.vertexCount||!Number.isInteger(i))bad('source index outside vertex buffer');
                if(i<lo)lo=i;
                if(i>hi)hi=i;
            }
            if(hi<0)lo=0;
            const meta=part.meta;
            if(meta?.vertexCount>0&&meta.firstVertex>=0&&meta.firstVertex<=lo&&
                meta.firstVertex+meta.vertexCount>hi&&meta.firstVertex+meta.vertexCount<=m.vertexCount){
                lo=meta.firstVertex;hi=lo+meta.vertexCount-1;
            }
            for(const [idx,fmt,width] of buffers.layout(m)){
                if(idx>=channels.length)continue;
                const row=declared.get(idx);
                if(!row){
                    const desc=[idx,fmt,width,0];
                    layout.push(desc);declared.set(idx,desc);
                }else{
                    if(fmt!==row[1])row[1]=0;
                    if(width>row[2])row[2]=width;
                }
            }
            if(!m.vertices.length&&hi>=0)bad('source has no positions');
            list.push({item,m,p,lo,hi,offset:count-lo,tx:useMatrices?tx:null,reverse:tx.sign<0});
            count+=hi-lo+1;
            total+=p.mode===0?p.indices.length:p.mode===2?p.indices.length/4*6:0;
            if(count>262144||total>1572864||!Number.isInteger(total))bad('combined data exceeds the mesh budget');
        }
        layout.sort((a,b)=>a[0]-b[0]);
        return {list,layout,count};
    }
    function lane(src,width){
        if(!src)return vec(new Array(width).fill(0));
        const c=ar(src);
        while(c.length<width)c.push(0);
        return vec(c);
    }
    function assemble(dest,items,merge=1,matrices=1,lightmaps=0){
        const {list,layout,count}=plan(items,matrices);
        if(count>65535&&!dest.format)bad('set Mesh.indexFormat to UInt32 before combining more than 65,535 vertices');
        if(!merge&&list.length>1024)bad('too many submeshes');
        const next=create();
        next.parts=merge?[{mode:0,indices:[],base:0}]:[];
        for(const {item,m,p,lo,hi,offset,tx,reverse} of list){
            const out=merge?next.parts[0]:{mode:0,indices:[],base:0};
            if(!merge)next.parts.push(out);
            const shift=offset+p.base;
            const emit=(i,j,k)=>{
                const a=i+shift,b=j+shift,c=k+shift;
                if(reverse)out.indices.push(c,b,a);else out.indices.push(a,b,c);
            };
            // Unity flattens each source into its triangle view. A negative
            // determinant reverses the whole range, including face order.
            // Point and line inputs keep vertices but contribute no faces.
            const raw=p.indices,width=p.mode===0?3:p.mode===2?4:0;
            if(width)for(let j=0;j<raw.length;j+=width){
                const i=reverse?raw.length-width-j:j;
                if(width===4&&reverse)emit(raw[i],raw[i+2],raw[i+3]);
                emit(raw[i],raw[i+1],raw[i+2]);
                if(width===4&&!reverse)emit(raw[i],raw[i+2],raw[i+3]);
            }
            for(const [id,,width] of layout){
                const key=channels[id],source=m[key],dst=next[key];
                const remap=lightmaps&&(id===5||id===6)?
                    (item[id===5?'lightmapScaleOffset':'realtimeLightmapScaleOffset']||q(0,0,0,0)):null;
                for(let i=lo;i<=hi;i++){
                    const t=source[i];
                    let value;
                    if(id===0)value=tx?tx.position(t):copy(t);
                    else if(id===1)value=t?(tx?tx.normal(t):copy(t)):v(0,1,0);
                    else if(id===2)value=t?(tx?tx.tangent(t):copy(t)):q(1,0,0,1);
                    else if(id===3)value=t?copy(t):color();
                    else{
                        value=lane(t,width);
                        if(remap){
                            value.x=f(value.x*remap.x+remap.z);
                            value.y=f(value.y*remap.y+remap.w);
                        }
                    }
                    dst.push(value);
                }
            }
        }
        // All sources have now been read. One publication keeps live
        // renderers coherent even when the destination is also a source.
        for(const key of channels)dest[key]=next[key];
        dest.vertexCount=count;dest.layout=layout;dest.parts=next.parts;
        dest.indexBytes=dest.vertexBytes=null;dest.extraChannels=[];
        dest.deformation=null;dest.frames=[];dest.names=[];dest.lodCount=1;dest.lodCurve=null;
        measure(dest);dirty(dest,true);
    }
    // Greedy adjacency walk. Restricted to complete triangle runs within
    // one submesh and LOD. Stop using the candidate if its cache misses
    // exceed the original, preserving author order for equivalent runs.
    function improve(raw,first,count){
        if(count<6||count%3)return;
        const adjacency=new Map(),active=new Uint8Array(count/3);
        const cache=[],out=[];
        for(let j=0;j<count;j++){
            const id=raw[j+first];
            let bin=adjacency.get(id);
            if(!bin)adjacency.set(id,bin={items:[],at:0});
            bin.items.push(Math.floor(j/3));
        }
        function touch(id){
            const i=cache.indexOf(id);
            if(i>=0)cache.splice(i,1);
            cache.unshift(id);
            if(cache.length>16)cache.pop();
            return +(i<0);
        }
        let before=0,after=0,t=0;
        for(let i=first;i<first+count;i++)before+=touch(raw[i]);
        cache.length=0;
        for(let i=0;i<active.length;i++){
            let best=-1,score=-1;
            for(const id of cache){
                const entry=adjacency.get(id),items=entry.items;
                while(entry.at<items.length&&active[items[entry.at]])entry.at++;
                if(entry.at===items.length)continue;
                const candidate=items[entry.at];
                const begin=first+candidate*3;
                let hits=1/(items.length-entry.at+1);
                for(let k=0;k<3;k++)if(cache.includes(raw[begin+k]))hits++;
                if(hits>score){best=candidate;score=hits}
            }
            if(best<0){
                while(active[t])t++;
                best=t;
            }
            active[best]=1;
            for(let j=0;j<3;j++){
                const id=raw[first+3*best+j];
                after+=touch(id);out.push(id);
            }
        }
        if(after<before)for(let i=0;i<out.length;i++)raw[first+i]=out[i];
    }
    function indexOrder(parts){
        for(const p of parts){
            if(p.mode!==0)continue;
            if(!p.lods){improve(p.indices,0,p.indices.length);continue}
            // With shared ranges a per-level reorder could silently move
            // an index across the boundary of another level.
            const ranges=p.lods.filter(x=>x.indexCount>0).sort((u,w)=>u.indexStart-w.indexStart);
            if(ranges.some((r,i)=>i&&r.indexStart<ranges[i-1].indexStart+ranges[i-1].indexCount))continue;
            for(const r of ranges)improve(p.indices,r.indexStart,r.indexCount);
        }
    }
    function optimize(m,name){
        const parts=m.parts.map(p=>({...p,indices:p.indices.slice()}));
        if(name!=='OptimizeReorderVertexBuffer')indexOrder(parts);
        if(name!=='OptimizeIndexBuffers'){
            const used=[],ids=new Int32Array(m.vertexCount).fill(-1);
            for(const p of parts){
                let min=Infinity,max=-1;
                for(let j=0;j<p.indices.length;j++){
                    const i=p.indices[j]+p.base;
                    if(i<0||i>=ids.length||!Number.isInteger(i))bad('cannot optimize invalid indices');
                    if(ids[i]===-1){ids[i]=used.length;used.push(i)}
                    const n=ids[i];p.indices[j]=n;
                    if(n<min)min=n;
                    if(n>max)max=n;
                }
                // Keep all addressable when a 16-bit part starts late.
                // Broaden the format if a shared range no longer fits.
                p.base=!m.format&&max>65535&&max-min<65536?min:0;
                if(p.base)p.indices=p.indices.map(i=>i-min);
                // The player calculates descriptor bounds as the remapped
                // indices are uploaded, before moving vertex channels.
                // Keep the author-specified mesh bounds independent.
                p.meta=buffers.summary(m,p);
            }
            const take=src=>src?.length?used.map(i=>src[i]):[];
            const lanes=channels.map(k=>take(m[k]));
            const extra=m.extraChannels?.map(take);
            const bytes=m.vertexBytes?.map(data=>{
                if(!data||!ids.length)return data;
                const size=data.byteLength/ids.length;
                if(!Number.isInteger(size))bad('partial vertex buffer');
                const dst=new Uint8Array(size*used.length);
                for(let i=0;i<used.length;i++)dst.set(data.subarray(used[i]*size,(used[i]+1)*size),i*size);
                return dst;
            });
            if(m.deformation)skins.remap(m,used,ids);
            for(let i=0;i<lanes.length;i++)m[channels[i]]=lanes[i];
            m.extraChannels=extra;m.vertexBytes=bytes;m.vertexCount=used.length;
            if(!m.format&&parts.some(p=>p.indices.some(i=>i>65535)))m.format=1;
        }
        for(const p of parts)p.start=null;
        m.parts=parts;m.indexBytes=null;
        dirty(m,true);
    }
    // Distribution is cached explicitly. Unity only updates the first
    // two UV sets. Measure in mesh space, with planar xy texture area.
    function distribution(m,index,threshold=1e-9){
        if(index!==0&&index!==1)return;
        const coords=m[channels[index+4]];
        if(!m.distribution)m.distribution=[1,1];
        m.distribution[index]=1;
        if(!coords.length||!m.vertices.length)return;
        const areas=[],ratios=[];
        let areaSum=0;
        const minimum=Math.max(0,threshold*2),sin2=Math.sin(Math.PI/36)**2;
        function face(i,j,k){
            const x=coords[i],y=coords[j],z=coords[k];
            if(!x||!y||!z)bad('texture coordinates outside the vertex buffer');
            const uv=Math.abs((y.x-x.x)*(z.y-x.y)-(y.y-x.y)*(z.x-x.x));
            if(uv<minimum||uv===0)return;
            const ab=sub(m.vertices[j],m.vertices[i]),ac=sub(m.vertices[k],m.vertices[i]),bc=sub(m.vertices[k],m.vertices[j]);
            const n=cross(ab,ac),area2=dot(n,n),a=dot(ab,ab),b=dot(ac,ac),c=dot(bc,bc);
            // A very thin triangle is a poor estimate of texel density.
            if(area2<=0||area2<sin2*Math.max(a*b,a*c,b*c))return;
            const area=Math.sqrt(area2);
            const ratio=area/uv;
            if(!Number.isFinite(ratio)||ratio<.001)return;
            areas.push(area);ratios.push(ratio);areaSum+=area;
        }
        for(const part of m.parts){
            const raw=part.lods?S.meshData.selected(part,0).indices:part.indices;
            const step=part.mode===0?3:part.mode===2?4:0;
            if(!step)continue;
            for(let j=0;j+step<=raw.length;j+=step){
                const a=raw[j]+part.base,b=raw[j+1]+part.base,c=raw[j+2]+part.base;
                face(a,b,c);
                if(step===4)face(a,c,raw[j+3]+part.base);
            }
        }
        if(!areas.length)return;
        // Estimate the lower size cutoff and use the upper deviation of
        // the surviving ratios. Irregular areas close to the cutoff can
        // give a different mip estimate than the player.
        const avg=areaSum/areas.length;
        let lower=0,n=0;
        for(const a of areas)if(a<avg){lower+=(a-avg)*(a-avg);n++}
        const limit=f(avg-Math.sqrt(lower/(n||1)));
        let total=0,count=0;
        for(let i=0;i<areas.length;i++)if(f(areas[i])>=limit){total+=ratios[i];count++}
        if(!count)return;
        const mean=f(total/count);
        let high=0,above=0;
        for(let i=0;i<areas.length;i++)if(f(areas[i])>=limit&&f(ratios[i])>mean){
            high+=(ratios[i]-mean)**2;above++;
        }
        m.distribution[index]=f(mean+Math.sqrt(high/(above||1)));
    }
    function call(m,name,args){
        if(name==='GetUVDistributionMetric')return m.distribution?.[args[0]]??1;
        if(!m.readable)bad('UploadMeshData released the readable copy');
        if(name==='CombineMeshes')return assemble(m,...args);
        if(name==='RecalculateUVDistributionMetric')return distribution(m,...args);
        if(name==='RecalculateUVDistributionMetrics'){
            distribution(m,0,args[0]);distribution(m,1,args[0]);return;
        }
        return optimize(m,name);
    }
    return {operations,instance,call};
}
