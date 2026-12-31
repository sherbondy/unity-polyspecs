// Collect Unity scene geometry on demand. Submit a bounded packet in local
// bake space, never scene object handles or user strings, to the NDK module.
function polyNavBuilder(M,S,api){
    const {v,q,vec,copy,add,sub,mul,scale,rotate,product,inv,clamp,euler}=M;
    const {struct,area,info,dirty}=api;
    const pending=new Map();
    const fail=s=>{throw S.exception('NavMeshBuilder: '+s)};
    const identity=v(1,1,1);
    function trs(p,r,s=identity){return S.values.call('Matrix4x4','TRS',null,[p,r,s])}
    function point(m,p){
        return v(m.m00*p.x+m.m01*p.y+m.m02*p.z+m.m03,m.m10*p.x+m.m11*p.y+m.m12*p.z+m.m13,
            m.m20*p.x+m.m21*p.y+m.m22*p.z+m.m23);
    }
    function bounds(center,size){
        const extents=scale(size,.5);
        return {center,size,min:sub(center,extents),max:add(center,extents),extents};
    }
    function boxOf(source){
        const mat=source.transform;
        const bb=source.shape===1&&source.sourceObject?S.terrain.bounds(source.sourceObject):source.sourceObject?.bounds;
        const extent=bb?.extents||scale(source.size,.5);
        const center=point(mat,bb?.center||v());
        const dimension=i=>2*(Math.abs(mat['m'+i+'0'])*extent.x+Math.abs(mat['m'+i+'1'])*extent.y+Math.abs(mat['m'+i+'2'])*extent.z);
        return bounds(center,v(dimension(0),dimension(1),dimension(2)));
    }
    function overlaps(a,b){
        return a.max.x>=b.min.x&&a.max.y>=b.min.y&&a.max.z>=b.min.z&&a.min.x<=b.max.x&&a.min.y<=b.max.y&&a.min.z<=b.max.z;
    }
    function ancestor(n,parent){
        for(let i=0;n&&i<=128;i++,n=S.map[n.parent])if(n===parent)return true;
        return false;
    }
    function source(shape,size,transform,component,sourceObject,area,generateLinks){
        return struct('AI.NavMeshBuildSource',{shape,size,transform,component,sourceObject,area,generateLinks});
    }
    function filterMesh(n){
        if(n.drawMesh)return n.drawMesh.mesh;
        return n.filterId!=null?S.meshes.load(n.filterId):null;
    }
    function collider(n,shape,w,zone,generate){
        const c=shape.component;
        if(shape.kind==='MeshCollider'){
            const model=shape.mesh!==undefined?shape.mesh:
                shape.navMeshSource!=null?S.meshes.load(shape.navMeshSource):filterMesh(n);
            if(!model)return null;
            return source(0,v(),trs(w.p,w.q,w.s),c,model,zone,generate);
        }
        const center=add(w.p,rotate(w.q,mul(shape.center,w.s)));
        const dim=mul(shape.size,v(Math.abs(w.s.x),Math.abs(w.s.y),Math.abs(w.s.z)));
        if(shape.sphere){
            const d=Math.max(dim.x,dim.y,dim.z);
            return source(3,v(d,d,d),trs(center,w.q),c,null,zone,generate);
        }
        if(shape.capsule!==undefined){
            const axis=shape.capsule;
            const dimensions=[dim.x,dim.y,dim.z];
            const d=Math.max(dimensions[(axis+1)%3],dimensions[(axis+2)%3]);
            const rotation=axis===2?euler(v(90,0,0)):axis===0?euler(v(0,0,-90)):q();
            return source(4,v(d,Math.max(d,dimensions[axis]),d),trs(center,product(w.q,rotation)),c,null,zone,generate);
        }
        return source(2,dim,trs(center,w.q),c,null,zone,generate);
    }
    function collect(args,surface=null){
        const [limit,mask,mode,base]=args;
        const links=args.length===8?args[4]:false,markups=args.length===8?args[5]:args[4];
        const marked=args.length===8&&args[6],result=args[args.length-1];
        if(!Array.isArray(result)||!Array.isArray(markups))fail('provide source and markup lists');
        result.length=0;area(base);
        const root=limit?.$node,box=limit?.extents?limit:null;
        const push=s=>{
            if(!s||box&&!overlaps(boxOf(s),box))return;
            if(result.length>=16384)fail('source count exceeds 16,384');
            result.push(s);
        };
        for(const n of S.nodes){
            if(!S.active(n)||!(mask&(1<<n.layer))||root&&!ancestor(n,root))continue;
            if(surface&&n.navParts?.some(c=>c.role==='agent'&&surface.ignoreNavMeshAgent||c.role==='obstacle'&&surface.ignoreNavMeshObstacle))continue;
            let zone=base,generate=links,include=!marked,ignore=false;
            for(const m of markups){
                const parent=m.root?.$node;
                if(!parent||!(parent===n||m.applyToChildren&&ancestor(n,parent)))continue;
                include=true;
                if(m.overrideIgnore)ignore=m.ignoreFromBuild;
                if(m.overrideArea)zone=area(m.area);
                if(m.overrideGenerateLinks)generate=m.generateLinks;
            }
            if(ignore||!include)continue;
            const w=S.world(n);
            // Both Unity collection modes contribute the enabled Terrain,
            // independent of the heightmap visibility and collider switches.
            if(n.terrain?.$enabled&&n.terrain.data)
                push(source(1,v(),trs(w.p,w.q,w.s),n.terrain,n.terrain.data,zone,generate));
            if(mode===0){
                const renderer=n.components.MeshRenderer;
                if(!renderer||!n.visible)continue;
                const mesh=filterMesh(n);
                if(mesh)push(source(0,v(),trs(w.p,w.q,w.s),renderer,mesh,zone,generate));
            }else for(const item of n.shapes||[]){
                if(item.d2||item.trigger||!item.enabled||item.panelCollider||item.kind==='TerrainCollider'||item.empty)continue;
                push(collider(n,item,w,zone,generate));
            }
        }
    }
    // The visual grid is capped independently of the collision heightfield.
    // Transform the bake window back to terrain space before visiting rows.
    // This keeps sliding windows local even on a 4097 by 4097 heightmap.
    function terrain(t,local,box,quad){
        const cells=t.n-1,dx=t.size.x/cells,dz=t.size.z/cells;
        if(!(dx>0&&dz>0))return;
        let x0=0,x1=cells,z0=0,z1=cells;
        if(box){
            const o=local(v()),x=sub(local(v(dx,0,0)),o),y=sub(local(v(0,1,0)),o),z=sub(local(v(0,0,dz)),o);
            const right=M.cross(y,z),ahead=M.cross(x,y),det=M.dot(x,right);
            if(!Number.isFinite(det)||det===0)return;
            function range(axis){
                const mid=M.dot(sub(box.center,o),axis)/det,b=box.extents;
                const radius=(Math.abs(axis.x)*b.x+Math.abs(axis.y)*b.y+Math.abs(axis.z)*b.z)/Math.abs(det);
                // Include cells touching the boundary, even on grid lines.
                return [Math.max(0,Math.floor(mid-radius)-1),Math.min(cells,Math.ceil(mid+radius)+1)];
            }
            [x0,x1]=range(right);[z0,z1]=range(ahead);
            if(x0>=x1||z0>=z1)return;
        }
        // Reserve at most 32,768 quads per source. Only widen the sampling
        // grid for large windows. Never fill a gap over a terrain hole.
        let stride=1;
        while((Math.ceil(x1/stride)-Math.floor(x0/stride))*(Math.ceil(z1/stride)-Math.floor(z0/stride))>32768)stride*=2;
        x0-=x0%stride;z0-=z0%stride;
        x1=Math.ceil(x1/stride)*stride;z1=Math.ceil(z1/stride)*stride;
        function removed(x,z){
            for(let j=z;j<z+stride;j++)for(let i=x;i<x+stride;i++)
                if(S.terrain.hole(t,i,j))return true;
            return false;
        }
        let before=[],after=[];
        for(let j=z0;j<=z1;j+=stride){
            let k=0;
            for(let i=x0;i<=x1;i+=stride,k++){
                after[k]=local(v(i*dx,S.terrain.height(t,i,j),j*dz));
                if(j!==z0&&k&&!removed(i-stride,j-stride))quad(before[k-1],after[k-1],after[k],before[k]);
            }
            const swap=before;before=after;after=swap;
        }
    }
    // Bounds are measured in bake space against each original source,
    // before erosion, voxel padding or terrain simplification. Transforming
    // an already enlarged world AABB would expand rotated surfaces twice.
    function sourceBounds(sources,position,rotation,clip){
        const inverse=inv(rotation);
        const lo=v(Infinity,Infinity,Infinity),hi=v(-Infinity,-Infinity,-Infinity);
        for(const source of sources){
            const obj=source.sourceObject;
            if(source.shape<=1&&(!obj||obj.$dead))continue;
            const b=source.shape===1?S.terrain.bounds(obj):
                source.shape===0&&obj.bounds?obj.bounds:bounds(v(),source.size);
            // Use the entire local source extent. In particular, area
            // modifiers are sources too, even though they emit no triangles.
            const min=b.min||sub(b.center,b.extents),max=b.max||add(b.center,b.extents);
            const a=v(Infinity,Infinity,Infinity),c=v(-Infinity,-Infinity,-Infinity);
            for(const x of [min.x,max.x])for(const y of [min.y,max.y])for(const z of [min.z,max.z]){
                const p=rotate(inverse,sub(point(source.transform,v(x,y,z)),position));
                for(const k of ['x','y','z']){a[k]=Math.min(a[k],p[k]);c[k]=Math.max(c[k],p[k])}
            }
            if(clip&&!overlaps({min:a,max:c},clip))continue;
            for(const k of ['x','y','z']){
                lo[k]=Math.min(lo[k],clip?Math.max(a[k],clip.min[k]):a[k]);
                hi[k]=Math.max(hi[k],clip?Math.min(c[k],clip.max[k]):c[k]);
            }
        }
        if(!Number.isFinite(lo.x))return bounds(v(),v());
        // NavMeshSurface's automatic collection also encloses its own origin.
        if(!clip)for(const k of ['x','y','z']){lo[k]=Math.min(lo[k],0);hi[k]=Math.max(hi[k],0)}
        return bounds(scale(add(lo,hi),.5),sub(hi,lo));
    }
    function packet(settings,sources,box,position,rotation){
        const unrotate=inv(rotation);
        const min=v(Infinity,Infinity,Infinity),max=v(-Infinity,-Infinity,-Infinity);
        const tris=[],volumes=[];
        function include(p){
            if(p.x<min.x)min.x=p.x;if(p.x>max.x)max.x=p.x;
            if(p.y<min.y)min.y=p.y;if(p.y>max.y)max.y=p.y;
            if(p.z<min.z)min.z=p.z;if(p.z>max.z)max.z=p.z;
            return p;
        }
        const limited=box&&(box.size.x>0||box.size.y>0||box.size.z>0);
        for(const src of sources){
            const id=area(src.area),m=src.transform;
            if(!m||!src.size)fail('invalid source');
            const local=p=>rotate(unrotate,sub(point(m,p),position));
            const a=src.size.x*.5,b=src.size.y*.5,c=src.size.z*.5;
            function triangle(x,y,z){
                if(!x||!y||!z)fail('invalid triangle indices');
                if(limited&&(Math.min(x.x,y.x,z.x)>box.max.x||Math.min(x.y,y.y,z.y)>box.max.y||Math.min(x.z,y.z,z.z)>box.max.z||
                   Math.max(x.x,y.x,z.x)<box.min.x||Math.max(x.y,y.y,z.y)<box.min.y||Math.max(x.z,y.z,z.z)<box.min.z))return;
                if(tris.length>=655360)fail('more than 65,536 source triangles');
                include(x);include(y);include(z);
                tris.push(id,x.x,x.y,x.z,y.x,y.y,y.z,z.x,z.y,z.z);
            }
            function quad(a,b,c,d){triangle(a,b,c);triangle(a,c,d)}
            if(src.shape===0||src.shape===1){
                const raw=src.sourceObject;
                if(!raw||raw.$dead)continue;
                if(src.shape===1&&raw.$type!=='TerrainData')fail('expected TerrainData');
                if(src.shape===1){
                    terrain(raw,local,limited?box:null,quad);
                    continue;
                }
                const mesh=raw;
                if(mesh.$type!=='Mesh')fail('expected a Mesh source');
                const points=mesh.vertices.map(local),indices=S.meshes.call('Mesh','get_triangles',mesh,[]);
                for(let i=0;i<indices.length;i+=3)triangle(points[indices[i]],points[indices[i+1]],points[indices[i+2]]);
            }else if(src.shape===2||src.shape===5){
                const p=[[-a,b,-c],[-a,b,c],[a,b,c],[a,b,-c],[-a,-b,-c],[-a,-b,c],[a,-b,c],[a,-b,-c]].map(t=>local(v(...t)));
                if(src.shape===5){
                    if(volumes.length>=2048*11)fail('too many modifier volumes');
                    volumes.push(id,Math.min(...p.map(v=>v.y)),Math.max(...p.map(v=>v.y)));
                    for(let i=0;i<4;i++)volumes.push((p[i].x+p[i+4].x)/2,(p[i].z+p[i+4].z)/2);
                }else{
                    quad(p[0],p[1],p[2],p[3]);quad(p[4],p[7],p[6],p[5]);
                    for(let i=0;i<4;i++)quad(p[i],p[(i+3)%4],p[(i+3)%4+4],p[i+4]);
                }
            }else if(src.shape===3||src.shape===4){
                const half=src.shape===4?Math.max(0,b-a):0;
                let last=null;
                for(let ring=0;ring<=9;ring++){
                    const phi=(ring>=5?ring-5:ring-4)*Math.PI/8;
                    const radius=a*Math.cos(phi),y=a*Math.sin(phi)+(ring>=5?half:-half),row=[];
                    for(let j=0;j<16;j++)row.push(local(v(radius*Math.cos(j*Math.PI/8),y,radius*Math.sin(j*Math.PI/8))));
                    if(last)for(let j=0;j<16;j++)quad(last[j],row[j],row[(j+1)%16],last[(j+1)%16]);
                    last=row;
                }
            }else fail('unsupported source shape');
        }
        const cs=settings.overrideVoxelSize?settings.voxelSize:settings.agentRadius/3;
        const tile=settings.overrideTileSize?settings.tileSize:256;
        if(!tris.length)return null;
        if(limited)for(const key of ['x','y','z']){
            min[key]=Math.max(min[key],box.min[key]);max[key]=Math.min(max[key],box.max[key]);
        }
        if(max.x<=min.x||max.z<=min.z||max.y<min.y)return null;
        if(max.y-min.y<cs)max.y=min.y+cs;
        const payload=new Float32Array(16+tris.length+volumes.length);
        payload.set([settings.buildHeightMesh?4:3,cs,settings.agentRadius,settings.agentHeight,settings.agentSlope,settings.agentClimb,
            settings.minRegionArea,tile,min.x,min.y,min.z,max.x,max.y,max.z,tris.length/10,volumes.length/11]);
        payload.set(tris,16);payload.set(volumes,16+tris.length);
        return payload;
    }

    function bake(input){
        const raw={indices:[],areas:[],vertices:[]};
        if(!input)return raw;
        const build=S.adapter.bakeNavigation;
        if(!build)fail('runtime navigation requires the native module');
        let output=new Float32Array(Math.min(262144,Math.max(4096,input.length)));
        const count=build(input.buffer,output.buffer);
        if(count<0){
            const errors=['','invalid size','invalid geometry','unknown format','invalid settings','voxel work limit',
                'invalid area','voxelization failed','invalid polygon','triangle limit'];
            fail(errors[-count]||'build failed');
        }
        if(!Number.isInteger(count)||count<3||count>3014659)fail('invalid output size');
        if(count>output.length){
            output=new Float32Array(count);
            if(build(input.buffer,output.buffer)!==count)fail('inconsistent output size');
        }
        const points=output[1],triangles=output[2];
        if(output[0]!==input[0]||!Number.isInteger(points)||!Number.isInteger(triangles)||points<0||triangles<0||
           points>393216||triangles>131072)fail('unexpected mesh format');
        const end=3+points*3+triangles*4;
        if(end>count||(count-end)%10||count-end>1310720)fail('unexpected detail format');
        if(end<count)raw.detail=output.slice(end,count);
        raw.vertices=Array.from(output.subarray(3,3+points*3));
        for(let k=3+points*3;k<end;k+=4){
            raw.indices.push(output[k],output[k+1],output[k+2]);raw.areas.push(output[k+3]);
        }
        return raw;
    }
    function update(data,input,box,settings){
        const mesh=bake(input);
        mesh.agentTypeID=settings.agentTypeID;
        mesh.size=M.ar(box.size);mesh.center=M.ar(box.center);
        data.raw=mesh;data.agentTypeID=settings.agentTypeID;dirty();
        // A valid update can leave no walkable polygons, for instance when
        // the last floor is removed. It still replaces the previous data.
        return true;
    }
    function create(settings,sources,box,p,r){
        const data={$asset:true,$clone:true,$type:'AI.NavMeshData',position:copy(p),rotation:copy(r),name:''};
        const input=packet(settings,sources,box,p,r);
        update(data,input,sourceBounds(sources,p,r,box),settings);
        return data;
    }
    function complete(op){
        op.progress=1;op.isDone=1;
        if(op.completed)S.broadcast(op.completed,[op]);
    }
    function start(data,settings,sources,box,async){
        const input=packet(settings,sources,box,data.position,data.rotation);
        const measured=sourceBounds(sources,data.position,data.rotation,box);
        cancel(data);
        if(!async)return +update(data,input,measured,settings);
        const op={$type:'AsyncOperation',isDone:0,progress:0,priority:0,allowSceneActivation:1};
        pending.set(data,{input,settings:copy(settings),box:measured,op,frame:S.time.frameCount});
        return op;
    }
    function cancel(data){
        const job=pending.get(data);
        if(job){pending.delete(data);complete(job.op)}
    }
    function tick(){
        for(const [data,job] of pending){
            if(job.frame===S.time.frameCount)continue;
            pending.delete(data);
            if(!data.$dead)update(data,job.input,job.box,job.settings);
            complete(job.op);break;
        }
    }
    function surface(s,name,data,settings){
        const w=S.world(s.$node),root=s.collectObjects===2?s.$node.components.Transform:null;
        const sources=[],markup=[],volumes=[];
        let box=null;
        if(s.collectObjects===1){
            const padding=Math.max(0,settings.agentRadius);
            box=boxOf({transform:trs(w.p,w.q),sourceObject:{bounds:bounds(s.center,add(s.size,v(padding,0,padding)))}});
        }
        for(const n of S.nodes)if(n.navParts&&S.active(n))for(const m of n.navParts){
            if(m.role!=='modifier'||!m.$enabled)continue;
            if(m.agents&&m.agents[0]!==-1&&!m.agents.includes(s.agentTypeID))continue;
            if(!(s.layerMask&(1<<n.layer))||root&&!ancestor(n,root.$node))continue;
            if(m.volume){
                const mw=S.world(n),size=mul(m.size,v(Math.abs(mw.s.x),Math.abs(mw.s.y),Math.abs(mw.s.z)));
                volumes.push(source(5,size,trs(add(mw.p,rotate(mw.q,mul(mw.s,m.center))),mw.q),m,null,m.area,false));
            }else markup.push({...m,root:n.components.Transform});
        }
        collect([box||root,s.layerMask,s.useGeometry,s.defaultArea,false,markup,s.collectObjects===3,sources],s);
        sources.push(...volumes);
        let local;
        if(box)local=bounds(s.center,s.size);
        else{
            local=sourceBounds(sources,w.p,w.q,null);
            if(sources.length)local=bounds(local.center,add(local.size,v(.1,.1,.1)));
        }
        if(name==='BuildNavMesh'){
            const item=create(settings,sources,local,w.p,w.q);
            if(item){s.navMeshData=item;if(s.on)api.refresh(s,true)}
            return;
        }
        return start(data,settings,sources,local,true);
    }
    function call(name,args){
        const [a,b,c,d,e]=args;
        if(name==='CollectSources')return collect(args);
        if(name==='BuildNavMeshData')return create(a,b,c,d,e);
        if(name==='UpdateNavMeshData'||name==='UpdateNavMeshDataAsync')return start(a,b,c,d,name.endsWith('Async'));
        if(name==='Cancel')return cancel(a);
        fail(name);
    }
    return {call,surface,tick};
}
