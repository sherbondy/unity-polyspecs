// One decoded mesh per source, one native vertex stream per texture,
// source index and 16-bit page. Retain Unity units through the rotation
// and scale, then reflect the finished vertex into Lens space once.
function polyParticleModels(M,S){
    const {v,q,inv,unit,len,add,sub,scale,div,mul,rotate,product,look,euler,cross,deg}=M;
    const cache=new Map();
    const forward=v(0,0,1),up=v(0,1),right=v(1);
    // Runtime sources keep the original Mesh identity. A revision invalidates
    // positions and colors even when neither the list nor topology changed.
    const dynamic=new WeakMap();
    function current(model){
        const m=model.source;
        if(!m)return null;
        if(m.$dead||!m.vertices?.length||!m.parts?.length)return null;
        const prior=dynamic.get(m);
        let data=prior;
        if(!prior||prior.revision!==m.revision){
            const indices=S.meshes.triangles(m.parts[0]);
            if(!indices.length)return null;
            if(m.vertexCount>65535||indices.length>393216||m.parts.length!==1||
               m.parts[0].mode!==0||indices.some(i=>!Number.isInteger(i)||i<0||i>=m.vertexCount)){
                dynamic.set(m,{revision:m.revision,skipped:true});
                S.adapter.log?.('PS142 Particle mesh requires one triangle submesh with at most 65,535 vertices and 131,072 triangles');
                return null;
            }
            const n=m.vertexCount,vertices=new Float32Array(n*8);
            const colors=m.colors.length===n?new Uint8Array(n*4):null;
            let radius=0;
            for(let i=0;i<n;i++){
                const x=m.vertices[i],axis=m.normals[i],uv=m.uv[i];
                radius=Math.max(radius,x.x*x.x+x.y*x.y+x.z*x.z);
                vertices.set([x.x,x.y,x.z,axis?.x??0,axis?.y??0,axis?.z??0,uv?.x??0,uv?.y??0],8*i);
                if(colors){
                    const c=m.colors[i];
                    colors.set([c.r,c.g,c.b,c.a].map(k=>Math.round(M.clamp(k)*255)),4*i);
                }
            }
            data={revision:m.revision,vertices,indices:indices.slice(),colors,radius:Math.sqrt(radius)};
            dynamic.set(m,data);
        }
        if(data.skipped)return null;
        model.radius=data.radius;
        model.bytes=data.colors;
        return data;
    }
    function change(c,name,[array,count]){
        const read=name.startsWith('Get'),models=c.models||[];
        if(name==='get_mesh')return models[0]?.source||null;
        if(name==='get_meshDistribution')return +(c.weighted??(models[0]?.weight!==undefined));
        if(name==='set_meshDistribution'){c.weighted=array===1;return}
        // Unity's four weight slots survive mesh list edits, including
        // clearing the last source. They also exist in uniform mode.
        const weights=c.meshWeights??=Array.from({length:4},(_,i)=>models[i]?.weight??1);
        c.weighted??=models[0]?.weight!==undefined;
        if(name==='set_mesh'){
            c.models=models.slice();
            if(array||models.length)c.models[0]={source:array,weight:weights[0]};
            return;
        }
        if(array==null)throw S.exception('Expected a particle mesh array','System.ArgumentNullException');
        const weightList=name.endsWith('Weightings');
        if(read){
            const values=weightList?weights:models.filter(m=>m&&(m.id!=null||m.source&&!m.source.$dead));
            const n=Math.min(values.length,array.length);
            for(let i=0;i<n;i++)array[i]=weightList?values[i]:(values[i].source||null);
            return n;
        }
        const n=count??array.length;
        if(!Number.isInteger(n)||n<0||n>array.length)
            throw S.exception('Invalid particle mesh count','System.ArgumentOutOfRangeException');
        if(weightList){
            c.meshWeights=weights.map((_,i)=>i<n?array[i]:0);
            c.models=models.map((m,i)=>({...m,weight:c.meshWeights[i]??1}));
            return;
        }
        c.models=Array.from({length:Math.min(4,n)},(_,i)=>({source:array[i],weight:weights[i]??1}));
    }
    function decode(model){
        if(cache.has(model.id))return cache.get(model.id);
        const data=polyDecode(S.doc.meshes[model.id],S.adapter.bytes);
        const points=data.vertices;
        for(let j=2;j<points.length;j+=8){
            points[j]=-points[j];points[j+3]=-points[j+3];
        }
        cache.set(model.id,data);
        return data;
    }
    function choose(c,p){
        if(!c.models?.length)return 0;
        const count=c.models.length;
        if(p.meshIndex!=null)return M.clamp(p.meshIndex|0,0,count-1);
        if(count===1)return 0;
        const k=p.u??p.k??0;
        if(c.weighted??(c.models[0].weight!==undefined)){
            let sum=0;
            for(const source of c.models)sum+=source.weight??1;
            if(sum>0){
                let left=sum*k;
                for(let i=0;i<count;i++)if((left-=c.models[i].weight??1)<0)return i;
            }
        }
        return M.clamp(Math.floor(k*count),0,count-1);
    }
    // Alignments are expressed in world space even when the particles
    // themselves are simulated under a rotated, scaled parent.
    function basis(c,p,w,view,point,eye,f){
        if(c.align==='Local')return w.q;
        if(c.align==='World')return q();
        if(c.align==='Facing'&&eye){
            const delta=sub(point,eye);
            return len(delta)>.000001?look(delta,rotate(view,up)):view;
        }
        if(c.align==='Velocity'){
            const speed=p.total||p.velocity;
            if(speed&&len(speed)>1e-7){
                const z=unit(S.particles.vector(f,speed));
                const y=Math.abs(z.y)<.999999?up:v(0,0,z.y>0?-1:1);
                return look(z,y);
            }
        }
        return view;
    }
    function geometry(n,rightAxis,upAxis,frame,appearance,items,bake=null,allocatePage=null){
        const f=n.fx,c=f.cfg,w=S.world(n),iq=inv(w.q);
        const view=look(cross(rightAxis,upAxis),upAxis);
        const camera=S.map[S.doc.camera],eye=bake?.eye||(camera?S.world(camera).p:null);
        const pivot=c.pivot||[0,0,0],padding=Math.hypot(...pivot);
        const scale3=c.scale==='Shape'?v(1,1,1):c.scale==='Local'?n.s:w.s;
        const batches=new Map(),pages=new Map();
        if(Math.abs(w.s.x*w.s.y*w.s.z)<1e-18)return batches;
        let vertices=0,indices=0;
        for(const p of items){
            const index=choose(c,p),model=c.models[index];
            const t=M.clamp(p.life>0?p.age/p.life:0);
            const {dimensions:dim,rgba}=appearance(c,p,t,bake?M.color():n.parts[0].color);
            if(!bake&&(rgba.a<=0||(!dim.x&&!dim.y&&!dim.z)))continue;
            if(c.flipUV){
                if(p.k<c.flipUV[0])dim.x=-dim.x;
                if(p.u<c.flipUV[1])dim.y=-dim.y;
                if((p.k+p.u)%1<c.flipUV[2])dim.z=-dim.z;
            }
            const point=S.particles.point(f,p.p);
            const size=mul(scale3,dim);
            const mesh=model.source?current(model):null;
            if(!mesh&&model.id==null)continue;
            const radius=(model.radius+padding)*Math.max(Math.abs(size.x),Math.abs(size.y),Math.abs(size.z));
            if(!bake&&S.visibility?.enabled&&!S.visibility.sphere(point,radius,n.layer))continue;
            const data=mesh||decode(model),src=data.vertices,count=src.length/8;
            if(vertices+count>131072||indices+data.indices.length>786432){
                if(!f.overBudget)S.adapter.log?.('PS142 Particle mesh draw limit reached on '+n.name);
                f.overBudget=true;break;
            }
            vertices+=count;indices+=data.indices.length;
            if(!mesh&&model.colors&&!model.bytes){
                model.bytes=S.adapter.bytes(model.colors);
                if(model.bytes.length!==count*4)throw Error('Invalid particle mesh colors');
            }
            const colors=model.bytes;
            const img=frame(c,p,t,index,!!bake?.indices),key=index+'/'+(img.texture||'');
            let page=pages.get(key);
            if(!page||page.vertices.length/12+count>65535){
                const part=(page?.part??-1)+1;
                page=allocatePage?allocatePage():{vertices:[],indices:[]};
                page.texture=img.texture;page.part=part;
                pages.set(key,page);
                batches.set(key+'/'+part,page);
            }
            // A scalar rotation turns around the particle axis. Explicit
            // three-axis rotation takes precedence, even for (0, 0, angle).
            const spin=p.axis&&!(p.euler??c.rotate3D)&&!p.spinX&&!p.spinY&&len(p.axis)>1e-7?
                M.axisAngle(p.spin*deg,p.axis):euler((p.spinX||0)*deg,(p.spinY||0)*deg,p.spin*deg);
            const orientation=product(basis(c,p,w,view,point,eye,f),spin);
            const local=c.align==='Local'&&!c.world&&c.scale==='Hierarchy';
            const center=S.particles.toOwner(f,p.p,w);
            const rotation=product(iq,orientation);
            const column=axis=>local?rotate(rotation,axis):div(rotate(rotation,axis),w.s);
            const a=column(right),b=column(up),d=column(forward);
            const dims=local?dim:size;
            // The inverse transpose of the three basis vectors also
            // handles nonuniform scale for the normal stream.
            const x=scale(a,dims.x),y=scale(b,dims.y),z=scale(d,dims.z);
            const origin=add(center,add(scale(x,pivot[0]),add(scale(y,pivot[1]),scale(z,pivot[2]))));
            const sign=M.dot(cross(x,y),z)<0?-1:1;
            const nx=scale(cross(y,z),sign),ny=scale(cross(z,x),sign),nz=scale(cross(x,y),sign);
            const out=page.vertices,first=out.length/12,uv=img.uv;
            const du=uv[2]-uv[0],dv=uv[3]-uv[1];
            const sample=bake?.indices?{...bake.indices.get(p),size:dim,center:bake.place(p.p),image:img,model:index,first}:null;
            const axis=bake?.tangents?unit(x):null;
            for(let i=0;i<src.length;i+=8){
                if(sample)(page.samples||=[]).push(sample);
                if(axis)(page.tangents||=[]).push(q(axis.x,axis.y,axis.z,-1));
                const X=src[i],Y=src[i+1],Z=src[i+2],u=src[i+3],k=src[i+4],l=src[i+5];
                const ax=nx.x*u+ny.x*k+nz.x*l,ay=nx.y*u+ny.y*k+nz.y*l,az=nx.z*u+ny.z*k+nz.z*l;
                const length=Math.sqrt(ax*ax+ay*ay+az*az),gain=length>1e-18?1/length:0;
                out.push(origin.x+x.x*X+y.x*Y+z.x*Z,origin.y+x.y*X+y.y*Y+z.y*Z,-(origin.z+x.z*X+y.z*Y+z.z*Z),
                    ax*gain,ay*gain,gain?-az*gain:1,uv[0]+du*src[i+6],uv[1]+dv*src[i+7]);
                if(colors){
                    const j=i/2;
                    out.push(rgba.r*colors[j]/255,rgba.g*colors[j+1]/255,rgba.b*colors[j+2]/255,rgba.a*colors[j+3]/255);
                }else out.push(rgba.r,rgba.g,rgba.b,rgba.a);
            }
            for(const i of data.indices)page.indices.push(first+i);
        }
        return batches;
    }
    return {geometry,choose,change};
}
