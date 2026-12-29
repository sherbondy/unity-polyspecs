// Collision queries are in Unity world coordinates. Only the broad phase uses
// axis-aligned bounds. XYZ axes, capsule ends and extents stay in each record.
function polyGeometry(M,S){
    const surfaces=typeof polyMeshSurfaces==='function'&&S?.doc.collisionMeshes?polyMeshSurfaces(M,S,linePair):null;
    const {v,q,unit,scale,mul,len,dot,sub,add,rotate,qnorm,cross,clamp}=M;
    const polygons=typeof polyPolygons==='function'?polyPolygons(M):null;
    const keys=['x','y','z'],basis=[v(1),v(0,1),v(0,0,1)],EPS=1e-9;
    const abs=p=>v(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z));
    const sq=x=>dot(x,x);
    const at=(a,d,t)=>add(a,scale(d,t));
    function build(w,source,bodyRotation){
        if(source.bodyPaths)w={p:w.p,q:w.q,s:v(1,1,1)};
        const d2=!!source.d2;
        // A valid native orientation is already unit length to float
        // precision. Renormalizing in double can change a sweep's simplex.
        const rot=d2?qnorm(q(0,0,w.q.z,w.q.w)):Math.abs(dot(w.q,w.q)+w.q.w*w.q.w-1)<1e-5?w.q:qnorm(w.q);
        const axis=basis.map(b=>rotate(rot,b));
        const half=abs(scale(mul(source.size,w.s),.5));
        // TilemapCollider2D applies the offset in physics body space. Static
        // maps without an attached Rigidbody2D use world axes.
        // Unity sizes primitives using lossyScale, but the center passes
        // through the entire sheared hierarchy. Keep its offset in body
        // space for pose overrides and rigidbody motion between syncs.
        const offset=w.shear&&!d2?M.transformColumn(w.shear.m,source.center):null;
        const localCenter=offset?rotate(M.inv(w.shear.q),offset):null;
        const center=source.bodyPaths?M.copy(w.p):add(w.p,source.tileChanges?
            (bodyRotation?rotate(bodyRotation,source.center):source.center):
            offset&&w.q===w.shear.q?offset:rotate(rot,localCenter||mul(source.center,w.centerScale||w.s)));
        if(d2){center.z=0;half.z=0}
        if(source.paths)return polygons.build(w,source,axis,center);
        let h,r=0,span=0,a=center,b=center,dir=null;
        const round=source.sphere||source.capsule!==undefined;
        if(round){
            if(source.sphere)r=Math.max(half.x,half.y,half.z);
            else{
                const i=source.capsule;
                dir=axis[i];r=Math.max(half[keys[(i+1)%3]],half[keys[(i+2)%3]]);
                span=Math.max(0,half[keys[i]]-r);
                a=at(center,dir,-span);b=at(center,dir,span);
            }
            h=add(v(r,r,r),span?abs(scale(dir,span)):v());
        }else{
            h=v();
            for(let i=0;i<3;i++)h=add(h,abs(scale(axis[i],half[keys[i]])));
        }
        if(d2&&!round&&source.edge){h.x+=source.edge;h.y+=source.edge}
        if(d2)h.z=1;
        const bnd={source,d2,localCenter,rotation:rot,axis,half,center,h,round,r,span,a,b,dir,min:sub(center,h),max:add(center,h)};
        return source.surface===undefined?bnd:surfaces.bind(bnd,w);
    }
    function sphere(center,r,d2=false){
        return {source:{sphere:true},d2,center,r,round:true,a:center,b:center,span:0};
    }
    function nearestOnLine(p,a,b){
        const d=sub(b,a),l=sq(d);
        return l<EPS?a:at(a,d,clamp(dot(sub(p,a),d)/l));
    }
    function boxPoint(box,p){
        const r=sub(p,box.center);
        let result=box.center;
        for(let i=0;i<(box.d2?2:3);i++){
            const extent=box.half[keys[i]],direction=box.axis[i];
            result=at(result,direction,clamp(dot(direction,r),-extent,extent));
        }
        return result;
    }
    function closest(box,p,skin=0){
        if(box.d2)p=v(p.x,p.y);
        if(box.surface)return surfaces.closest(box,p);
        if(box.tree)return polygons.closest(box,p,skin);
        if(!box.round){
            const foot=boxPoint(box,p),r=box.d2?skin+(box.source?.edge||0):0;
            if(!r)return foot;
            const delta=sub(p,foot);
            return sq(delta)<=r*r?p:at(foot,unit(delta),r);
        }
        const c=nearestOnLine(p,box.a,box.b),d=sub(p,c);
        return sq(d)<=box.r*box.r?p:at(c,unit(d),box.r);
    }
    // Minimum distance between two bounded line segments, including parallel
    // and degenerate (sphere) cases. The two clamping passes are necessary.
    function linePair(a,b){
        const u=sub(a.b,a.a),v=sub(b.b,b.a),w=sub(a.a,b.a),uu=sq(u),vv=sq(v);
        if(uu<EPS)return [a.a,nearestOnLine(a.a,b.a,b.b)];
        if(vv<EPS)return [nearestOnLine(b.a,a.a,a.b),b.a];
        const uv=dot(u,v),uw=dot(u,w),vw=dot(v,w),det=uu*vv-uv*uv;
        let s=det>EPS*uu*vv?clamp((uv*vw-vv*uw)/det):0;
        const t=clamp((uv*s+vw)/vv);
        s=clamp((uv*t-uw)/uu);
        return [at(a.a,u,s),at(b.a,v,t)];
    }
    // Squared point-to-box distance is a quadratic on each interval between
    // crossings of the six face planes. Test its minimum on every interval.
    function lineBox(round,box){
        if(!round.span)return [round.center,boxPoint(box,round.center)];
        const l=sub(round.b,round.a),delta=sub(round.a,box.center);
        const terms=[],breaks=[0,1];
        for(let i=0;i<(box.d2?2:3);i++){
            const d=dot(l,box.axis[i]),s=dot(delta,box.axis[i]),e=box.half[keys[i]];
            terms.push({s,d,e});
            if(Math.abs(d)<EPS)continue;
            for(const t of [(-e-s)/d,(e-s)/d])if(t>0&&t<1)breaks.push(t);
        }
        breaks.sort((a,b)=>a-b);
        let best=Infinity,p,x;
        for(let j=1;j<breaks.length;j++){
            const start=breaks[j-1],end=breaks[j],mid=(start+end)*.5;
            let numerator=0,denominator=0;
            for(const {s,d,e} of terms){
                const coordinate=s+d*mid;
                if(coordinate<-e||coordinate>e){
                    numerator+=d*((coordinate<0?-e:e)-s);denominator+=d*d;
                }
            }
            const t=denominator<EPS?mid:clamp(numerator/denominator,start,end);
            const trial=at(round.a,l,t),other=boxPoint(box,trial),n=sq(sub(trial,other));
            if(n<best){p=trial;x=other;best=n}
            if(best<EPS*EPS)break;
        }
        return [p,x];
    }
    function projected(b,d){
        if(b.round)return b.r+(b.span?b.span*Math.abs(dot(d,b.dir)):0);
        return b.half.x*Math.abs(dot(b.axis[0],d))+b.half.y*Math.abs(dot(b.axis[1],d))+
            b.half.z*Math.abs(dot(b.axis[2],d));
    }
    function separatingAxes(a,b) {
        const delta=sub(a.center,b.center);
        let normal=null,penetration=Infinity;
        function test(d){
            const l=len(d);
            if(l<1e-7)return true;
            d=scale(d,1/l);
            const offset=dot(delta,d);
            const overlap=projected(a,d)+projected(b,d)-Math.abs(offset);
            if(overlap< -EPS)return false;
            if(overlap<penetration){penetration=Math.max(0,overlap);normal=offset<0?scale(d,-1):d}
            return true;
        }
        const n=a.d2?2:3;
        for(const shape of [a,b])if(!shape.round)
            for(let i=0;i<n;i++)if(!test(shape.axis[i]))return null;
        const left=a.round?(a.span?[a.dir]:[]):a.axis;
        const right=b.round?(b.span?[b.dir]:[]):b.axis;
        if(n===3)for(const l of left)for(const r of right)if(!test(cross(l,r)))return null;
        if(n===2)for(const shape of [a,b])if(shape.span&&!test(cross(shape.dir,basis[2])))return null;
        if(!normal)return null;
        return {normal,penetration,point:at(a.center,normal,-projected(a,normal))};
    }
    function contact(a,b,padding=0,oneSided=false){
        if(a.surface||b.surface)return surfaces.contact(a,b,padding,oneSided);
        if(a.tree||b.tree||a.d2&&b.d2&&(padding||a.source?.edge||b.source?.edge)&&!(a.round&&b.round))
            return polygons.contact(a,b,padding);
        if(!a.round&&!b.round)return separatingAxes(a,b);
        if(a.round&&b.round){
            const [p,t]=linePair(a,b),d=sub(p,t),k=len(d),r=a.r+b.r;
            if(k>r+EPS)return null;
            const normal=k>EPS?scale(d,1/k):v(0,1);
            return {normal,penetration:Math.max(0,r-k),point:at(p,normal,-a.r)};
        }
        const capsule=a.round?a:b,box=a.round?b:a;
        const [p,t]=lineBox(capsule,box),delta=sub(p,t),k=len(delta);
        if(k>capsule.r+EPS)return null;
        if(k<=EPS)return separatingAxes(a,b);
        return {normal:scale(delta,(a.round?1:-1)/k),penetration:Math.max(0,capsule.r-k),point:t};
    }
    function rayRound(shape,origin,direction) {
        let nearest=Infinity,normal;
        function cap(point){
            const delta=sub(origin,point),a=dot(delta,direction);
            const discriminant=a*a-sq(delta)+shape.r*shape.r;
            if(discriminant<0)return;
            const t=-a-Math.sqrt(discriminant);
            if(t>=0&&t<nearest){nearest=t;normal=unit(at(delta,direction,t))}
        }
        cap(shape.a);
        if(shape.span){
            cap(shape.b);
            const delta=sub(origin,shape.center),h=shape.dir;
            const x=dot(delta,h),dx=dot(direction,h);
            const r=at(delta,h,-x),dr=at(direction,h,-dx);
            const a=sq(dr),b=dot(r,dr),c=sq(r)-shape.r*shape.r,disc=b*b-a*c;
            if(a>EPS&&disc>=0){
                const t=(-b-Math.sqrt(disc))/a;
                if(t>=0&&t<nearest&&Math.abs(x+t*dx)<=shape.span){
                    nearest=t;normal=unit(at(r,dr,t));
                }
            }
        }
        return nearest===Infinity?null:{distance:nearest,normal};
    }
    function ray(shape,origin,direction,maxDistance,inside=false){
        if(shape.empty)return null;
        if(shape.surface)return surfaces.ray(shape,origin,direction,maxDistance);
        if(sq(sub(closest(shape,origin),origin))<=EPS*EPS)
            return inside?{distance:0,normal:scale(direction,-1)}:null;
        if(shape.tree||shape.d2&&shape.source?.edge)return polygons.ray(shape,origin,direction,maxDistance,rayRound);
        if(shape.round){
            const hit=rayRound(shape,origin,direction);
            return hit&&hit.distance<=maxDistance?hit:null;
        }
        let near=0,far=maxDistance,normal;
        const delta=sub(origin,shape.center);
        for(let i=0;i<(shape.d2?2:3);i++){
            const s=dot(shape.axis[i],delta),d=dot(shape.axis[i],direction),e=shape.half[keys[i]];
            if(Math.abs(d)<EPS){
                if(s< -e||s>e)return null;
                continue;
            }
            const lo=(-e-s)/d,hi=(e-s)/d;
            if(Math.min(lo,hi)>near){near=Math.min(lo,hi);normal=scale(shape.axis[i],-Math.sign(d))}
            far=Math.min(far,Math.max(lo,hi));
            if(far<near)return null;
        }
        return normal?{normal,distance:near}:null;
    }
    // Signed separation for conservative advancement of an upright capsule.
    // The contact normal points out of the obstacle. The point lies on it.
    function clearance(a,b){
        if(b.surface)return surfaces.clearance(a,b);
        const [p,t]=b.round?linePair(a,b):lineBox(a,b),delta=sub(p,t),k=len(delta);
        if(k<=EPS){
            const hit=contact(a,b);
            if(hit)return {distance:-hit.penetration,normal:hit.normal,point:hit.point};
            return {distance:0,normal:v(0,1),point:t};
        }
        const normal=scale(delta,1/k);
        return {distance:k-a.r-(b.round?b.r:0),normal,point:b.round?at(t,normal,b.r):t};
    }
    return {build,sphere,closest,contact,ray,clearance,surfaces,polygons,projected,boxPoint,linePair};
}
