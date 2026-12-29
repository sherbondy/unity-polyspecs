// A fixed-orientation cast uses one world-distance parameter for the whole
// motion. Rounded queries advance along a separating plane. Swept boxes use
// intersecting time intervals from each separating axis. Concave targets
// are visited leaf by leaf so a nearby lip cannot hide a later surface.
function polySweeps(M,S,G,all,matches){
    const {v,v2,q,unit,len,scale,sub,add,dot,cross,clamp,copy}=M;
    const keys=['x','y','z'],epsilon=1e-6;
    const at=(a,b,t)=>add(a,scale(b,t));
    function capsule(a,b,radius){
        const axis=sub(b,a),h=len(axis)*.5;
        const half=v(radius+Math.abs(axis.x)*.5,radius+Math.abs(axis.y)*.5,radius+Math.abs(axis.z)*.5);
        return {a,b,center:scale(add(a,b),.5),span:h,round:true,h:half,dir:h?unit(axis):v(0,1),r:radius};
    }
    function box(p,half,rotation){
        return G.build({p,q:rotation||q(),s:v(1,1,1)},{center:v(),size:scale(half,2)});
    }
    // Clamp infinite sweeps to the first and last possible AABB intersection.
    function interval(moving,target,d,maximum){
        let lo=0,hi=maximum;
        for(const k of keys){
            const x=target.center[k]-moving.center[k],h=moving.h[k]+target.h[k]+epsilon;
            if(Math.abs(d[k])<1e-12){if(Math.abs(x)>h)return null;continue}
            const a=(x-h)/d[k],b=(x+h)/d[k];
            lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));
            if(lo>hi)return null;
        }
        return {lo,hi};
    }
    function moved(cap,d,t){
        const shift=scale(d,t);
        return {...cap,a:add(cap.a,shift),b:add(cap.b,shift),center:add(cap.center,shift)};
    }
    function roundCast(cap,b,d,range,tri){
        let travel=range.lo;
        for(let i=0;i<32;i++){
            const current=moved(cap,d,travel);
            const gap=tri?G.surfaces.clearance(current,b,undefined,tri):G.clearance(current,b);
            const closing=-dot(d,gap.normal);
            if(gap.distance<=epsilon){
                if(travel<=epsilon)return {initial:true,distance:0,point:gap.point,normal:gap.normal};
                return {normal:gap.normal,point:gap.point,distance:travel};
            }
            if(closing<1e-10)return null;
            travel+=gap.distance/closing;
            if(travel>range.hi+epsilon)return null;
        }
        return null;
    }
    function poly(b){
        if(b.surface)return G.surfaces.polyhedron(b);
        return {box:b,faces:b.axis.map(normal=>({normal})),edges:b.axis.map(dir=>({dir}))};
    }
    function project(body,n){
        if(!body.box)return G.surfaces.projection(body,n);
        const p=dot(body.box.center,n),r=G.projected(body.box,n);
        return [p-r,p+r];
    }
    function feature(b,n,toward){
        if(b.box){
            const box=b.box,r=sub(toward,box.center);
            let p=box.center;
            for(let i=0;i<3;i++){
                const axis=box.axis[i],h=box.half[keys[i]],w=dot(n,axis);
                p=at(p,axis,Math.abs(w)>1e-6?Math.sign(w)*h:clamp(dot(r,axis),-h,h));
            }
            return p;
        }
        const limit=project(b,n)[1]-epsilon;
        const support=b.vertices.filter(p=>dot(p,n)>=limit);
        if(support.length===1)return support[0];
        if(support.length===2){
            const u=sub(support[1],support[0]);
            return at(support[0],u,clamp(dot(u,sub(toward,support[0]))/dot(u,u)));
        }
        let point=support[0],best=Infinity;
        for(const f of b.faces){
            if(dot(n,f.a)<limit||dot(n,f.b)<limit||dot(n,f.c)<limit)continue;
            const p=G.surfaces.closestTriangle(toward,f),distance=len(sub(p,toward));
            if(distance<best){best=distance;point=p}
        }
        return point;
    }
    function polyCast(a,b,d,range,tri){
        const left=poly(a),right=tri?G.surfaces.triangleBody(tri):poly(b);
        let entry=-Infinity,exit=range.hi,normal=null;
        function test(n){
            const r=len(n);
            if(r<1e-9)return true;
            n=scale(n,1/r);
            const [al,ah]=project(left,n),[bl,bh]=project(right,n);
            const lo=bl-ah,hi=bh-al,speed=dot(d,n);
            if(Math.abs(speed)<1e-11)return lo<=epsilon&&hi>=-epsilon;
            const enter=(speed<0?hi:lo)/speed,leave=(speed<0?lo:hi)/speed;
            if(enter>entry){entry=enter;normal=scale(n,speed<0?1:-1)}
            exit=Math.min(exit,leave);
            return Math.max(entry,0)<=exit+epsilon;
        }
        for(const f of right.faces)if(!test(f.normal))return null;
        for(const f of left.faces)if(!test(f.normal))return null;
        for(const x of left.edges)for(const y of right.edges)if(!test(cross(x.dir,y.dir)))return null;
        if(!normal||entry>range.hi+epsilon)return null;
        if(entry<=epsilon)return {distance:0,initial:true,normal,point:a.center};
        const translation=scale(d,entry);
        let contact=feature(right,normal,add(a.center,translation));
        // Alternate closest points on the two support features. A face
        // against a face has more than one valid position.
        for(let i=0;i<3;i++){
            const u=feature(left,scale(normal,-1),sub(contact,translation));
            contact=feature(right,normal,add(u,translation));
        }
        return {distance:entry,normal,point:contact};
    }
    function convexCast(a,b,d,span,tri){
        if(a.round)return roundCast(a,b,d,span,tri);
        if(!b.round)return polyCast(a,b,d,span,tri);
        const hit=roundCast(b,a,scale(d,-1),span);
        if(!hit)return null;
        hit.normal=scale(hit.normal,-1);
        hit.point=at(hit.point,d,hit.distance);
        return hit;
    }
    function single(a,b,d,max,inward=false,rawDirection=false){
        const span=interval(a,b,d,max);
        if(!span)return null;
        // Use the cooked grid or mesh for both edge normals and the
        // incident face. A per-triangle cast can change the selected seam.
        if(!inward&&S.physics.world3D){
            const hit=S.physics.spatial(b.n).sweep(a,b,d,max,rawDirection);
            if(hit!==undefined)return hit;
        }
        if(!b.surface||b.surface.model.convex)return convexCast(a,b,d,span);
        const half=scale(d,(span.hi-span.lo)*.5);
        const area={center:at(a.center,d,(span.lo+span.hi)*.5),
            h:add(a.h,v(Math.abs(half.x),Math.abs(half.y),Math.abs(half.z)))};
        let best=null;
        G.surfaces.visitNear(b,area,epsilon,f=>{
            if(!S.doc.queriesHitBackfaces&&dot(f.normal,d)>=0)return;
            const hit=convexCast(a,b,d,span,f);
            if(hit&&(!inward||dot(hit.normal,d)< -1e-9)&&(!best||hit.distance<best.distance)){
                best=hit;span.hi=best.distance;
                if(inward)hit.faceNormal=f.normal;
                if(!b.surface.model.terrain)hit.slot=f.index*4;
            }
        });
        return best;
    }
    function cast(a,direction,max=Infinity,mask=-5,trigger=0,initial=false,boxes=null,owner=null,buffer=false){
        const raw=M.single(direction),m=Math.fround(len(raw)),hits=[];
        // In the managed PhysicsScene shape casts only the single-hit and
        // allocating overloads divide by magnitude. A caller-owned results
        // array keeps the original parameterization, even with a finite limit.
        if(!(m>1.401298464324817e-45&&Number.isFinite(m))||max<0||Number.isNaN(max)||a.r<0||a.empty)return hits;
        const d=buffer?raw:M.single(v(raw.x/m,raw.y/m,raw.z/m));
        const candidates=Array.isArray(boxes)?boxes:
            S.physics.subset(boxes||S.physics.indexed(mask),a.center,d,max,a.h);
        for(const b of candidates){
            if((owner&&b.owner===owner)||!matches(b,false,mask,trigger,-Infinity,Infinity))continue;
            const hit=single(a,b,d,max,false,buffer);
            if(!hit||hit.distance>max+epsilon||hit.initial&&!initial)continue;
            let uv=v2();
            if(!hit.initial&&b.surface?.model.terrain){
                const {inv,w,model}=b.surface;
                const local=M.div(M.rotate(inv,sub(hit.point,w.p)),w.s);
                uv=v2(local.x/model.extent.x,local.z/model.extent.z);
            }
            const result={$type:'RaycastHit',$struct:true,distance:hit.distance,normal:hit.initial?scale(d,-1):copy(hit.normal),point:hit.initial?v():copy(hit.point),
                triangleIndex:hit.triangleIndex??-1,barycentricCoordinate:v(1),textureCoord:uv,textureCoord2:copy(uv),
                collider:b.source.component,transform:S.component(b.owner||b.n,'Transform'),rigidbody:S.component(b.owner,'Rigidbody')};
            // A sweep reports the contacted face with default barycentrics.
            // Unity still resolves both UV sets and later coordinate writes.
            if(!hit.initial&&hit.slot!=null)G.surfaces.meshHit(b.surface,hit.slot,result);
            hits.push(result);
        }
        return hits.sort((x,y)=>x.distance-y.distance);
    }
    function body(n,direction,max,trigger){
        if(!(len(direction)>0)||max<0||Number.isNaN(max))return [];
        const colliders=S.physics.indexed(-1,S.physics.domain(n,false)),unique=new Map();
        const members=colliders.tree?(colliders.tree.compounds.get(n)||[]).map(i=>colliders.list[i]):colliders.list;
        for(const moving of members){
            if(moving.owner!==n||moving.source.trigger||moving.surface&&!moving.surface.model.convex)continue;
            const mask=S.doc.matrix?.[moving.n.layer]??-1;
            for(const hit of cast(moving,direction,max,mask,trigger,false,colliders,n)){
                const old=unique.get(hit.collider);
                if(!old||old.distance>hit.distance)unique.set(hit.collider,hit);
            }
        }
        return Array.from(unique.values()).sort((x,y)=>x.distance-y.distance);
    }
    function query(name,args,writeHit,writeHits){
        const [a,b,c]=args;
        let pos,shape,direction;
        const isBox=name.startsWith('Box');
        if(isBox){pos=3;direction=c}
        else if(name.startsWith('Capsule')){pos=4;direction=args[3];shape=capsule(a,b,c)}
        else if(a.origin){pos=2;direction=a.direction;shape=capsule(a.origin,a.origin,b)}
        else{pos=3;direction=c;shape=capsule(a,a,b)}
        const all=name.endsWith('All'),buffer=name.endsWith('NonAlloc');
        const out=buffer||args[pos]?.$ref?args[pos++]:null;
        if(isBox)shape=box(a,b,args[pos++]);
        const hits=cast(shape,direction,args[pos],args[pos+1],args[pos+2],buffer||all,null,null,buffer);
        return buffer?writeHits(out,hits):all?hits:writeHit(out,hits[0]);
    }
    return {query,body,cast,single,capsule,box};
}
