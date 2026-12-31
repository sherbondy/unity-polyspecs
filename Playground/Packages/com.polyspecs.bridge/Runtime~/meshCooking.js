// Rebuild collision data only for a MeshCollider assignment or terrain
// change. The immutable export format and the live BVH share all queries.
function polyMeshCooking(M,S){
    const {v,add,sub,cross,dot,unit,len,scale}=M;
    const axes=['x','y','z'];
    const fail=text=>{throw S.exception('Collision mesh: '+text)};
    const squared=p=>dot(p,p);
    let serial=0;
    function face(p,a,b,c,id){
        const u=p[a],w=p[b],z=p[c],normal=cross(sub(w,u),sub(z,u)),d=len(normal);
        if(d<1e-13)return null;
        return {a,b,c,id,n:scale(normal,1/d),mid:scale(add(add(u,w),z),1/3),mask:7};
    }
    function hull(p,low,high){
        if(p.length<4||p.length>4096)fail('use 4 to 4096 points for a convex proxy');
        function best(score){
            let top=-Infinity,index=0;
            for(let i=0;i<p.length;i++){const scoreAt=score(p[i]);if(scoreAt>top){top=scoreAt;index=i}}
            return index;
        }
        const eps=Math.max(1e-8,len(sub(high,low))*2e-6),center=scale(add(low,high),.5);
        const a=best(x=>squared(sub(x,center))),b=best(x=>squared(sub(x,p[a])));
        const axis=unit(sub(p[b],p[a]));
        const c=best(x=>squared(cross(axis,sub(x,p[a]))));
        const distance=(f,i)=>dot(f.n,sub(p[i],p[f.a]));
        const seed=face(p,a,b,c,0);
        if(!seed)fail('no convex volume');
        const d=best(x=>Math.abs(dot(seed.n,sub(x,p[a]))));
        if(Math.abs(distance(seed,d))<=eps)fail('convex data are coplanar');
        const interior=scale(add(add(p[a],p[b]),add(p[c],p[d])),.25);
        let faces=[],id=0;
        function emit(i,j,k){
            let f=face(p,i,j,k,id++);
            if(!f)fail('degenerate convex face');
            if(dot(f.n,sub(interior,p[i]))>0)f=face(p,i,k,j,f.id);
            f.out=[];
            faces.push(f);
        }
        function bucket(i,first){
            let value=eps,index=-1;
            for(let j=first;j<faces.length;j++){
                const distanceTo=distance(faces[j],i);
                if(distanceTo>value){value=distanceTo;index=j}
            }
            if(index!==-1)faces[index].out.push(i);
        }
        emit(a,b,c);emit(a,b,d);emit(b,c,d);emit(c,a,d);
        for(let i=0;i<p.length;i++)bucket(i,0);
        for(let iteration=0;;iteration++){
            const f=faces.find(x=>x.out.length);
            if(!f)return faces;
            if(iteration>=251)fail('convex hull exceeds 255 points');
            let tip=f.out[0];
            for(const i of f.out)if(distance(f,i)>distance(f,tip))tip=i;
            const edges=new Map(),outside=[];
            function edge(a,b){
                const id=Math.min(a,b)*4096+Math.max(a,b);
                if(!edges.delete(id))edges.set(id,[a,b]);
            }
            faces=faces.filter(f=>{
                if(distance(f,tip)<=eps)return true;
                edge(f.a,f.b);edge(f.b,f.c);edge(f.c,f.a);
                outside.push(...f.out);
                return false;
            });
            const start=faces.length;
            if(edges.size<3)fail('inconsistent convex topology');
            for(const [i,j] of edges.values())emit(i,j,tip);
            for(const i of outside)if(i!==tip)bucket(i,start);
        }
    }
    function adjacency(p,faces,weld){
        const pairs=new Map();
        const ids=new Map();
        const shared=weld?p.map(({x,y,z},i)=>{
            const key=x+','+y+','+z;
            if(!ids.has(key))ids.set(key,i);
            return ids.get(key);
        }):null;
        function edge(f,k,a,b,c){
            if(shared){a=shared[a];b=shared[b]}
            const id=Math.min(a,b)*131072+Math.max(a,b);
            const last=pairs.get(id);
            if(!last){pairs.set(id,[f,k]);return}
            const [first,index]=last;
            const e=sub(p[c],p[first.a]),d=dot(first.n,f.n);
            if(d<-.999||(d<.995004165&&dot(first.n,e)<-1e-6*len(e)))return;
            f.mask&=~(1<<k);first.mask&=~(1<<index);
        }
        for(const f of faces){
            edge(f,0,f.a,f.b,f.c);edge(f,1,f.b,f.c,f.a);edge(f,2,f.c,f.a,f.b);
        }
    }
    function finish(model){
        model.runtime=true;model.key=-(++serial);model.users=new Set();return model;
    }
    function build(m,convex=false,cookingOptions=30){
        if(!m||m.$dead||!m.vertexCount)return null;
        if(!m.readable)fail('a CPU-readable mesh is required');
        const points=m.vertices.map(({x,y,z})=>v(x,y,z));
        if(points.length>131072)fail('vertex limit exceeded');
        const low=v(Infinity,Infinity,Infinity),high=v(-Infinity,-Infinity,-Infinity);
        for(const p of points)for(const k of axes){
            if(!(Math.abs(p[k])<1e8))fail('invalid position');
            low[k]=Math.min(low[k],p[k]);high[k]=Math.max(high[k],p[k]);
        }
        let faces=[];
        if(convex)faces=hull(points,low,high);
        else{
            let total=0;
            for(const part of m.parts){
                const index=S.meshes.triangles(part);
                if(index.length%3||total+index.length/3>131072)fail('triangle limit exceeded');
                for(let i=0;i<index.length;i+=3){
                    const a=index[i],b=index[i+1],c=index[i+2];
                    if(!points[a]||!points[b]||!points[c])fail('index outside vertices');
                    const f=face(points,a,b,c,total++);
                    if(f)faces.push(f);
                }
            }
            if(!faces.length)return null;
            adjacency(points,faces,cookingOptions&8);
        }
        const cells=[],indices=new Uint32Array(4*faces.length),active=new Uint8Array(faces.length);
        function partition(start,end){
            const lo=v(Infinity,Infinity,Infinity),hi=v(-Infinity,-Infinity,-Infinity);
            const node={lo,hi,start,n:end-start};
            cells.push(node);
            for(let i=start;i<end;i++){
                const f=faces[i];
                for(const idx of [f.a,f.b,f.c]){
                    const p=points[idx];
                    for(const k of axes){
                        lo[k]=Math.min(lo[k],p[k]);hi[k]=Math.max(hi[k],p[k]);
                    }
                }
            }
            if(end-start<=8)return;
            const s=sub(hi,lo),axis=s.x>=s.y&&s.x>=s.z?'x':s.y>=s.z?'y':'z';
            const section=faces.slice(start,end).sort((a,b)=>a.mid[axis]-b.mid[axis]||a.id-b.id);
            for(let i=0;i<section.length;i++)faces[start+i]=section[i];
            node.n=0;
            const mid=(start+end)>>1;
            partition(start,mid);node.start=cells.length;partition(mid,end);
        }
        partition(0,faces.length);
        faces.forEach((f,i)=>{
            indices.set([f.a,f.b,f.c,f.id],4*i);active[i]=f.mask;
        });
        function uv(data){
            if(convex||data.length!==points.length)return null;
            const result=new Float32Array(points.length*2);
            for(let j=0;j<data.length;j++){result[j*2]=data[j].x;result[j*2+1]=data[j].y}
            return result;
        }
        let interior=v();
        if(convex)for(const p of points)interior=add(interior,scale(p,1/points.length));
        return finish({points,indices,cells,active,convex,cookingOptions,sourceMesh:m,uv:uv(m.uv),uv2:uv(m.uv2),interior});
    }
    function release(shape){
        const model=shape.cooked;
        if(!model)return;
        model.users.delete(shape);
        if(!model.users.size&&!model.prepared)S.physics.retire(model);
        delete shape.cooked;delete shape.surface;
    }
    function use(shape,model){
        if(shape.cooked&&shape.cooked!==model)release(shape);
        shape.empty=!model;
        if(model){
            model.users.add(shape);shape.surface=model.key;shape.cooked=model;
            const {lo,hi}=model.cells[0];
            shape.center=scale(add(lo,hi),.5);shape.size=sub(hi,lo);
        }else{
            delete shape.surface;shape.center=v();shape.size=v();
        }
    }
    function get(shape){
        if(shape.editable!=null&&shape.mesh===undefined)shape.mesh=S.meshes.load(shape.editable);
        return shape.mesh||null;
    }
    // BakeMesh accepts EntityId and legacy instance IDs. Retain the cooked
    // geometry for matching assignments even after UploadMeshData(true).
    // A vertex or topology edit invalidates all variants. Existing colliders
    // keep their previous snapshot until a mesh is assigned again.
    const options=value=>value===undefined?30:(value|0)&30;
    const variant=(convex,flags)=>options(flags)|+!!convex;
    const prepared=new WeakMap();
    function forget(mesh){
        const variants=prepared.get(mesh);
        if(!variants)return;
        for(const model of variants.values()){
            model.prepared=false;
            if(!model.users.size)S.physics.retire(model);
        }
        prepared.delete(mesh);
    }
    function bake(id,convex,flags){
        const mesh=S.resources.call('EntityIdToObject',id);
        if(!mesh||mesh.$type!=='Mesh'||mesh.$dead)return;
        const key=variant(convex,flags);
        let variants=prepared.get(mesh);
        if(variants?.has(key))return;
        const model=build(mesh,!!convex,options(flags));
        if(!model)return;
        if(!variants){variants=new Map();prepared.set(mesh,variants)}
        try{
            S.physics.world3D?.mesh({source:{surface:model.key,cookingOptions:model.cookingOptions},
                surface:{model,w:{s:v(1,1,1)}}});
            model.prepared=true;
            variants.set(key,model);
        }catch(e){S.physics.retire(model);throw e}
    }
    function set(shape,m,convex,flags=options(shape.cookingOptions)){
        const key=variant(convex,flags);
        const model=m&&prepared.get(m)?.get(key)||build(m,convex,flags);
        use(shape,model);shape.mesh=m;
        shape.convex=convex;
        shape.cookingOptions=flags;
    }
    function call(shape,name,value){
        switch(name){
            case 'set_cookingOptions':{
                const flags=options(value);
                if(flags!==options(shape.cookingOptions))set(shape,get(shape),!!shape.convex,flags);
                return;
            }
            case 'get_sharedMesh':return get(shape);
            case 'set_sharedMesh':return set(shape,value,!!shape.convex);
            case 'set_convex':if(!!value!==!!shape.convex)set(shape,get(shape),!!value);return;
        }
    }
    function replace(shape,data,destination){
        const flags=options(shape.cookingOptions);
        const model=build(data,!!shape.convex,flags);
        if(model)model.sourceMesh=destination;
        use(shape,model);
        shape.mesh=destination;shape.cookingOptions=flags;
    }
    return {build,use,release,call,finish,bake,forget,replace};
}
