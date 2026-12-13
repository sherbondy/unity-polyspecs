// Box2D 2.4 has no capsule fixture. Register it as a circle for the
// factory's pair selection, but keep both support vertices for sensors,
// continuous collision and a single contact manifold. Unity-facing ray
// and distance queries use the same segment in geometry.js.
function polyCapsules2D(B){
    const {b2Vec2:Vec,b2Transform:X,b2Rot:R,b2ManifoldType:Type}=B;
    // Use a tighter tie tolerance than clipping. The nearest feature
    // can move from a side to an endpoint across a submillimetre gap.
    const EPS=1e-8,TIE=1e-14;
    const lerp=(p,q,t,out)=>out.Set(p.x+(q.x-p.x)*t,p.y+(q.y-p.y)*t);
    const vertices=s=>s.axis||s.m_vertices||[s.m_vertex1,s.m_vertex2];
    const dot=(a,b)=>a.x*b.x+a.y*b.y;
    const sub=(a,b)=>new Vec(a.x-b.x,a.y-b.y);
    function closest(a,b,p){
        const d=sub(b,a);
        return lerp(a,b,Math.min(1,Math.max(0,dot(sub(p,a),d)/(dot(d,d)||1))),d);
    }
    class Capsule extends B.b2CircleShape {
        constructor(a,b,r){
            super(r);
            this.axis=[new Vec(a.x,a.y),new Vec(b.x,b.y)];
            lerp(a,b,.5,this.m_p);
            this.polyContact=contact;
        }
        Clone(){return new Capsule(this.axis[0],this.axis[1],this.m_radius)}
        SetupDistanceProxy(proxy){
            proxy.m_vertices=this.axis;
            proxy.m_count=2;
            proxy.m_radius=this.m_radius;
        }
        ComputeAABB(bounds,xf){
            const a=X.MultiplyVec2(xf,this.axis[0],bounds.lowerBound);
            const b=X.MultiplyVec2(xf,this.axis[1],bounds.upperBound);
            const x=Math.max(a.x,b.x),y=Math.max(a.y,b.y),r=this.m_radius;
            a.Set(Math.min(a.x,b.x)-r,Math.min(a.y,b.y)-r);
            b.Set(x+r,y+r);
        }
        ComputeMass(data,density){
            const r=this.m_radius,p=this.m_p,h=sub(this.axis[1],this.axis[0]).Length();
            const box=2*r*h,disk=Math.PI*r*r;
            data.center.Copy(p);
            data.mass=density*(box+disk);
            // Unity 6 capsule inertia from isolated useAutoMass trials.
            const centerI=box*(h*h+4*r*r)/12+disk*(r*r*.5+h*h*.25)-.5*h*r*r*r;
            data.I=density*centerI+data.mass*dot(p,p);
        }
        TestPoint(xf,p){
            const q=X.TransposeMultiplyVec2(xf,p,new Vec());
            const d=sub(closest(this.axis[0],this.axis[1],q),q);
            return dot(d,d)<=this.m_radius*this.m_radius;
        }
    }
    function circles(m,p,q,key){
        m.type=Type.e_circles;
        m.localNormal.SetZero();
        m.localPoint.Copy(p);
        m.pointCount=1;
        m.points[0].localPoint.Copy(q);
        m.points[0].id.key=key;
    }
    function circle(m,cap,ball,xc,xb,first,r){
        const p=X.MultiplyVec2(xb,ball.m_p,new Vec());
        X.TransposeMultiplyVec2(xc,p,p);
        const q=closest(cap.axis[0],cap.axis[1],p),d=sub(q,p);
        if(dot(d,d)<=r*r)circles(m,first?q:ball.m_p,first?ball.m_p:q,1);
    }
    function outside(edge,i,p){
        // Suppress the ghost vertex on the neighbouring segment.
        if(i===0&&edge.polyBefore)return dot(sub(p,edge.m_vertex1),sub(edge.m_vertex1,edge.m_vertex0))<0;
        if(i===1&&edge.polyAfter)return dot(sub(p,edge.m_vertex2),sub(edge.m_vertex3,edge.m_vertex2))>0;
        return false;
    }
    function contact(m,a,xa,b,xb){
        m.pointCount=0;
        const radius=a.m_radius+b.m_radius;
        if(!b.axis)return circle(m,a,b,xa,xb,true,radius);
        if(!a.axis&&a.m_type===B.b2ShapeType.e_circle)return circle(m,b,a,xb,xa,false,radius);

        // A polygon, edge or capsule against a capsule. Work in fixture A's
        // coordinates. The four possible types of separating features are
        // A faces, B sides, pairs of rounded vertices and the cap endpoints
        // against a face. Face contacts can carry two independent impulses.
        const av=vertices(a),n=a.m_count||2;
        const xf=X.TransposeMultiply(xa,xb,new X());
        const bv=[X.MultiplyVec2(xf,b.axis[0],new Vec()),X.MultiplyVec2(xf,b.axis[1],new Vec())];
        const ab=sub(bv[1],bv[0]),bl=ab.Length();
        if(bl<EPS)return;
        ab.Scale(1/bl);
        let depth=-Infinity,side=0,index=0,other=0,nx=0,ny=0;
        for(let i=0;i<n;i++){
            const p=av[i],q=av[(i+1)%n],dx=q.x-p.x,dy=q.y-p.y,len=Math.hypot(dx,dy);
            if(len<EPS)continue;
            const x=dy/len,y=-dx/len;
            const d=Math.min((bv[0].x-p.x)*x+(bv[0].y-p.y)*y,(bv[1].x-p.x)*x+(bv[1].y-p.y)*y);
            if(d>radius)return;
            if(d>depth){depth=d;index=i;nx=x;ny=y}
        }
        for(const sign of [1,-1]){
            const x=ab.y*sign,y=-ab.x*sign;
            let hi=-Infinity,k=0;
            for(let i=0;i<n;i++){
                const d=x*av[i].x+y*av[i].y;
                if(d>hi){hi=d;k=i}
            }
            const sep=x*bv[0].x+y*bv[0].y-hi;
            if(sep>radius)return;
            if(sep>depth+TIE){depth=sep;side=1;index=k;nx=x;ny=y}
        }
        // A closest pair of endpoints must lie in both endpoint regions.
        // Extending the flat sides through them produces square end caps.
        for(let j=0;j<2;j++)for(let i=0;i<n;i++){
            const p=av[i],q=bv[j],dx=q.x-p.x,dy=q.y-p.y;
            if((dx*ab.x+dy*ab.y)*(j?1:-1)>EPS)continue;
            const l=av[(i+n-1)%n],h=av[(i+1)%n];
            if(dx*(l.x-p.x)+dy*(l.y-p.y)>EPS||dx*(h.x-p.x)+dy*(h.y-p.y)>EPS)continue;
            const sep=Math.hypot(dx,dy);
            if(sep>radius)return;
            if(sep>depth+TIE&&sep>EPS){depth=sep;side=2;index=i;other=j}
        }
        if(side===2){
            if(!outside(a,index,bv[other]))circles(m,av[index],b.axis[other],256+index*2+other);
            return;
        }
        let p,q,l,h,u,w;
        if(side===0){
            p=av[index];q=av[(index+1)%n];l=bv[0];h=bv[1];
            u=b.axis[0];w=b.axis[1];
            m.type=Type.e_faceA;
            m.localNormal.Set(nx,ny);m.localPoint.Copy(p);
        }else{
            p=bv[0];q=bv[1];l=av[index];
            if(a.m_vertex1&&outside(a,index,closest(p,q,l)))return;
            // Select the more parallel incident edge at the support vertex.
            const lo=av[(index+n-1)%n],hi=av[(index+1)%n];
            const slope=v=>((l.x-v.x)*nx+(l.y-v.y)*ny)/(Math.hypot(l.x-v.x,l.y-v.y)||1);
            h=slope(lo)<slope(hi)?lo:hi;
            u=l;w=h;
            m.type=Type.e_faceB;
            R.TransposeMultiplyVec2(xf.q,new Vec(-nx,-ny),m.localNormal);
            m.localPoint.Copy(b.axis[0]);
            nx=-nx;ny=-ny;
        }
        const dx=q.x-p.x,dy=q.y-p.y,length2=dx*dx+dy*dy;
        const s=(l.x-p.x)*dx+(l.y-p.y)*dy,t=(h.x-l.x)*dx+(h.y-l.y)*dy;
        let from=0,to=1;
        if(Math.abs(t)<EPS){
            if(s< -EPS||s>length2+EPS)return;
        }else{
            const left=-s/t,right=(length2-s)/t;
            from=Math.max(from,Math.min(left,right));to=Math.min(to,Math.max(left,right));
            if(from>to+EPS)return;
        }
        const base=(l.x-p.x)*nx+(l.y-p.y)*ny,change=(h.x-l.x)*nx+(h.y-l.y)*ny;
        function emit(time,slot){
            if(base+change*time>radius+EPS)return;
            const point=m.points[m.pointCount++];
            lerp(u,w,time,point.localPoint);
            point.id.key=1+64*side+index*2+slot;
        }
        if(Math.abs(t)*(to-from)<1e-5*Math.sqrt(length2))emit(change<0?to:from,+(change<0));
        else{emit(from,0);emit(to,1)}
    }
    return (a,b,r)=>Math.hypot(a.x-b.x,a.y-b.y)<EPS?new B.b2CircleShape(r).Set(a):new Capsule(a,b,r);
}
