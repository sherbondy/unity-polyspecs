// Geometry from Unity's baked triangulation. All planar operations use the
// instance's local XZ plane, so a table can be translated or tilted in XR.
// Per-instance indexes deliberately never weld unrelated coincident surfaces.
function polyNavTopology(M,S){
    const {add,sub,scale,len,dot,unit,rotate,inv,copy,clamp,v}=M;
    const eps=1e-6,small=1e-10;
    const finite=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z);
    const sq=(a,b)=>(a.x-b.x)**2+(a.y-b.y)**2+(a.z-b.z)**2;
    const flat=(a,b)=>(a.x-b.x)**2+(a.z-b.z)**2;
    const side=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
    const between=(a,b,t)=>v(a.x+t*(b.x-a.x),a.y+t*(b.y-a.y),a.z+t*(b.z-a.z));
    const fraction=(a,b,p)=>((b.x-a.x)*(p.x-a.x)+(b.z-a.z)*(p.z-a.z))/flat(a,b);
    const segment=(a,b,p)=>between(a,b,clamp(fraction(a,b,p)));
    const toLocal=(m,p)=>rotate(m.inverse,sub(p,m.position));
    const toWorld=(m,p)=>add(m.position,rotate(m.rotation,p));
    const writable=(f,t)=>!!(f.areaMask&t.mask);
    const accepts=(f,m)=>f.agentTypeID==null||f.agentTypeID===m.agentTypeID;
    const far=()=>v(Infinity,Infinity,Infinity);
    const miss=()=>({position:far(),normal:v(),distance:Infinity,hit:false,mask:0});
    const value=(r,normal=v(),hit=true,mask=r.cell.mask)=>({position:copy(r.point),normal,hit,mask,distance:r.distance});
    const fail=message=>{throw S.exception('NavMesh: '+message)};
    // Heights are grouped by polygon. Path searches and public topology
    // retain the coarse cells. Only projection needs this finer surface.
    function patches(data){
        if(!data?.length)return;
        if(data.length%10||data.length>1310720)fail('invalid height patches');
        const lookup=new Map();
        let patch;
        for(let k=0;k<data.length;k+=10){
            const id=data[k];
            if(!Number.isSafeInteger(id)||id<0)fail('invalid height owner');
            if(patch?.id!==id){
                if(lookup.has(id))fail('noncontiguous height patches');
                patch={id,data,start:k,end:k,lo:Infinity,hi:-Infinity};
                lookup.set(id,patch);
            }
            for(let j=k+1;j<k+10;j+=3){
                if(!Number.isFinite(data[j])||!Number.isFinite(data[j+1])||!Number.isFinite(data[j+2]))
                    fail('invalid height sample');
                if(data[j+1]<patch.lo)patch.lo=data[j+1];
                if(data[j+1]>patch.hi)patch.hi=data[j+1];
            }
            patch.end+=10;
        }
        return lookup;
    }
    function sampled(raw,a,b,c){
        const det=side(a,b,c);
        if(Math.abs(det)<small)return null;
        let lo=Math.min(a.y,b.y,c.y),hi=Math.max(a.y,b.y,c.y);
        function decode(s){
            if(!s)return;
            const data=S.adapter.bytes(s),n=data[0];
            if(!n||n>64||(n&(n-1))||data.length!==1+(n+1)*(n+2))fail('invalid baked height data');
            const values=new Int16Array((data.length-1)/2);
            let low=0,high=0;
            for(let i=0;i<values.length;i++){
                values[i]=data[2*i+1]|(data[2*i+2]<<8);
                if(values[i]<low)low=values[i];
                if(values[i]>high)high=values[i];
            }
            lo+=low*.001;
            hi+=high*.001;
            return {values,n};
        }
        const lower=decode(raw[0]),upper=decode(raw[1]);
        return {a,b,c,det,lower,upper,lo,hi};
    }
    // A triangular grid uses successively shorter rows. Barycentric
    // coordinates are those of the original face, also after carving.
    function elevation(patch,p,ground){
        const {a,b,c,det}=patch;
        const u=clamp(side(c,a,p)/det),w=clamp(side(a,b,p)/det,0,1-u);
        const y=a.y*(1-u-w)+b.y*u+c.y*w;
        const grid=ground?patch.upper:patch.lower;
        if(!grid)return v(p.x,y,p.z);
        const {values,n}=grid,x=u*n,z=w*n;
        let i=Math.floor(x),j=Math.floor(z);
        if(i+j>=n){if(i)i--;else j--}
        const k=(n+1)*j-j*(j-1)/2+i,d=k+n+1-j,r=x-i,s=z-j;
        const h=r+s<=1||i+j===n-1?values[k]*(1-r-s)+values[k+1]*r+values[d]*s:
            values[d+1]*(r+s-1)+values[k+1]*(1-s)+values[d]*(1-r);
        return v(p.x,y+h*.001,p.z);
    }
    function ground(sample){
        const patch=sample?.cell.detail;
        if(!patch?.upper)return sample?.point;
        return toWorld(sample.cell.mesh,elevation(patch,sample.local,true));
    }
    function surface(t,p){
        const patch=t.detail;
        if(!patch)return p;
        if(patch.det!==undefined)return elevation(patch,p,false);
        const a=patch.data;
        for(let i=patch.start;i<patch.end;i+=10){
            const ax=a[i+1],az=a[i+3],bx=a[i+4],bz=a[i+6],cx=a[i+7],cz=a[i+9];
            if(p.x<Math.min(ax,bx,cx)-eps||p.x>Math.max(ax,bx,cx)+eps||
               p.z<Math.min(az,bz,cz)-eps||p.z>Math.max(az,bz,cz)+eps)continue;
            const d=(bx-ax)*(cz-az)-(bz-az)*(cx-ax);
            if(Math.abs(d)<small)continue;
            const b=((p.x-ax)*(cz-az)-(p.z-az)*(cx-ax))/d;
            const c=((bx-ax)*(p.z-az)-(bz-az)*(p.x-ax))/d;
            if(b< -eps||c< -eps||b+c>1+eps)continue;
            return v(p.x,a[i+2]*(1-b-c)+a[i+5]*b+a[i+8]*c,p.z);
        }
        return p;
    }
    function closest(t,p){
        const {a,b,c}=t;
        const ab=side(a,b,p),bc=side(b,c,p),ca=side(c,a,p);
        if(ab<=eps&&bc<=eps&&ca<=eps)
            return surface(t,v(p.x,(bc*a.y+ca*b.y+ab*c.y)/t.det,p.z));
        let d=Infinity,answer;
        for(const e of t.edges){
            const q=segment(e.a,e.b,p),n=flat(q,p);
            if(n<d){d=n;answer=q}
        }
        return surface(t,answer);
    }
    // The bake emits repeated vertices. At a tile seam the two sides can
    // even subdivide the same edge differently. Match opposing spans by line
    // in the local plane and check both endpoint heights before joining.
    function lineKey(a,b){
        const length=Math.sqrt(flat(a,b));
        let x=(b.x-a.x)/length,z=(b.z-a.z)/length;
        if(x< -eps||Math.abs(x)<=eps&&z<0){x=-x;z=-z}
        const k=n=>Math.round(n*10000);
        return k(x)+'/'+k(z)+'/'+k(a.x*z-a.z*x);
    }
    function sew(rows,climb){
        for(const line of rows.values()){
            if(line.length<2)continue;
            const first=line[0],axis=Math.abs(first.b.x-first.a.x)>Math.abs(first.b.z-first.a.z)?'x':'z';
            for(const e of line){e.lo=Math.min(e.a[axis],e.b[axis]);e.hi=Math.max(e.a[axis],e.b[axis])}
            line.sort((a,b)=>a.lo-b.lo);
            for(let i=0;i<line.length;i++){
                const e=line[i];
                for(let j=i+1;j<line.length&&line[j].lo<e.hi-eps;j++){
                    const o=line[j];
                    if((e.b[axis]-e.a[axis])*(o.b[axis]-o.a[axis])>=0)continue;
                    let start=Math.max(e.lo,o.lo),end=Math.min(e.hi,o.hi);
                    if(end-start<=eps)continue;
                    if(e.a[axis]>e.b[axis]){const tmp=start;start=end;end=tmp}
                    const evalEdge=(edge,s)=>between(edge.a,edge.b,clamp((s-edge.a[axis])/(edge.b[axis]-edge.a[axis])));
                    const a=evalEdge(e,start),b=evalEdge(e,end),c=evalEdge(o,start),d=evalEdge(o,end);
                    if(Math.max(Math.abs(a.y-c.y),Math.abs(b.y-d.y))>climb+eps||flat(a,c)>small||flat(b,d)>small)continue;
                    e.open.push({a,b,to:o.cell});
                    o.open.push({a:d,b:c,to:e.cell});
                }
            }
        }
    }
    // A compact bounding volume hierarchy keeps small-radius queries local.
    function tree(items){
        if(!items.length)return null;
        const b={xmin:Infinity,zmin:Infinity,ymin:Infinity,xmax:-Infinity,zmax:-Infinity,ymax:-Infinity};
        for(const t of items)for(const p of [t.a,t.b,t.c]){
            if(p.x<b.xmin)b.xmin=p.x;if(p.x>b.xmax)b.xmax=p.x;
            if(p.y<b.ymin)b.ymin=p.y;if(p.y>b.ymax)b.ymax=p.y;
            if(p.z<b.zmin)b.zmin=p.z;if(p.z>b.zmax)b.zmax=p.z;
        }
        for(const t of items)if(t.detail){
            b.ymin=Math.min(b.ymin,t.detail.lo);
            b.ymax=Math.max(b.ymax,t.detail.hi);
        }
        if(items.length<=12)b.leaves=items;
        else{
            const k=b.xmax-b.xmin>b.zmax-b.zmin?'x':'z';
            items.sort((a,c)=>a.mid[k]-c.mid[k]);
            const split=items.length>>1;
            b.left=tree(items.slice(0,split));b.right=tree(items.slice(split));
        }
        return b;
    }
    function cell(mesh,a,b,c,area,lines,polygon=null,detail=null){
        let det=side(a,b,c);
        if(Math.abs(det)<small)return;
        if(det>0){const old=b;b=c;c=old;det=-det}
        const t={mesh,a,b,c,area,polygon,detail,ordinal:mesh.cells.length,mask:1<<area,det,edges:[],arcs:[],mid:scale(add(add(a,b),c),1/3)};
        mesh.cells.push(t);
        function edge(p,q){
            const entry={cell:t,a:p,b:q,normal:unit(v(q.z-p.z,0,p.x-q.x)),open:[]};
            const key=lineKey(p,q);
            if(!lines.has(key))lines.set(key,[]);
            lines.get(key).push(entry);
            t.edges.push(entry);
        }
        edge(a,b);edge(b,c);edge(c,a);
    }
    function build(mesh,raw,cut){
        const {indices,vertices,areas}=raw;
        if(!Array.isArray(vertices)||vertices.length%3||indices.length!==areas.length*3||areas.length>131072)
            fail('invalid bake arrays');
        // The conjugate is an inverse only for a unit quaternion. Do the
        // normalization in query precision before repeated local/world
        // projections, even when a Transform store rounds each component.
        mesh.rotation=M.qnorm(mesh.rotation);
        mesh.inverse=inv(mesh.rotation);mesh.cells=[];
        const points=[],lines=new Map(),heights=patches(raw.detail);
        for(let i=0;i<vertices.length;i+=3){
            const p=v(vertices[i],vertices[i+1],vertices[i+2]);
            if(!finite(p))fail('invalid vertex');
            points.push(p);
        }
        for(let i=0;i<areas.length;i++){
            const a=points[indices[3*i]],b=points[indices[3*i+1]],c=points[indices[3*i+2]];
            if(!a||!b||!c||!(areas[i]>=0&&areas[i]<32))fail('invalid triangle');
            const polygon=raw.polygons?.[i]??indices[3*i],sample=raw.heightSamples?.[i];
            const detail=sample?sampled(sample,a,b,c):heights?.get(polygon);
            if(cut)cut(a,b,c,(p,q,r)=>cell(mesh,p,q,r,areas[i],lines,null,detail));
            // Unity emits the triangles of each convex polygon as a fan.
            else cell(mesh,a,b,c,areas[i],lines,polygon,detail);
            if(mesh.cells.length>131072)fail('carving triangle budget exceeded');
        }
        sew(lines,mesh.settings.agentClimb);
        // Share one search state per connected, convex fan. Diagonals
        // present only in the renderer should never steer an agent.
        mesh.fans=[];
        let fan=null;
        for(const t of mesh.cells){
            if(t.polygon==null||!fan||fan[0].polygon!==t.polygon||fan[0].area!==t.area||
                !t.edges.some(e=>e.open.some(span=>span.to.fan===fan))){
                fan=[];
                mesh.fans.push(fan);
            }
            fan.push(t);
            t.fan=fan;
        }
        mesh.root=tree(mesh.cells.slice());
    }
    // With a specified radius SamplePosition uses a sphere. Path queries
    // use agent extents instead and project vertically onto the nearest cell.
    function closestPoint(meshes,p,f,radius,only){
        if(!finite(p)||radius<0||!f.areaMask)return null;
        let best=null,score=Infinity;
        for(const m of meshes){
            if(!m.root||only&&only!==m||!accepts(f,m))continue;
            const local=toLocal(m,p),extent=radius??m.settings.agentRadius,height=radius??m.settings.agentHeight;
            const dx=f.extents?.x??extent,dz=f.extents?.z??extent,dy=f.extents?.y??height;
            const stack=[m.root];
            while(stack.length){
                const b=stack.pop();
                if(local.x<b.xmin-dx-eps||local.x>b.xmax+dx+eps||
                    local.z<b.zmin-dz-eps||local.z>b.zmax+dz+eps||
                    local.y<b.ymin-dy-eps||local.y>b.ymax+dy+eps)continue;
                if(!b.leaves){stack.push(b.right,b.left);continue}
                for(const t of b.leaves){
                    if(!writable(f,t))continue;
                    const q=closest(t,local);
                    const dist=sq(local,q);
                    if(radius!==undefined?dist>radius*radius+small:
                        Math.abs(local.x-q.x)>dx+eps||Math.abs(local.z-q.z)>dz+eps||Math.abs(local.y-q.y)>dy+eps)continue;
                    // Exactly shared edges belong to the first authored
                    // polygon. A BVH split must not decide link ownership.
                    if(dist+small<score||best&&best.cell.mesh===m&&Math.abs(dist-score)<small&&t.ordinal<best.cell.ordinal){
                        best={cell:t,local:q,point:toWorld(m,q),distance:Math.sqrt(dist)};
                        score=dist;
                    }
                }
            }
        }
        return best;
    }
    function wallDistance(start,filter,range=Infinity,visit=null){
        if(!start)return miss();
        const p=start.local,mesh=start.cell.mesh,queue=[start.cell],seen=new Set(queue);
        let best=null,d=range*range;
        function wall(e,a,b){
            if(flat(a,b)<small)return;
            const q=segment(a,b,p),s=sq(q,p);
            if(s+small>=d)return;
            if(visit){visit(toWorld(mesh,a),toWorld(mesh,b));return}
            d=s;
            best={position:toWorld(mesh,q),normal:rotate(mesh.rotation,e.normal),mask:e.cell.mask,
                distance:Math.sqrt(d),hit:true};
        }
        for(let i=0;i<queue.length;i++){
            for(const e of queue[i].edges){
                if(flat(segment(e.a,e.b,p),p)>d+eps)continue;
                if(!e.open.length){wall(e,e.a,e.b);continue}
                let t=0;
                const spans=e.open.length>1?e.open.slice().sort((a,b)=>fraction(e.a,e.b,a.a)-fraction(e.a,e.b,b.a)):e.open;
                for(const span of spans){
                    if(!writable(filter,span.to))continue;
                    const lo=fraction(e.a,e.b,span.a),hi=fraction(e.a,e.b,span.b);
                    if(t<lo-eps)wall(e,between(e.a,e.b,t),span.a);
                    t=Math.max(t,hi);
                    if(!seen.has(span.to)){seen.add(span.to);queue.push(span.to)}
                }
                if(t<1-eps)wall(e,between(e.a,e.b,t),e.b);
            }
        }
        return best||miss();
    }

    // Intersect with the connected triangle corridor. A ray through an exact
    // vertex can cross several edges at the same distance. Explore all the
    // touching spans instead of stopping at the first closed edge.
    function cast(start,end,f,origin,arrival=null){
        if(!start||!finite(end))return miss();
        const m=start.cell.mesh,a=start.local,b=toLocal(m,end),queue=[start.cell],seen=new Set(queue);
        // Record costs or ancestry only for callers that request them.
        const trace=arrival?.trace;
        let wall=null,travel=-1;
        for(let k=0;k<queue.length;k++){
            const t=queue[k];
            let low=0,high=1,valid=true;
            for(const e of t.edges){
                // A projected endpoint can be a fraction of a micron
                // past a shared edge. Snap signed distances before taking
                // their ratio, or a short outward step gets a negative
                // interval and never reaches the neighboring polygon.
                let da=dot(sub(a,e.a),e.normal),db=dot(sub(b,e.a),e.normal);
                if(Math.abs(da)<=eps)da=0;
                if(Math.abs(db)<=eps)db=0;
                if(da<0&&db<0){valid=false;break}
                if(da< -eps)low=Math.max(low,da/(da-db));
                if(db< -eps)high=Math.min(high,da/(da-db));
            }
            if(!valid||high<low-eps)continue;
            if(trace)trace.push({t,low,high});
            if(high>=1-eps){
                const local=closest(t,b),point=toWorld(m,local);
                if(arrival)arrival.sample={cell:t,local,point,distance:0};
                return {position:point,normal:v(),distance:len(sub(origin,point)),hit:false,mask:t.mask};
            }
            const p=between(a,b,high);
            for(const e of t.edges){
                if(Math.abs(dot(sub(p,e.a),e.normal))>eps*4)continue;
                const u=fraction(e.a,e.b,p);
                if(u< -eps||u>1+eps)continue;
                let mask=0,open=false;
                for(const span of e.open){
                    const pos=fraction(span.a,span.b,p);
                    if(pos< -eps||pos>1+eps)continue;
                    if(!writable(f,span.to)){mask=span.to.mask;continue}
                    open=true;
                    if(!seen.has(span.to)){
                        seen.add(span.to);queue.push(span.to);
                        if(arrival?.parents)arrival.parents.set(span.to,{from:t,span});
                    }
                }
                if(open||high<travel||dot(sub(b,a),e.normal)>=0)continue;
                const point=toWorld(m,surface(t,between(e.a,e.b,clamp(u))));
                travel=high;
                wall={position:point,normal:rotate(m.rotation,e.normal),distance:len(sub(origin,point)),hit:true,mask};
            }
        }
        return wall||miss();
    }

    // Keep the agent on the connected face under its feet. The segment
    // between path corners may pass above or below a ramp at a tile seam.
    function advance(start,end,f){
        const t=start.cell,m=t.mesh,p=toLocal(m,end);
        if(side(t.a,t.b,p)<=eps&&side(t.b,t.c,p)<=eps&&side(t.c,t.a,p)<=eps){
            const local=closest(t,p);
            return {cell:t,local,point:toWorld(m,local),distance:0};
        }
        // A tiny move from a shared vertex can cross several diagonals.
        // Test the rest of the same convex polygon before casting edges.
        for(const face of t.fan)if(face!==t&&side(face.a,face.b,p)<=eps&&side(face.b,face.c,p)<=eps&&side(face.c,face.a,p)<=eps){
            const local=closest(face,p);
            return {cell:face,local,point:toWorld(m,local),distance:0};
        }
        const arrival={};
        cast(start,end,f,start.point,arrival);
        return arrival.sample;
    }

    // Min-heap for Dijkstra/A*. Records are immutable once queued. A stale
    // record costs only a map comparison when a cheaper route supersedes it.
    function push(heap,node){
        let i=heap.length;
        while(i>0){
            const parent=(i-1)>>1;
            if(heap[parent].rank<=node.rank)break;
            heap[i]=heap[parent];i=parent;
        }
        heap[i]=node;
    }
    function pop(heap){
        const n=heap[0],last=heap.pop();
        if(heap.length){
            let i=0;
            for(;;){
                let j=2*i+1;
                if(j>=heap.length)break;
                if(j+1<heap.length&&heap[j+1].rank<heap[j].rank)j++;
                if(last.rank<=heap[j].rank)break;
                heap[i]=heap[j];i=j;
            }
            heap[i]=last;
        }
        return n;
    }
    // Pull a taut path inside a portal corridor. Left and right are ordered
    // in XZ. Provide the index so callers can reconstruct collinear crossings.
    function pull(a,b,portals,append,fromLink=false){
        let point=a,left=a,right=a,li=0,ri=0;
        // A point on a tile edge can be assigned to either adjacent cell.
        // A portal containing the current apex imposes no angular bounds.
        let first=0,n=portals.length;
        const touches=(p,e)=>flat(segment(e.a,e.b,p),p)<small;
        // A landing on a tile seam starts from the link's selected
        // polygon. Preserve that first portal when leaving the link.
        while(!fromLink&&first<n&&touches(a,portals[first]))first++;
        while(n>first&&touches(b,portals[n-1]))n--;
        li=ri=first;
        for(let i=first;i<=n;i++){
            const l=i===n?b:portals[i].a,r=i===n?b:portals[i].b;
            if(side(point,right,r)>=-eps){
                if(flat(point,right)<small||side(point,left,r)<-eps){right=r;ri=i}
                else{
                    append(left,li);point=left;right=point;i=li;ri=li;continue;
                }
            }
            if(side(point,left,l)<=eps){
                if(flat(point,left)<small||side(point,right,l)>eps){left=l;li=i}
                else{
                    append(right,ri);point=right;left=point;i=ri;li=ri;
                }
            }
        }
        append(b,portals.length);
    }
    // A public NavMeshPath exposes corners. Keep the corresponding ordered
    // polygon portals privately so moving the start can expose a bend which
    // was collinear when the path was first pulled.
    const corridors=new WeakMap();
    // Wide links have two finite spans. Keep the polygon corridor so
    // retrieving an agent path from a new position can reveal later bends.
    const lanes=new WeakMap();
    // The funnel may touch adjacent tile vertices while following a
    // straight segment. A link endpoint, unlike a seam, is a required stop.
    function redundantCorner(a,b,p){
        const d=sub(p,a),length=dot(d,d);
        if(length<=small)return false;
        const u=dot(sub(b,a),d)/length;
        return u>=0&&u<=1&&sq(b,between(a,p,u))<=small;
    }
    function linked(path){
        const lane=lanes.get(path);
        if(!lane||!path.corners.length)return path.corners;
        if(lane.result)return lane.result;
        const {steps,cell}=lane;
        const m=cell.mesh,up=v(0,1),normal=rotate(m.rotation,up);
        const portals=[];
        const local=p=>toLocal(m,p);
        for(const {to,k}of steps){
            // A vertical connection or a change of ground plane needs
            // the separate, per-surface pulls computed by collect.
            if(dot(rotate(to.mesh.rotation,up),normal)<.99999)return path.corners;
            if(!k.link){portals.push({a:local(toWorld(to.mesh,k.a)),b:local(toWorld(to.mesh,k.b))});continue}
            if(!k.edge){
                for(const p of [k.startPos,k.endPos]){
                    const a=local(p);
                    portals.push({a,b:a,link:true});
                }
                continue;
            }
            const {entry,exit}=k.edge;
            const start=local(entry.center),end=local(exit.center);
            if(flat(start,end)<small)return path.corners;
            for(const s of [entry,exit]){
                const a=local(add(s.center,scale(s.axis,s.low))),b=local(add(s.center,scale(s.axis,s.high)));
                const sign=side(v(),sub(end,start),sub(a,b));
                portals.push(sign>=0?{a,b,link:true,span:s}:{a:b,b:a,link:true,span:s});
            }
        }
        let at=0;
        const result=[path.corners[0]];
        let lastLink=false;
        const addPoint=(p,link=false)=>{
            const w=toWorld(m,p),n=result.length;
            if(sq(result[n-1],w)<=small){lastLink=lastLink||link;return}
            if(n>1&&!lastLink&&redundantCorner(result[n-2],result[n-1],w))result[n-1]=w;
            else result.push(w);
            lastLink=link;
        };
        pull(local(path.corners[0]),local(path.corners[path.corners.length-1]),portals,(point,index)=>{
            for(;at<index;at++){
                const e=portals[at];
                if(!e.link)continue;
                addPoint(e.span?local(portalPoint(e.span,result[result.length-1],toWorld(m,point))):e.a,true);
            }
            at=index+1;
            addPoint(point,!!portals[index]?.link);
        });
        return lane.result=result;
    }
    function copyCorridor(from,to,start=null,used=0){
        if(corridors.has(from))corridors.set(to,corridors.get(from));
        const lane=lanes.get(from);
        if(!lane)return;
        let {steps,cell}=lane;
        let i=0;
        for(;i<steps.length;i++){
            const item=steps[i];
            if(item.k.link){
                if(!used)break;
                used--;
            }else if(!used&&(!start||start.fan===cell.fan))break;
            cell=item.to;
        }
        if(!used)lanes.set(to,{steps:steps.slice(i),cell});
    }
    // When a visibility shortcut replaces a bent path, keep the exact spans
    // crossed by the shortcut. A subsequent displacement must not put the
    // agent back on a corridor it has already left.
    function shorten(path,start,goal,f){
        const {cell,point}=start,parents=new Map(),arrival={parents};
        const hit=cast(start,goal,{...f,areaMask:cell.mask},point,arrival);
        if(hit.hit||!arrival.sample||sq(hit.position,goal)>1e-6)return false;
        const portals=[];
        for(let t=arrival.sample.cell;t!==cell;){
            const entry=parents.get(t);
            if(!entry)return false;
            if(t.fan!==entry.from.fan)portals.push(entry.span);
            t=entry.from;
        }
        corridors.set(path,{start:cell,portals:portals.reverse(),end:arrival.sample.local});
        path.corners=[copy(point),copy(goal)];
        path.areas=[cell.area,arrival.sample.cell.area];
        return true;
    }
    function rejoin(path,start,previous){
        const corridor=corridors.get(path),cell=start?.cell;
        if(!corridor||!cell||!cell.mesh.valid||cell.mesh!==corridor.start.mesh)return 0;
        const {start:root,portals,end}=corridor;
        const find=fan=>fan===root.fan?0:portals.findIndex(g=>g.to.fan===fan)+1||-1;
        const index=find(cell.fan);
        let gates;
        if(index>=0)gates=portals.slice(index);
        else{
            // A lateral Move can step into a neighbouring polygon. Reconnect
            // to the old corridor through the shared edge, without skipping a
            // cost boundary, turning a corner through a wall or jumping a gap.
            if(!previous||previous.cell.mesh!==cell.mesh)return 0;
            const via=find(previous.cell.fan);
            if(via<0)return 0;
            let best=null,dist=Infinity;
            for(const face of cell.fan)for(const e of face.edges)for(const s of e.open){
                if(s.to.fan!==previous.cell.fan)continue;
                const d=flat(segment(s.a,s.b,previous.local),previous.local);
                if(d<dist){dist=d;best=s}
            }
            if(!best)return 0;
            gates=[best,...portals.slice(via)];
        }
        const points=[copy(start.point)];
        pull(start.local,end,gates,p=>{
            const q=toWorld(cell.mesh,p),n=points.length;
            if(sq(q,points[n-1])<=small)return;
            if(n>=2&&flat(segment(points[n-2],q,points[n-1]),points[n-1])<small&&
               sq(segment(points[n-2],q,points[n-1]),points[n-1])<small)points.pop();
            points.push(q);
        });
        path.corners=points;
        path.areas=points.map((_,i)=>i&&gates.length?gates[gates.length-1].to.area:cell.area);
        corridors.set(path,{start:cell,portals:gates,end});
        return index<0?2:1;
    }
    function clear(path){
        corridors.delete(path);lanes.delete(path);
        path.corners=[];path.links=[];path.status=2;path.areas=[];path.mask=0;
    }
    function collect(path,target,end){
        const list=[];
        for(let node=end;node.prev;node=node.prev)list.push(node);
        list.reverse();
        const root=list.length?list[0].prev:end;
        let mesh=root.cell.mesh,current=root.p,parts=[],area=root.cell.area;
        const append=q=>{
            const p=toWorld(mesh,q);
            const i=path.corners.length;
            if(i&&sq(path.corners[i-1],p)<=small)return;
            if(i>1&&!path.links[i-2]&&!path.links[i-1]&&redundantCorner(path.corners[i-2],path.corners[i-1],p)){
                path.corners[i-1]=p;return;
            }
            path.corners.push(p);path.areas.push(area);
        };
        append(current);
        for(let i=0;i<list.length;i++){
            const step=list[i];
            let through=step.through;
            if(through.link){
                // The search chooses a corridor. Once the route is known,
                // steer through a wide link toward the next portal in
                // that corridor, not straight at a goal on another island.
                if(through.edge){
                    let toward=target.point;
                    for(let j=i+1;j<list.length;j++){
                        const next=list[j].through;
                        if(next.link){toward=next.startPos;break}
                    }
                    through=crossing(through.edge,toWorld(mesh,current),toward,toward!==target.point);
                }
                pull(current,through.a,parts,append,path.links.length>0);
                const index=path.corners.length-1;
                path.links[index]=through;
                parts=[];mesh=step.cell.mesh;current=through.b;
                path.areas[index]=through.link.area;
                area=step.cell.area;append(current);
            }else{
                parts.push(through);
                area=step.cell.area;
            }
        }
        const complete=end.cell.fan===target.cell.fan;
        const last=complete?target.local:closest(end.cell,toLocal(mesh,target.point));
        pull(current,last,parts,append,path.links.length>0);
        if(!path.links.some(Boolean))corridors.set(path,{start:root.cell,portals:parts,end:last});
        else lanes.set(path,{cell:root.cell,steps:list.map(n=>({to:n.cell,k:n.through}))});
        path.status=complete?0:1;
        return true;
    }
    // Synchronous queries exhaust the same search that agents can resume
    // on later frames. Each polygon or link consumes one iteration.
    function route(start,goal,f,path){
        const search=beginRoute(start,goal,f,path);
        return !!search&&search({left:Infinity});
    }
    function beginRoute(start,goal,f,path){
        clear(path);
        if(!start||!goal)return false;
        path.mask=f.areaMask;
        const heap=[],best=new Map();
        const cost=i=>Math.max(1,f.costs?.[i]??1);
        const heuristic=t=>t.mesh===goal.cell.mesh?goal.local:toLocal(t.mesh,goal.point);
        function visit(cell,p,g,prev,through){
            const old=best.get(cell.fan);
            if(old&&g>=old.g-eps)return;
            const remaining=Math.sqrt(sq(p,heuristic(cell)));
            const record={cell,p,g,prev,through,rank:g+.999*remaining};
            best.set(cell.fan,record);
            push(heap,record);
        }
        visit(start.cell,start.local,0,null,null);
        let nearest=null,d=Infinity;
        return budget=>{
            while(heap.length){
                if(budget.left<=0)return null;
                const t=pop(heap),cell=t.cell;
                if(best.get(t.gate||cell.fan)!==t)continue;
                budget.left--;
                if(t.gate){
                    const approach=t.exits[0].edge;
                    if(approach?.peers){
                        for(const exit of approach.peers){
                            if(exit.cell.fan===cell.fan||!writable(f,exit.cell))continue;
                            t.exits.push(crossing({link:t.gate,to:exit.cell,entry:approach.entry,exit}));
                        }
                    }
                    for(const arc of t.exits){
                        const rate=t.gate.costModifier>0?t.gate.costModifier:cost(t.gate.area);
                        const g=t.g+rate*len(sub(arc.endPos,t.entrance));
                        if(arc.to.fan===goal.cell.fan)
                            visit(arc.to,goal.local,g+cost(arc.to.area)*Math.sqrt(sq(arc.b,goal.local)),t.prev,arc);
                        else visit(arc.to,arc.b,g,t.prev,arc);
                    }
                    continue;
                }
                if(cell.fan===goal.cell.fan){
                    collect(path,goal,t);
                    // A polygon search can choose a longer corridor across
                    // seams on an open floor. Pull it straight only when a
                    // single minimum-cost area reaches the same endpoint.
                    const floor=start.cell;
                    if(path.corners.length>2&&!path.links.some(Boolean)&&
                       floor.mesh===cell.mesh&&floor.mask===cell.mask&&cost(floor.area)===1){
                        shorten(path,start,goal.point,f);
                    }
                    return true;
                }
                const destination=heuristic(cell);
                for(const piece of cell.fan){
                    const distance=sq(destination,closest(piece,destination));
                    if(distance<d-eps){d=distance;nearest=piece===cell?t:{...t,cell:piece}}
                }
                const rate=cost(cell.area);
                for(const piece of cell.fan)for(const edge of piece.edges)for(const span of edge.open){
                    const dest=span.to;
                    if(dest.fan===cell.fan||!writable(f,dest)||t.prev?.cell.fan===dest.fan)continue;
                    const p=between(span.a,span.b,.5);
                    let g=t.g+rate*Math.sqrt(sq(t.p,p));
                    if(dest.fan===goal.cell.fan){
                        g+=cost(dest.area)*Math.sqrt(sq(p,goal.local));
                        visit(dest,goal.local,g,t,span);
                    }else visit(dest,p,g,t,span);
                }
                for(const piece of cell.fan)for(const edge of piece.arcs){
                    const link=edge.link;
                    if(!link.active||!(f.areaMask&(1<<link.area))||!writable(f,edge.to))continue;
                    const arc=edge.entry?crossing(edge):edge;
                    // The link itself costs one search iteration. Preserve its
                    // first sampled entrance as the approach cost improves.
                    const old=best.get(link),reverse=!!edge.reverse;
                    if(old?.prev===t&&old.reverse===reverse){old.exits.push(arc);continue}
                    const entrance=old?.reverse===reverse?old.entrance:arc.startPos;
                    const g=t.g+rate*len(sub(toWorld(cell.mesh,t.p),entrance));
                    if(old&&g>=old.g-eps)continue;
                    // A link is a single search node. A bidirectional span can
                    // meet several islands on the same end. Defer those
                    // edges until the node expands, keeping memory linear.
                    const record={cell,gate:link,reverse,entrance,g,prev:t,exits:[arc],rank:g+.999*len(sub(entrance,goal.point))};
                    best.set(link,record);
                    push(heap,record);
                }
            }
            return !!nearest&&collect(path,goal,nearest);
        };
    }
    // A wide link connects two line segments. Clip each segment in the
    // receiving mesh's local plane. Gaps between islands remain gaps even
    // when the midpoint is over empty space or a disabled area.
    function spans(meshes,link,center,axis){
        const parts=[],half=link.width*.5;
        const low=add(center,scale(axis,-half)),high=add(center,scale(axis,half));
        for(const m of meshes){
            if(!m.root||link.agentTypeID!==m.agentTypeID)continue;
            const a=toLocal(m,low),b=toLocal(m,high),height=m.settings.agentHeight;
            const xmin=Math.min(a.x,b.x),xmax=Math.max(a.x,b.x),zmin=Math.min(a.z,b.z),zmax=Math.max(a.z,b.z);
            const ymin=Math.min(a.y,b.y)-height,ymax=Math.max(a.y,b.y)+height;
            const stack=[m.root];
            while(stack.length){
                const node=stack.pop();
                if(node.xmax<xmin-eps||node.xmin>xmax+eps||node.zmax<zmin-eps||node.zmin>zmax+eps||
                    node.ymax<ymin||node.ymin>ymax)continue;
                if(!node.leaves){stack.push(node.left,node.right);continue}
                for(const t of node.leaves){
                    let lo=0,hi=1;
                    for(const e of t.edges){
                        const d=dot(sub(a,e.a),e.normal),q=dot(sub(b,e.a),e.normal);
                        if(d< -eps&&q< -eps){lo=1;hi=0;break}
                        if(d< -eps)lo=Math.max(lo,d/(d-q));
                        if(q< -eps)hi=Math.min(hi,d/(d-q));
                    }
                    if(lo+eps>=hi)continue;
                    const mid=between(a,b,(lo+hi)*.5);
                    if(Math.abs(closest(t,mid).y-mid.y)>height+eps)continue;
                    parts.push({cell:t,center,axis,low:(lo-.5)*link.width,high:(hi-.5)*link.width});
                }
            }
        }
        // Each convex polygon is exported as a fan. A diagonal introduced
        // by triangulation must not artificially narrow a crossing.
        const ranges=new Map();
        for(const p of parts){
            const span=ranges.get(p.cell.fan);
            if(!span)ranges.set(p.cell.fan,p);
            else{span.low=Math.min(span.low,p.low);span.high=Math.max(span.high,p.high)}
        }
        // A wide link stores each projected portal on a byte grid.
        // Rounding follows the authored end, including reverse travel.
        // Keep exact grid lines stable through division by the span.
        const quantize=center===link.startPoint?Math.floor:Math.ceil;
        const split=u=>{
            const b=clamp(.5+u/link.width)*255,i=Math.round(b);
            return ((Math.abs(b-i)<1e-10?i:quantize(b))/255-.5)*link.width;
        };
        for(const s of ranges.values()){
            s.low=split(s.low);s.high=split(s.high);
        }
        return Array.from(ranges.values());
    }
    // Intersect the approach with a portal in world space. With no
    // direction, project the actor itself onto the permitted span.
    function portalPoint(s,start,end=start,extend=false){
        const delta=sub(end,start);
        const along=sub(delta,scale(s.axis,dot(delta,s.axis)));
        const fraction=dot(sub(s.center,start),along)/Math.max(small,dot(along,along));
        const t=extend?fraction:clamp(fraction);
        const u=dot(sub(between(start,end,t),s.center),s.axis);
        return add(s.center,scale(s.axis,clamp(u,s.low,s.high)));
    }
    function crossing(arc,from,goal,intermediate=false){
        const {entry:a,exit:b}=arc;
        const midpoint=s=>add(s.center,scale(s.axis,(s.low+s.high)*.5));
        const sameEnd=a.center===b.center;
        const p=from?portalPoint(a,sameEnd?midpoint(b):from,goal):midpoint(a);
        // Continue in the entry direction through the link. If the
        // approach hits an edge of a wide portal, clamp to its paired
        // exit rather than turning abruptly while airborne.
        const q=!from?midpoint(b):sameEnd?portalPoint(b,p):!intermediate||Math.abs(dot(sub(p,from),unit(sub(b.center,a.center))))<eps?
            portalPoint(b,p,goal):portalPoint(b,from,p,true);
        return {edge:arc,link:arc.link,to:arc.to,startPos:p,endPos:q,distance:len(sub(p,q)),
            a:toLocal(a.cell.mesh,p),b:toLocal(b.cell.mesh,q)};
    }
    function bind(meshes,link){
        if(!link.active)return;
        if(link.width>eps){
            const direction=M.cross(link.normal,sub(link.endPoint,link.startPoint));
            if(len(direction)>eps){
                const axis=unit(direction);
                const start=spans(meshes,link,link.startPoint,axis),end=spans(meshes,link,link.endPoint,axis);
                if(start.length*end.length>16384)fail('split the navigation link into smaller spans');
                for(const a of start)for(const b of end){
                    if(a.cell.fan===b.cell.fan)continue;
                    a.cell.arcs.push({link,to:b.cell,entry:a,exit:b,peers:link.bidirectional&&start.length>1?start:null});
                    if(link.bidirectional)b.cell.arcs.push({link,to:a.cell,entry:b,exit:a,reverse:true,peers:end.length>1?end:null});
                }
                return;
            }
        }
        const filter={agentTypeID:link.agentTypeID,areaMask:-1};
        const a=closestPoint(meshes,link.startPoint,filter),b=closestPoint(meshes,link.endPoint,filter);
        if(!a||!b||a.cell.fan===b.cell.fan)return;
        const distance=Math.sqrt(sq(a.point,b.point));
        function attach(start,end,reverse=false){
            start.cell.arcs.push({link,reverse,distance,a:start.local,b:end.local,to:end.cell,
                startPos:start.point,endPos:end.point});
        }
        attach(a,b);
        if(link.bidirectional)attach(b,a,true);
    }
    return {build,advance,push,pop,ground,closest,crossing,portalPoint,closestPoint,miss,value,wallDistance,cast,route,beginRoute,copyCorridor,linked,shorten,rejoin,clear,bind,finite,sq,flat,side,segment,toLocal,toWorld,between};
}
