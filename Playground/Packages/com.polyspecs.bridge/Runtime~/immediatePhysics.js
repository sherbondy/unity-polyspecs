// Immediate mode operates on snapshots. No actor, collision filter or
// simulation step is needed. The low-level capsule axis is always local X.
function polyImmediatePhysics(M,S){
    const {v,q,copy}=M,B=S.buffers,ns='LowLevelPhysics.';
    const types=['SphereGeometry',null,'CapsuleGeometry','BoxGeometry',
        'ConvexMeshGeometry','TriangleMeshGeometry','TerrainGeometry'];
    const holder=ns+'GeometryHolder',transform=ns+'ImmediateTransform',contact=ns+'ImmediateContact';
    const value=(t,data)=>({$type:t,$struct:true,...data});
    const fail=(message,kind='ArgumentException')=>{throw S.exception(message,'System.'+kind)};
    const emptyRotation=()=>q(0,0,0,0);
    function zero(t){
        if(t===holder)return value(t,{Type:0,data:zero(ns+types[0])});
        if(t===transform)return value(t,{Position:v(),Rotation:emptyRotation()});
        if(t===contact)return value(t,{Normal:v(),Point:v(),Separation:0});
        switch(t){
            case ns+'SphereGeometry':return value(t,{Radius:0});
            case ns+'BoxGeometry':return value(t,{HalfExtents:v()});
            case ns+'CapsuleGeometry':return value(t,{Radius:0,HalfLength:0});
            case ns+'TriangleMeshGeometry':case ns+'ConvexMeshGeometry':
                return value(t,{Scale:v(),ScaleAxisRotation:emptyRotation()});
            default:return value(t,{});
        }
    }
    function kind(t){
        return t?.startsWith(ns)?types.indexOf(t.slice(ns.length)):-1;
    }
    function create(data){
        const Type=kind(data?.$type);
        if(Type<0)fail('Expected a built-in geometry.','InvalidOperationException');
        return value(holder,{Type,data:copy(data)});
    }
    function as(x,t){
        if(!x.data||x.Type!==kind(t))fail('The requested geometry does not match the stored shape.','InvalidOperationException');
        return copy(x.data);
    }
    function snapshot(c){
        const raw=c.shape;
        if(!raw||raw.empty)return value(holder,{Type:-1,data:null});
        const b=S.physics.shape(c.$node,raw);
        if(b.surface){
            const {model,w}=b.surface;
            const data=zero(ns+types[model.grid?6:model.convex?4:5]);
            // Copy shape parameters, sharing only the original cooked geometry.
            data.mesh={$type:'$GeometrySource',model,index:raw.surface,cookingOptions:raw.cookingOptions};
            data.Scale=copy(w.s);
            data.ScaleAxisRotation=q();
            return create(data);
        }
        if(raw.sphere)return create(value(ns+types[0],{Radius:b.r}));
        if(raw.capsule!==undefined)return create(value(ns+types[2],{Radius:b.r,HalfLength:b.span}));
        return create(value(ns+types[3],{HalfExtents:b.half}));
    }
    function encode(world,record,pose){
        const x=record.data,kind=record.Type;
        const p=pose.Position,r=pose.Rotation;
        let h,index=0,axis=q(),code;
        if(kind===0){code=2;h=v(x.Radius)}
        else if(kind===2){code=x.HalfLength===0?2:3;h=v(x.Radius,x.HalfLength)}
        else if(kind===3){code=1;h=x.HalfExtents}
        else if(kind>=4&&kind<=6&&x?.mesh){
            const {model,index:surface}=x.mesh;
            code=kind===6?6:kind===4?5:4;
            axis=x.ScaleAxisRotation;
            h=model.grid?M.mul(x.Scale,model.extent):x.Scale;
            index=world.mesh({surface:{model,w:{s:x.Scale}},source:{surface,cookingOptions:x.mesh.cookingOptions}});
        }else fail('An immediate pair requires two valid shapes.','InvalidOperationException');
        return [code,p.x,p.y,p.z,r.x,r.y,r.z,r.w,h.x,h.y,h.z,index,axis.x,axis.y,axis.z,axis.w];
    }
    // PhysX returns at most 64 points per pair. Bound both packets, even
    // when the game requests thousands of pairs in one NativeArray.
    const batch=32,stride=7;
    let reply;
    function generate([left,right,poseA,poseB,count,contacts,counts,distance=.01]){
        const world=S.physics.world3D;
        if(!world)fail('Immediate contacts require PhysX.','InvalidOperationException');
        if(!Number.isInteger(count)||count<0||!Number.isFinite(distance)||distance<0)
            fail('Invalid pair count or contact distance.','ArgumentOutOfRangeException');
        const sources=[left,right,poseA,poseB];
        for(const buffer of sources){
            B.check(buffer);
            if(B.count(buffer)<count)fail('Each geometry and transform array must cover all pairs.');
        }
        B.check(contacts,true);B.check(counts,true);
        if(B.count(counts)<count)fail('One contact count is required for every pair.');
        if(!count)return 0;
        const room=B.count(contacts);
        let total=0;
        reply??=new Float32Array(batch*(1+stride*64));
        for(let base=0;base<count;base+=batch){
            const n=Math.min(batch,count-base);
            const packet=new Float32Array(3+32*n);
            packet.set([9,n,distance]);
            for(let i=0;i<n;++i){
                const row=base+i;
                packet.set(encode(world,B.get(left,row),B.get(poseA,row)),3+i*32);
                packet.set(encode(world,B.get(right,row),B.get(poseB,row)),19+i*32);
            }
            const used=world.generate(packet,reply);
            let k=0;
            for(let i=0;i<n;++i){
                const found=reply[k++];
                if(!Number.isInteger(found)||found<0||found>64||k+found*stride>used)
                    fail('Invalid contact manifold.','InvalidOperationException');
                if(total+found>room)fail('The contact buffer is too small.');
                B.put(counts,base+i,found);
                for(let j=0;j<found;++j,k+=stride){
                    B.put(contacts,total++,value(contact,{
                        Normal:v(reply[k],reply[k+1],reply[k+2]),
                        Point:v(reply[k+3],reply[k+4],reply[k+5]),Separation:reply[k+6]
                    }));
                }
            }
            if(k!==used)fail('Unexpected contact data.','InvalidOperationException');
        }
        return total;
    }
    function call(type,name,target,args,generic){
        if(name==='GenerateContacts')return generate(args);
        if(name==='Create')return create(args[0]);
        if(name==='.ctor'){
            const data=zero(type);
            if(type===ns+types[3])data.HalfExtents=copy(args[0]);
            else{
                data.Radius=args[0];
                if(type===ns+types[2])data.HalfLength=args[1];
            }
            if(target?.$ref)S.write(target,data);
            return data;
        }
        const x=S.get(target);
        if(name==='get_GeometryHolder')return snapshot(x);
        if(name==='GetGeometry')return as(snapshot(x),generic);
        if(name==='As')return as(x,generic);
        if(name==='get_GeometryType')return kind(x.$type);
        const key=name.slice(4);
        if(name.startsWith('get_'))return copy(x[key]);
        if(name.startsWith('set_')){x[key]=copy(args[0]);return}
        fail('Unknown low-level geometry operation.','NotSupportedException');
    }
    return {zero,call};
}
