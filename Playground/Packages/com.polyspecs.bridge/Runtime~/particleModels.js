// One decoded mesh per source, one native vertex stream per texture,
// source index and 16-bit page. Retain Unity units through the rotation
// and scale, then reflect the finished vertex into Lens space once.
function polyParticleModels(M,S){
    const {v,q,inv,unit,len,add,sub,scale,div,mul,rotate,product,look,euler,cross,deg}=M;
    const cache=new Map();
    const forward=v(0,0,1),up=v(0,1),right=v(1);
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
        if(c.models[0].weight!==undefined){
            let sum=0;
            for(const source of c.models)sum+=source.weight;
            if(sum>0){
                let left=sum*k;
                for(let i=0;i<count;i++)if((left-=c.models[i].weight)<0)return i;
            }
        }
        return M.clamp(Math.floor(k*count),0,count-1);
    }
    // Alignments are expressed in world space even when the particles
    // themselves are simulated under a rotated, scaled parent.
    function basis(c,p,w,view,point,eye){
        if(c.align==='Local')return w.q;
        if(c.align==='World')return q();
        if(c.align==='Facing'&&eye){
            const delta=sub(point,eye);
            return len(delta)>.000001?look(delta,rotate(view,up)):view;
        }
        if(c.align==='Velocity'){
            const speed=p.total||p.velocity;
            if(speed&&len(speed)>1e-7){
                const z=unit(c.world?speed:rotate(w.q,speed));
                const y=Math.abs(z.y)<.999999?up:v(0,0,z.y>0?-1:1);
                return look(z,y);
            }
        }
        return view;
    }
    function geometry(n,rightAxis,upAxis,frame,appearance,items,bake=null){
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
            const point=c.world?p.p:S.project(n,p.p);
            const size=mul(scale3,dim);
            const radius=(model.radius+padding)*Math.max(Math.abs(size.x),Math.abs(size.y),Math.abs(size.z));
            if(!bake&&S.visibility?.enabled&&!S.visibility.sphere(point,radius,n.layer))continue;
            const data=decode(model),src=data.vertices,count=src.length/8;
            if(vertices+count>131072||indices+data.indices.length>786432){
                if(!f.overBudget)S.adapter.log?.('PS142 Particle mesh draw limit reached on '+n.name);
                f.overBudget=true;break;
            }
            vertices+=count;indices+=data.indices.length;
            if(model.colors&&!model.bytes){
                model.bytes=S.adapter.bytes(model.colors);
                if(model.bytes.length!==count*4)throw Error('Invalid particle mesh colors');
            }
            const colors=model.bytes;
            const img=frame(c,p,t,index,!!bake?.indices),key=index+'/'+(img.texture||'');
            let page=pages.get(key);
            if(!page||page.vertices.length/12+count>65535){
                const part=(page?.part??-1)+1;
                page={vertices:[],indices:[],texture:img.texture,part};
                pages.set(key,page);
                batches.set(key+'/'+part,page);
            }
            // A scalar rotation turns around the particle axis. Explicit
            // three-axis rotation takes precedence, even for (0, 0, angle).
            const spin=p.axis&&!(p.euler??c.rotate3D)&&!p.spinX&&!p.spinY&&len(p.axis)>1e-7?
                M.axisAngle(p.spin*deg,p.axis):euler((p.spinX||0)*deg,(p.spinY||0)*deg,p.spin*deg);
            const orientation=product(basis(c,p,w,view,point,eye),spin);
            const local=c.align==='Local'&&!c.world&&c.scale==='Hierarchy';
            const center=c.world?div(rotate(iq,sub(point,w.p)),w.s):p.p;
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
    return {geometry,choose};
}
