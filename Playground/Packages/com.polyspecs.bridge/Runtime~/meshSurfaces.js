// Shared, immutable collision meshes exported by MeshCooker. The BVH never
// changes space, including when its parent is scaled or grabbed by both hands.
function polyMeshSurfaces(M,S,linePair){
    const {v,v2,add,sub,mul,div,len,scale,dot,cross,unit,inv,rotate,clamp}=M;
    const models=new Map(),axes=['x','y','z'],eps=1e-8;
    const at=(a,b,t)=>add(a,scale(b,t)),sq=a=>dot(a,a);
    function check(ok){if(!ok)throw Error('Invalid mesh collider data')}
    // The immutable triangle archive is a set of float32 streams. Retain
    // that precision without keeping an object for every point and box in
    // every level the player has visited. Runtime cooks and heightfields
    // have their own layouts. Convex shapes also need their hull vertices.
    function point(m,i){
        if(!m.xyz)return m.points[i];
        i*=3;
        return v(m.xyz[i],m.xyz[i+1],m.xyz[i+2]);
    }
    function cell(cells,i){
        if(!cells.boxes)return cells[i];
        if(!i&&cells.root)return cells.root;
        const k=i*6,b=cells.boxes,h=cells.links;
        return {lo:v(b[k],b[k+1],b[k+2]),hi:v(b[k+3],b[k+4],b[k+5]),start:h[i*2],n:h[i*2+1]};
    }
    function load(id){
        if(models.has(id))return models.get(id);
        const text=S.doc.collisionMeshes?.[id];
        check(Number.isInteger(id)&&id>=0);
        let b;
        if(typeof text==='string'||text instanceof Uint8Array){
            check(text.length<20000000);
            b=S.adapter.bytes(text);
        }else{
            check(S.doc.surfaceArchive===1&&typeof polySurfaceArchive==='function');
            b=polySurfaceArchive(text,S.doc,s=>S.adapter.bytes(s));
        }
        check(b.length>=20);
        const view=new DataView(b.buffer,b.byteOffset,b.byteLength);
        let cursor=0;
        function u16(){const n=view.getUint16(cursor,true);cursor+=2;return n}
        function u32(){const n=view.getUint32(cursor,true);cursor+=4;return n}
        function f32(){const n=view.getFloat32(cursor,true);cursor+=4;check(Math.abs(n)<1e8);return n}
        function vector(){return v(f32(),f32(),f32())}
        check(u32()===0x31534d50);
        const flags=u32(),size=u32(),count=u32(),length=u32(),convex=!!(flags&1),wide=!!(flags&8);
        const uvs=(flags&2?1:0)+(flags&4?1:0);
        check(flags<16&&size>=3&&size<=131072&&count>=1&&count<=131072&&length>=1&&length<=2*count);
        check(!convex||count<=2048);
        check(b.length===20+(12+8*uvs)*size+32*length+count*((wide?12:6)+(convex?0:4)));
        const xyz=convex?null:new Float32Array(size*3),points=convex?new Array(size):null;
        const cells=convex?new Array(length):{boxes:new Float32Array(length*6),links:new Uint32Array(length*2)};
        const indices=new Uint32Array(4*count),active=new Uint8Array(count);
        if(xyz)for(let i=0;i<xyz.length;i++)xyz[i]=f32();
        else for(let i=0;i<size;i++)points[i]=vector();
        function coords(){const a=new Float32Array(2*size);for(let i=0;i<a.length;i++)a[i]=f32();return a}
        const uv=flags&2?coords():null,uv2=flags&4?coords():null;
        for(let i=0;i<length;i++){
            const lo=vector(),hi=vector(),start=u32(),n=u32();
            check(lo.x<=hi.x&&lo.y<=hi.y&&lo.z<=hi.z&&(n?n<=8&&start+n<=count:start>i+1&&start<length));
            if(convex)cells[i]={lo,hi,start,n};
            else{
                const k=i*6,d=cells.boxes;
                d[k]=lo.x;d[k+1]=lo.y;d[k+2]=lo.z;d[k+3]=hi.x;d[k+4]=hi.y;d[k+5]=hi.z;
                cells.links[i*2]=start;cells.links[i*2+1]=n;
                if(!i)cells.root={lo,hi,start,n};
            }
        }
        // Reject cross-links between subtrees before any traversal.
        let end=0;
        function validate(i,depth){
            check(i<length&&depth<24);
            const n=convex?cells[i].n:cells.links[i*2+1],start=convex?cells[i].start:cells.links[i*2];
            if(n){check(start===end);end+=n;return i+1}
            check(validate(i+1,depth+1)===start);
            return validate(start,depth+1);
        }
        check(validate(0,0)===length&&end===count);
        const read=wide?u32:u16;
        for(let i=0;i<count*4;i+=4){
            for(let k=i;k<i+3;k++){const n=read();check(n<size);indices[k]=n}
            if(!convex){
                const tag=u32();check((tag&0xff8e0000)===0);
                active[i>>2]=tag>>>20;indices[i+3]=tag&0x1ffff;
            }
        }
        let interior=v();
        if(convex)for(const p of points)interior=add(interior,scale(p,1/points.length));
        const model={points,xyz,indices,cells,convex,uv,uv2,active,interior};
        models.set(id,model);return model;
    }
    function bind(shape,w){
        const model=shape.source.cooked||load(shape.source.surface);
        if(Math.min(Math.abs(w.s.x),Math.abs(w.s.y),Math.abs(w.s.z))<1e-9){shape.empty=true;return shape}
        const a=cell(model.cells,0),half=scale(mul(sub(a.hi,a.lo),w.s),.5);
        const mid=scale(add(a.hi,a.lo),.5);
        shape.half=v(Math.abs(half.x),Math.abs(half.y),Math.abs(half.z));
        shape.center=add(w.p,rotate(w.q,mul(mid,w.s)));
        const extent=key=>Math.abs(shape.axis[0][key]*half.x)+Math.abs(shape.axis[1][key]*half.y)+Math.abs(shape.axis[2][key]*half.z);
        shape.h=v(extent('x'),extent('y'),extent('z'));
        shape.min=sub(shape.center,shape.h);shape.max=add(shape.center,shape.h);
        shape.surface={model,w,inv:inv(w.q),parity:w.s.x*w.s.y*w.s.z<0?-1:1};
        return shape;
    }
    const local=(s,p)=>div(rotate(s.inv,sub(p,s.w.p)),s.w.s);
    const world=(s,p)=>add(s.w.p,rotate(s.w.q,mul(p,s.w.s)));
    function vertex(s,i){
        if(!s.positions)s.positions=new Map();
        if(!s.positions.has(i))s.positions.set(i,world(s,s.model.grid?s.model.point(i):point(s.model,i)));
        return s.positions.get(i);
    }
    function face(s,index){
        const k=s.model.grid?s.model.indicesFor(index):s.model.indices,i=s.model.grid?0:index*4;
        const a=vertex(s,k[i]),b=vertex(s,k[i+1]),c=vertex(s,k[i+2]);
        const n=cross(sub(b,a),sub(c,a)),d=len(n);
        return {a,b,c,normal:d>1e-16?scale(n,s.parity/d):v(),index};
    }
    // Möller-Trumbore. The transformed ray keeps its world length parameter.
    function intersect(o,d,a,b,c,back,max){
        const ab=sub(b,a),ac=sub(c,a),r=cross(d,ac),det=dot(ab,r);
        if(back?Math.abs(det)<1e-16:det<1e-16)return null;
        const t=sub(o,a),u=dot(r,t)/det;
        if(u< -eps||u>1+eps)return null;
        const q=cross(t,ab),v0=dot(d,q)/det;
        if(v0< -eps||u+v0>1+eps)return null;
        const distance=dot(ac,q)/det;
        if(distance< -eps||distance>max+eps)return null;
        const n=cross(ab,ac);
        return {distance:Math.max(0,distance),normal:n,barycentricCoordinate:v(1-u-v0,u,v0)};
    }
    function slab(cell,o,d,max){
        let near=0,far=max;
        for(let i=0;i<3;i++){
            const a=axes[i],l=cell.lo[a]-o[a],h=cell.hi[a]-o[a],step=d[a];
            if(Math.abs(step)<1e-14){if(l>eps||h< -eps)return Infinity;continue}
            const x=l/step,y=h/step;
            near=Math.max(near,Math.min(x,y));far=Math.min(far,Math.max(x,y));
            if(far+eps<near)return Infinity;
        }
        return near;
    }
    function ray(shape,o,d,max,faces=null,limit=1){
        const s=shape.surface,m=s.model,cells=m.cells,k=m.indices;
        const pos=local(s,o),dir=div(rotate(s.inv,d),s.w.s);
        // Unity heightfields are half-open at their positive X/Z borders.
        // A vertical ray at a seam belongs to the next tile.
        if(m.terrain&&(dir.x===0&&pos.x===m.extent.x||dir.z===0&&pos.z===m.extent.z))return null;
        const back=!m.convex&&!!S.doc.queriesHitBackfaces;
        let best=null,first=-1;
        function visit(i){
            const node=cell(cells,i);
            if(!node.n){
                const a=slab(cell(cells,i+1),pos,dir,max),b=slab(cell(cells,node.start),pos,dir,max);
                if(a>b){if(b<Infinity)visit(node.start);if(a<Infinity&&a<=max+eps)visit(i+1)}
                else{if(a<Infinity)visit(i+1);if(b<Infinity&&b<=max+eps)visit(node.start)}
                return;
            }
            for(let n=node.start*4;n<(node.start+node.n)*4;n+=4){
                const hit=intersect(pos,dir,point(m,k[n]),point(m,k[n+1]),point(m,k[n+2]),back,max);
                if(!hit||hit.distance<=1e-9)continue;
                if(faces){
                    // Keep at most the requested number of mesh faces. The
                    // binary heap's root is the farthest retained hit.
                    const item={hit,slot:n};
                    if(faces.length<limit){
                        let i=faces.length;
                        while(i&&farther(item,faces[(i-1)>>1])){
                            faces[i]=faces[(i-1)>>1];i=(i-1)>>1;
                        }
                        faces[i]=item;
                    }else if(farther(faces[0],item)){
                        let i=0;
                        while(2*i+1<limit){
                            let j=i*2+1;
                            if(j+1<limit&&farther(faces[j+1],faces[j]))j++;
                            if(!farther(faces[j],item))break;
                            faces[i]=faces[j];i=j;
                        }
                        faces[i]=item;
                    }
                    if(faces.length===limit)max=faces[0].hit.distance;
                    continue;
                }
                if(best&&hit.distance>=max-1e-10&&(hit.distance>max+1e-10||k[n+3]>=k[first+3]))continue;
                max=hit.distance;best=hit;first=n;
            }
        }
        if(m.grid){
            m.walk(cell=>slab(cell,pos,dir,max),()=>max+eps,index=>{
                const [a,b,c]=m.indicesFor(index);
                const hit=intersect(pos,dir,m.point(a),m.point(b),m.point(c),back,max);
                if(!hit||hit.distance<=1e-9)return;
                if(best&&hit.distance>=max-1e-10&&(hit.distance>max+1e-10||index>=first))return;
                max=hit.distance;best=hit;first=index;
            });
        }else if(slab(cell(cells,0),pos,dir,max)<Infinity)visit(0);
        function farther(a,b){
            const d=a.hit.distance-b.hit.distance;
            return d>1e-10||Math.abs(d)<=1e-10&&k[a.slot+3]>k[b.slot+3];
        }
        if(faces){
            for(let i=0;i<faces.length;i++)faces[i]=finish(faces[i].hit,faces[i].slot);
            return null;
        }
        if(!best)return null;
        return finish(best,first);
        function finish(best,first){
            const n=rotate(s.w.q,div(best.normal,s.w.s));
            best.normal=scale(n,1/len(n));
            best.triangleIndex=m.convex||m.terrain?-1:k[first+3];
            const b=best.barycentricCoordinate;
            if(m.terrain){
                const p=add(pos,scale(dir,best.distance)),hi=m.extent;
                best.textureCoord=v2(p.x/hi.x,p.z/hi.z);
                best.textureCoord2=v2(best.textureCoord.x,best.textureCoord.y);
                best.barycentricCoordinate=((m.grid?first:k[first+3])&1)||b.x===1?v(b.z,b.x,b.y):v(b.y,b.z,b.x);
                return best;
            }
            if(m.convex){best.barycentricCoordinate=v(1);return best}
            // Unity reports the cooked face's winding. A mirrored mesh swaps
            // the final two vertices, including for a later barycentric write.
            if(s.parity<0)best.barycentricCoordinate=v(b.x,b.z,b.y);
            return meshHit(s,first,best);
        }
    }
    function meshHit(s,first,hit){
        const m=s.model,k=m.indices;
        hit.triangleIndex=k[first+3];
        const i=k[first]*2,j=k[first+(s.parity<0?2:1)]*2,h=k[first+(s.parity<0?1:2)]*2;
        hit.uvAt=(weights,second)=>{
            // Baked triangles survive Mesh.UploadMeshData(true), but CPU
            // texture coordinates are no longer available to RaycastHit.
            if(m.sourceMesh&&(!m.sourceMesh.readable||m.sourceMesh.$dead))return v2();
            const uv=second?m.uv2||m.uv:m.uv;
            if(!uv)return v2();
            const coord=n=>uv[i+n]*weights.x+uv[j+n]*weights.y+uv[h+n]*weights.z;
            return v2(coord(0),coord(1));
        };
        hit.textureCoord=hit.uvAt(hit.barycentricCoordinate,false);
        hit.textureCoord2=hit.uvAt(hit.barycentricCoordinate,true);
        return hit;
    }
    // Voronoi regions of a nondegenerate triangle, including its boundary.
    function closestTriangle(p,{a,b,c}){
        const ab=sub(b,a),ac=sub(c,a),ap=sub(p,a);
        const d1=dot(ab,ap),d2=dot(ac,ap);
        if(d1<=0&&d2<=0)return a;
        const bp=sub(p,b),d3=dot(ab,bp),d4=dot(ac,bp);
        if(d3>=0&&d4<=d3)return b;
        const vc=d1*d4-d3*d2;
        if(vc<=0&&d1>=0&&d3<=0)return at(a,ab,d1/(d1-d3));
        const cp=sub(p,c),d5=dot(ab,cp),d6=dot(ac,cp);
        if(d6>=0&&d5<=d6)return c;
        const vb=d5*d2-d1*d6;
        if(vb<=0&&d2>=0&&d6<=0)return at(a,ac,d2/(d2-d6));
        const va=d3*d6-d5*d4;
        if(va<=0&&d4>=d3&&d5>=d6)return at(b,sub(c,b),(d4-d3)/((d4-d3)+(d5-d6)));
        const r=1/(va+vb+vc);
        return at(at(a,ab,vb*r),ac,vc*r);
    }
    function distanceToCell(bounds,cell){
        let d=0;
        for(const k of axes){
            const x=Math.max(0,bounds.min[k]-cell.hi[k],cell.lo[k]-bounds.max[k])*bounds.scale[k];
            d+=x*x;
        }
        return d;
    }
    function range(s,a,b){
        a=local(s,a);b=local(s,b);
        return {scale:s.w.s,min:v(Math.min(a.x,b.x),Math.min(a.y,b.y),Math.min(a.z,b.z)),
            max:v(Math.max(a.x,b.x),Math.max(a.y,b.y),Math.max(a.z,b.z))};
    }
    function nearest(shape,a,b,front=undefined,triangle=null){
        const s=shape.surface,cells=s.model.cells,segment=sq(sub(b,a))>1e-16;
        const bounds=range(s,a,b);
        let distance=front===undefined?Infinity:(front+eps)**2,result;
        function consider(f,x,y){
            if(front!==undefined&&dot(sub(x,f.a),f.normal)< -eps)return;
            const d=sq(sub(x,y));
            if(d<distance){distance=d;result={f,x,y}}
        }
        function visit(i){
            const node=triangle?{n:1,start:0}:cell(cells,i);
            if(!node.n){
                const l=distanceToCell(bounds,cell(cells,i+1)),r=distanceToCell(bounds,cell(cells,node.start));
                if(l<r){if(l<distance)visit(i+1);if(r<distance)visit(node.start)}
                else{if(r<distance)visit(node.start);if(l<distance)visit(i+1)}
                return;
            }
            for(let n=node.start;n<node.start+node.n&&distance>0;n++)check(n);
        }
        function check(n){
            if(distance<=0)return;
            const f=triangle||face(s,n);
            consider(f,a,closestTriangle(a,f));
            if(!segment)return;
            consider(f,b,closestTriangle(b,f));
            const hit=intersect(a,sub(b,a),f.a,f.b,f.c,true,1);
            if(hit){
                const p=at(a,sub(b,a),hit.distance);
                consider(f,p,p);return;
            }
            const line={a,b};
            for(const pair of [{a:f.a,b:f.b},{a:f.b,b:f.c},{a:f.c,b:f.a}])consider(f,...linePair(line,pair));
        }
        if(s.model.grid&&!triangle)s.model.walk(cell=>distanceToCell(bounds,cell),()=>distance,check);
        else visit(0);
        if(!result)return null;
        const {f,x,y}=result;
        result.distance=Math.sqrt(distance);
        // At a sharp edge the closest face normal alone can classify an
        // exterior point as inside. The mean hull vertex lies strictly in
        // the interior and identifies the correct side of the support plane.
        result.inside=!!s.model.convex&&dot(sub(x,y),sub(y,world(s,s.model.interior)))<0;
        return result;
    }
    function closest(shape,p){
        const pair=nearest(shape,p,p);
        return pair.inside?p:pair.y;
    }
    function clearance(round,shape,front,triangle){
        const pair=nearest(shape,round.a,round.b,front,triangle);
        if(!pair)return null;
        const {f,x,y,distance}=pair;
        if(shape.surface.model.convex&&(pair.inside||distance<eps)){
            // A point on the segment can be inside the hull. Measure the
            // translation required to move the entire capsule past a face.
            let best=null;
            for(const t of polyhedron(shape).faces){
                const a=dot(sub(round.a,t.a),t.normal),b=dot(sub(round.b,t.a),t.normal),h=Math.min(a,b);
                if(!best||h>best.distance)best={normal:t.normal,distance:h,point:at(a<b?round.a:round.b,t.normal,-h)};
            }
            best.distance-=round.r;return best;
        }
        const normal=distance>eps?scale(sub(x,y),1/distance):f.normal;
        return {distance:distance-round.r,normal,point:y,face:f};
    }

    // Convex feature lists are reused until the transform changes. Edges
    // internal to a planar face do not contribute a separating direction.
    function polyhedron(shape){
        if(shape.hull)return shape.hull;
        if(!shape.surface)return shape.hull={box:shape,faces:shape.axis.map(normal=>({normal})),edges:shape.axis.map(dir=>({dir}))};
        const s=shape.surface,k=s.model.indices,vertices=[],faces=[],edges=[],seen=new Map();
        for(let i=0;i<s.model.points.length;i++)vertices.push(vertex(s,i));
        for(let i=0;i<k.length;i+=4){
            const tri=face(s,i/4);
            faces.push(tri);
            for(let j=0;j<3;j++){
                const a=k[i+j],b=k[i+(j+1)%3],key=Math.min(a,b)*131072+Math.max(a,b);
                if(!seen.has(key)){seen.set(key,tri.normal);continue}
                const u=seen.get(key),w=tri.normal,t=dot(u,w);
                if(t<.99999999)edges.push({dir:unit(sub(vertices[a],vertices[b])),u,w,t});
            }
        }
        return shape.hull={faces,edges,vertices};
    }
    function projection(body,n){
        const box=body.box;
        if(box){
            const h=box.half;
            const extent=Math.abs(dot(box.axis[0],n))*h.x+Math.abs(dot(box.axis[1],n))*h.y+Math.abs(dot(box.axis[2],n))*h.z;
            const c=dot(box.center,n);return [c-extent,c+extent];
        }
        let min=Infinity,max=-Infinity;
        for(const p of body.vertices){const t=dot(p,n);if(t<min)min=t;if(t>max)max=t}
        return [min,max];
    }
    function cone(edge,n){
        if(!edge.u)return 0;
        const a=dot(n,edge.u),b=dot(n,edge.w);
        const u=a-b*edge.t,w=b-a*edge.t;
        if(u>=-eps&&w>=-eps)return 1;
        if(u<=eps&&w<=eps)return -1;
        return 2;
    }
    function separate(a,b,padding,center){
        let penetration=Infinity,normal=null;
        function test(n){
            const [l,r]=projection(a,n),[p,q]=projection(b,n);
            const d=q-l,e=r-p;
            if(d< -eps-padding||e< -eps-padding)return false;
            if(d<penetration){normal=n;penetration=d}
            if(e<penetration){normal=scale(n,-1);penetration=e}
            return true;
        }
        for(const f of b.faces)if(!test(f.normal))return null;
        for(const f of a.faces)if(!test(f.normal))return null;
        for(const x of a.edges)for(const y of b.edges){
            const d=cross(x.dir,y.dir),length=len(d);
            if(length<eps)continue;
            const n=scale(d,1/length);
            const i=cone(x,n),j=cone(y,n);
            if(i===2||j===2||i&&i===j)continue;
            if(!test(n))return null;
        }
        if(!normal)return null;
        let point;
        if(b.faces.length===1)point=closestTriangle(center,b.faces[0]);
        else{
            const t=projection(b,normal)[1];
            point=at(center,normal,t-dot(center,normal));
        }
        return {normal,penetration:Math.max(0,penetration),point};
    }
    function triangleBody(f){
        const {a,b,c}=f;
        return {vertices:[a,b,c],faces:[f],edges:[{dir:unit(sub(b,a))},{dir:unit(sub(c,b))},{dir:unit(sub(a,c))}]};
    }
    // Visit triangles under the world AABB. The inverse image of an AABB
    // under a rotated, nonuniform scale is not axis aligned.
    function visitNear(shape,box,padding,visit){
        const s=shape.surface,cells=s.model.cells,m=local(s,box.center),h=box.h;
        function extent(i){
            const a=shape.axis[i];
            return (Math.abs(a.x)*h.x+Math.abs(a.y)*h.y+Math.abs(a.z)*h.z+padding)/Math.abs(s.w.s[axes[i]]);
        }
        const r=v(extent(0),extent(1),extent(2)),lo=sub(m,r),hi=add(m,r);
        function scan(i){
            const c=cell(cells,i);
            if(lo.x>c.hi.x||hi.x<c.lo.x||lo.y>c.hi.y||hi.y<c.lo.y||lo.z>c.hi.z||hi.z<c.lo.z)return;
            if(!c.n){scan(i+1);scan(c.start);return}
            for(let j=c.start;j<c.start+c.n;j++)visit(face(s,j));
        }
        if(s.model.grid){
            s.model.walk(c=>lo.x>c.hi.x||hi.x<c.lo.x||lo.y>c.hi.y||hi.y<c.lo.y||lo.z>c.hi.z||hi.z<c.lo.z?Infinity:0,
                ()=>0,j=>visit(face(s,j)));
        }else scan(0);
    }
    function contact(a,b,padding,oneSided=false){
        if(a.empty||b.empty)return null;
        const flip=a.surface&&(!b.surface||!a.surface.model.convex&&b.surface.model.convex);
        const mesh=flip?a:b,other=flip?b:a;
        let result=null;
        if(other.round){
            const c=clearance(other,mesh,oneSided&&!mesh.surface.model.convex?other.r+padding:undefined);
            if(!c||c.distance>eps+padding)return null;
            result={normal:c.normal,point:c.point,penetration:Math.max(0,-c.distance)};
        }else if(mesh.surface.model.convex){
            result=separate(polyhedron(other),polyhedron(mesh),padding,other.center);
        }else if(!other.surface||other.surface.model.convex){
            const first=polyhedron(other);
            visitNear(mesh,other,padding+eps,f=>{
                if(oneSided&&dot(f.normal,sub(other.center,f.a))< -eps)return;
                const t=separate(first,triangleBody(f),padding,other.center);
                if(t&&(!result||t.penetration>result.penetration))result=t;
            });
        }
        if(result&&flip)result.normal=scale(result.normal,-1);
        return result;
    }

    // SAT already established an overlap. For the explicit penetration
    // vector, rank the facing planes first, then exposed boundary edges.
    // Keep face ownership separate from nearest-point classification.
    function incident(box,f,mask){
        const t=box.axis,half=box.half;
        const tri=[f.a,f.b,f.c];
        const toCenter=sub(box.center,scale(add(add(f.a,f.b),f.c),1/3));
        const radius=t.map((_,i)=>half[axes[i]]);
        const coords=t.map(d=>dot(d,toCenter));
        const eligible=coords.map((k,i)=>Math.abs(k)>=radius[i]);
        const inside=eligible.every(b=>!b);
        let depth=Infinity,normal=f.normal,first=0;
        function test(axis,index){
            let lo=Infinity,hi=-Infinity;
            for(const p of tri){
                const x=dot(axis,sub(p,box.center));lo=Math.min(lo,x);hi=Math.max(hi,x);
            }
            let r=0;
            for(let i=0;i<3;i++)r+=Math.abs(dot(t[i],axis))*radius[i];
            const d=r+Math.min(hi,-lo);
            if(d<depth+(index===3 ? .0001 : 0)){
                depth=d;normal=axis;first=index;
            }
        }
        for(let i=0;i<3;i++)if(inside||eligible[i])test(t[i],i);
        const axis=t[first],sign=coords[first]>0?1:-1,bound=radius[first];
        test(f.normal,3);
        if(!inside&&mask){
            // Only consider edges that can reach the facing plane.
            const behind=p=>sign*dot(axis,sub(p,box.center))>=-bound;
            const height=dot(f.normal,sub(box.center,f.a));
            const projected=t.map((d,i)=>dot(d,f.normal)*radius[i]);
            function hidden(k){
                for(let i=0;i<3;i++)if(i!==k&&eligible[i]){
                    const j=3-k-i;
                    if(height-Math.sign(coords[i])*projected[i]<=Math.abs(projected[j])+Math.abs(projected[k])+1e-7)return false;
                }
                return true;
            }
            for(let i=0;i<3;i++){
                if(!(mask&(1<<i)))continue;
                const a=tri[i],b=tri[(i+1)%3];
                if(!behind(a)&&!behind(b))continue;
                const edge=sub(a,b);
                for(let k=0;k<3;k++){
                    if(hidden(k))continue;
                    const n=cross(t[k],edge);
                    if(sq(n)>1e-14)test(unit(n),4);
                }
            }
        }
        // An edge separates the bodies but the contact manifold lies on
        // an incident face. Clip along the better aligned face normal.
        if(dot(normal,toCenter)<0)normal=scale(normal,-1);
        let direction=f.normal,alignment=Math.abs(dot(normal,f.normal));
        for(const axis of t){
            const cosine=dot(normal,axis);
            if(Math.abs(cosine)>alignment){
                alignment=Math.abs(cosine);
                direction=scale(axis,Math.sign(cosine));
            }
        }
        return {direction,face:first===3};
    }

    // Project the triangle along the contact axis and clip to the incident
    // box face. A surface spanning one corner should only move that corner.
    function clipDepth(box,f,n){
        const t=box.axis,h=box.half;
        let major=0;
        for(let k=1;k<3;k++)if(Math.abs(dot(t[k],n))>Math.abs(dot(t[major],n)))major=k;
        const i=(major+1)%3,j=(major+2)%3;
        const ref=t[major],sign=Math.sign(dot(ref,n)),c=dot(ref,n);
        let polygon=[f.a,f.b,f.c].map(p=>{
            const r=sub(p,box.center),d=(dot(ref,r)+h[axes[major]]*sign)/c;
            return {p:at(r,n,-d),d};
        });
        function clip(k,s){
            const points=[],plane=scale(t[k],s),limit=h[axes[k]];
            let a=polygon[polygon.length-1];
            if(!a)return;
            let x=dot(plane,a.p)-limit;
            for(const b of polygon){
                const y=dot(plane,b.p)-limit;
                if((x>0)!==(y>0)){
                    const u=x/(x-y);
                    points.push({p:at(a.p,sub(b.p,a.p),u),d:a.d+(b.d-a.d)*u});
                }
                if(y<=0)points.push(b);
                a=b;x=y;
            }
            polygon=points;
        }
        clip(i,1);clip(i,-1);clip(j,1);clip(j,-1);
        let d=0;for(const p of polygon)d=Math.max(d,p.d);
        return d;
    }
    // Legacy PhysX chooses a plane in unscaled model space for an embedded
    // sphere. Unity 6.7 measures depth on the transformed convex hull.
    function penetration(a,b){
        const flip=!!a.surface&&!b.surface;
        const mesh=flip?a:b,other=flip?b:a;
        if(!mesh.surface)return null;
        const s=mesh.surface;
        if(s.model.convex){
            const hit=contact(a,b,0,true);
            if(S.doc.physicsVersion>=67||!hit||!other.source.sphere||hit.penetration<other.r)return hit;
            const p=rotate(s.inv,sub(other.center,s.w.p));
            let best=-Infinity,dir;
            for(const t of polyhedron(mesh).faces){
                const n=unit(mul(rotate(s.inv,t.normal),s.w.s));
                const d=dot(n,sub(p,s.model.points[s.model.indices[t.index*4]]));
                if(d>best){best=d;dir=n}
            }
            return {penetration:Math.max(0,other.r-best),normal:scale(rotate(s.w.q,dir),flip?-1:1)};
        }

        if(other.span||other.surface)return contact(a,b,0,true);
        const surfaceIds=s.model.indices,contacts=[],owners=new Set(),poly=other.round?null:polyhedron(other);
        function remember(f,axis,depth,onPlane){
            const i=4*f.index;
            const ids=s.model.grid?s.model.indicesFor(f.index):[surfaceIds[i],surfaceIds[i+1],surfaceIds[i+2]];
            const xyz=s.parity<0?[f.a,f.c,f.b]:[f.a,f.b,f.c];
            const point=closestTriangle(other.center,f);
            let feature=null;
            if(!onPlane){
                const corner=xyz.findIndex(x=>sq(sub(point,x))<1e-14);
                if(corner>=0)feature=ids[corner];
                else for(let j=0;j<3;j++){
                    const k=(j+1)%3;
                    if(sq(cross(sub(point,xyz[j]),sub(xyz[k],xyz[j])))<1e-15){feature=edge(ids[j],ids[k]);break}
                }
            }
            contacts.push({ids,axis,depth,feature,onPlane});
        }
        function edge(a,b){return 33554432+Math.min(a,b)*33554432+Math.max(a,b)}
        visitNear(mesh,other,eps,f=>{
            if(dot(f.normal,sub(other.center,f.a))< -eps)return;
            if(poly){
                const body=triangleBody(f);
                if(!separate(poly,body,0,other.center))return;
                const active=s.model.grid?s.model.mask(f.index):s.model.active[f.index];
                const mask=s.parity<0?((active&1)<<2)|(active&2)|(active>>2):active;
                const hit=incident(other,f,mask);
                const depth=clipDepth(other,f,hit.direction);
                if(depth>=eps)remember(f,hit.direction,depth,hit.face);
            }else{
                const delta=sub(other.center,closestTriangle(other.center,f)),d=len(delta);
                if(d<other.r){
                    const n=d>eps?scale(delta,1/d):f.normal;
                    remember(f,n,other.r-d,dot(n,f.normal)>.999999);
                }
            }
        });
        if(!contacts.length)return contact(a,b,0,true);
        const lo=v(),hi=v();
        // Adjacent faces own their shared features. An edge already covered
        // by a face contact cannot add another sideways displacement.
        contacts.sort((x,y)=>Number(poly?y.onPlane:y.feature===null)-Number(poly?x.onPlane:x.feature===null)||y.depth-x.depth);
        for(const c of contacts){
            const covered=c.feature!==null&&owners.has(c.feature);
            if(c.onPlane||!poly)for(let i=0;i<3;i++){
                owners.add(c.ids[i]);owners.add(edge(c.ids[i],c.ids[(i+1)%3]));
            }
            if(covered)continue;
            const vector=scale(c.axis,c.depth);
            for(const k of axes){
                if(vector[k]>hi[k])hi[k]=vector[k];
                if(vector[k]<lo[k])lo[k]=vector[k];
            }
        }
        const delta=v();
        for(const k of axes)delta[k]=(hi[k]+lo[k])/(hi[k]&&lo[k]?2:1);
        const depth=len(delta);
        return depth<1e-5?contact(a,b,0,true):{penetration:depth,normal:scale(delta,(flip?-1:1)/depth)};
    }
    return {bind,ray,meshHit,closest,clearance,contact,penetration,polyhedron,triangleBody,visitNear,projection,closestTriangle};
}
