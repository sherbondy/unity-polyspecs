// Composites retain a single contact identity across geometry changes.
// Keep bindings separate from the serializable shapes so prefab clones
// cannot write into the originals, even when several maps share a body.
function polyComposites(M,S){
    const bodies=new Map(),owners=new WeakMap(),snapshots=new WeakMap();
    const {v,rotate,sub,inv}=M;
    function link(n,remap){
        for(const c of n.shapes){
            if(c.bodyPaths)register(c);
            if(!c.compositeId)continue;
            c.compositeId=remap?.[c.compositeId]||c.compositeId;
            const body=S.map[c.compositeId]?.shapes?.find(x=>x.bodyPaths);
            if(!body)continue;
            owners.set(c,body);
            register(body).members.add(c);
            save(c);
        }
    }
    function register(c){
        let row=bodies.get(c);
        if(!row){
            const w=S.world(c.component.$node);
            bodies.set(c,row={members:new Set(),dirty:false,pose:w,basis:linear(c.component.$node,w)});
        }
        return row;
    }
    // Measure the linear transform in the body's own rotating frame.
    // A parent scaled (x,x,z) looks nonuniform in 3D, but a planar turn
    // leaves every vertex in the same place relative to this body. A
    // real shear can change contact points even if lossyScale is unchanged.
    const axes=[v(1,0,0),v(0,1,0),v(0,0,1)];
    function linear(root,w){
        const parent=S.map[root.parent];
        if(!parent||!S.world(parent).nonuniform)return null;
        const inverse=inv(w.q),out=[];
        for(const axis of axes){
            const p=rotate(inverse,S.project(root,axis,false,true));
            out.push(p.x,p.y);
        }
        return out;
    }
    function distorted(a,b){
        if(!a||!b)return a!==b;
        for(let i=0;i<6;i++)if(Math.abs(a[i]-b[i])>1e-10*Math.max(1,Math.abs(a[i]),Math.abs(b[i])))return true;
        return false;
    }
    // Geometry lives in the rigid body's coordinates. Moving the body changes
    // every descendant world matrix without changing a single contact vertex.
    // Keep exact local channels, including intermediate transforms that can
    // be edited in place by an animation or replaced by a reparent.
    function localPath(n,root){
        const values=[];
        for(;n&&n!==root;n=S.map[n.parent]){
            const {p,q,s}=n;
            values.push(n,p.x,p.y,p.z,q.x,q.y,q.z,q.w,s.x,s.y,s.z);
        }
        return n===root?values:null;
    }
    function moved(n,root,snapshot,bodyMoved){
        const w=S.world(n),a=snapshot.local;
        if(!a)return bodyMoved||snapshot.world!==w;
        if(snapshot.world===w)return false;
        let i=0;
        for(;n&&n!==root;n=S.map[n.parent]){
            const {p,q,s}=n;
            if(a[i++]!==n||a[i++]!==p.x||a[i++]!==p.y||a[i++]!==p.z||
               a[i++]!==q.x||a[i++]!==q.y||a[i++]!==q.z||a[i++]!==q.w||
               a[i++]!==s.x||a[i++]!==s.y||a[i++]!==s.z)return true;
        }
        if(n!==root||i!==a.length)return true;
        snapshot.world=w;
        return false;
    }
    function save(c){
        const n=c.component.$node,root=owners.get(c).component.$node;
        snapshots.set(c,{world:S.world(n),local:localPath(n,root),active:S.active(n),enabled:c.enabled,paths:c.paths,pieces:c.pieces,
            sx:c.size.x,sy:c.size.y,cx:c.center.x,cy:c.center.y,axis:c.capsule});
    }
    function remove(c,refresh=true){
        const own=bodies.get(c);
        if(own){
            for(const member of own.members){
                member.merged=false;
                member.compositeId=0;
                owners.delete(member);snapshots.delete(member);
            }
            bodies.delete(c);
        }
        const body=owners.get(c),row=bodies.get(body);
        if(row){
            row.members.delete(c);
            if(c.merged){
                row.dirty=true;
                if(refresh)changed(body);
            }
        }
        owners.delete(c);snapshots.delete(c);
    }
    function detach(n){
        for(const c of n.shapes)remove(c,false);
    }
    function members(row){
        return Array.from(row.members).filter(c=>c.merged&&c.enabled&&S.active(c.component.$node))
            .sort((a,b)=>a.compositeOrder-b.compositeOrder||a.component.$node.instance-b.component.$node.instance||a.index-b.index);
    }
    // Outset a convex tile by a bevel at each corner, in physics units.
    function extrude(raw,d){
        if(!(d>0))return raw;
        const normals=[],path=[],count=raw.length/2;
        let area=0;
        for(let i=0;i<count;i++){
            const j=(i+1)%count,x=raw[2*i],y=raw[2*i+1];
            const dx=raw[2*j]-x,dy=raw[2*j+1]-y,len=Math.hypot(dx,dy)||1;
            normals.push([dy/len,-dx/len]);area+=x*dy-y*dx;
        }
        if(area<0)d=-d;
        for(let i=0;i<count;i++){
            const a=normals[(i+count-1)%count],b=normals[i];
            const x=raw[i*2],y=raw[i*2+1];
            const half=Math.acos(M.clamp(a[0]*b[0]+a[1]*b[1],-1,1))*.5;
            const t=Math.tan(half*.5)*d;
            path.push(x+d*a[0]-t*a[1],y+d*a[1]+t*a[0]);
            if(half>1e-6)path.push(x+d*b[0]+t*b[1],y+d*b[1]-t*b[0]);
        }
        return path;
    }
    // Clipping walks from the right end of the lowest edge. The
    // starting point is visible to GetPath and seeds contact spacing.
    function orderRing(path){
        const n=path.length;
        if(n<6)return path;
        let low=0;
        for(let i=2;i<n;i+=2){
            const dy=path[i+1]-path[low+1];
            if(dy< -1e-7||Math.abs(dy)<=1e-7&&path[i]>path[low])low=i;
        }
        const j=(low+(n===6?0:2))%n;
        return j?path.slice(j).concat(path.slice(0,j)):path;
    }
    // GetPath reports the complete generated boundary. Box2D contacts
    // use a separate spacing pass starting just after its lowest vertex.
    function spaced(path,minimum){
        const n=path.length,out=[],d=Math.max(.005,minimum);
        for(let i=0;i<n;i+=2){
            const x=path[i],y=path[i+1];
            if(!out.length||(x-out[out.length-2])**2+(y-out[out.length-1])**2>=d*d)out.push(x,y);
        }
        const count=out.length/2;
        if(count>2&&(out[0]-out[out.length-2])**2+(out[1]-out[out.length-1])**2<d*d)out.splice(0,2);
        return {path:out.length<6?[]:out,count};
    }
    function convexCell(cell){
        const n=cell.length;
        let valid=false;
        for(let j=0;j<n;j+=2){
            const i=(j+n-2)%n,k=(j+2)%n,x=cell[j],y=cell[j+1];
            const turn=(x-cell[i])*(cell[k+1]-y)-(y-cell[i+1])*(cell[k]-x);
            if(turn<0)return false;
            if(turn>1e-12)valid=true;
        }
        return valid;
    }
    // Partition a single rounded loop into strips. Every adjacent pair
    // shares its cut edge. A convex cell takes up to six more vertices.
    // Welding the final vertex can shorten a strip, even after splitting.
    function convexStrips(path,count){
        const n=path.length;
        if(!n)return [];
        let tip=0;
        for(let i=2;i<n;i+=2){
            if(path[i]>path[tip]||path[i]===path[tip]&&path[i+1]<path[tip+1])tip=i;
        }
        const run=(from,length,cell)=>{
            for(let j=0;j<length;j++){
                const k=(from+2*j)%n;
                cell.push(path[k],path[k+1]);
            }
        };
        const first=Math.max(3,n/2-6*Math.floor((count-3)/6));
        // A joining edge can be just outside the chord between cap
        // points. Try adjacent cuts before resorting to the general sweep.
        for(let pass=0;pass<Math.min(n/2,12);pass++){
            const shift=(pass&1?1:-1)*Math.ceil(pass/2);
            let left=(tip+2*(shift-Math.floor((first-1)/2))+n)%n;
            let right=(left+2*(first-1))%n;
            const pieces=[[]];
            run(left,first,pieces[0]);
            if(!convexCell(pieces[0]))continue;
            let rest=n/2-first;
            while(rest>0){
                const take=Math.min(rest,6),cell=[];
                let step=-1;
                for(let i=0;i<=take;i++){
                    const a=Math.floor(take/2)+(i&1?1:-1)*Math.ceil(i/2);
                    cell.length=0;
                    run((left-2*a+n)%n,a+1,cell);
                    run(right,take-a+1,cell);
                    if(convexCell(cell)){step=a;break}
                }
                if(step<0)break;
                left=(left-2*step+n)%n;
                right=(right+2*(take-step))%n;
                pieces.push(cell);
                rest-=take;
            }
            if(!rest)return pieces;
        }
        return null;
    }
    // CompositeCollider2D samples round boundaries on a six-degree grid
    // in body space. A capsule joins two such discs to an oriented
    // rectangle. Its corners can protrude just past the chord of a disc.
    function curved(n,c,body,iq,o){
        const p=rotate(iq,sub(S.project(n,c.center),body.p)),x=p.x+o.x,y=p.y+o.y;
        let radius,span=0,ux=1,uy=0;
        if(c.sphere){
            const s=S.physicsWorld(n).s;
            radius=Math.max(.0001,Math.abs(c.size.x)*.5*Math.max(Math.abs(s.x),Math.abs(s.y)));
        }else{
            // A scaled ancestor can shear a rotated source. Use the two
            // actual axis lengths, not component-wise lossy scale.
            const xAxis=rotate(iq,S.project(n,v(1,0),false,true));
            const yAxis=rotate(iq,S.project(n,v(0,1),false,true));
            const w=Math.hypot(xAxis.x,xAxis.y),h=Math.hypot(yAxis.x,yAxis.y);
            const axis=c.capsule?yAxis:xAxis,length=c.capsule?h:w;
            if(length>1e-10){ux=axis.x/length;uy=axis.y/length}
            const a=w*Math.abs(c.size.x)*.5,b=h*Math.abs(c.size.y)*.5;
            radius=c.capsule?a:b;
            // At or below the 5 mm minimum diameter Unity reports NoShapes.
            // For almost circular capsules the end points can swap places
            // inside that clearance. Shorter-than-wide capsules first get a
            // 0.1 mm segment. Keep all distances in body metres after scale.
            const clearance=Math.fround(.0025);
            if(Math.fround(radius)<=clearance)return [];
            const gap=Math.fround(Math.fround(c.capsule?b:a)-Math.fround(radius));
            span=gap>0?gap:.00005;
            if(Math.abs(gap)<clearance)span=Math.abs(clearance-span);
        }
        if(!(radius>1e-6))return [];
        function disc(cx,cy){
            const ring=[];
            const step=Math.fround(Math.PI/30);
            for(let a=0;a<2*Math.PI;a=Math.fround(a+step)){
                ring.push(cx+radius*Math.cos(a),cy+radius*Math.sin(a));
            }
            return ring;
        }
        if(!span)return [disc(x,y)];
        const ax=x-span*ux,ay=y-span*uy,bx=x+span*ux,by=y+span*uy;
        const rx=-uy*radius,ry=ux*radius;
        return [disc(ax,ay),disc(bx,by),[ax-rx,ay-ry,bx-rx,by-ry,bx+rx,by+ry,ax+rx,ay+ry]];
    }
    // Remove small corners from a closed boundary. The clearance is the
    // altitude of the triangle, in metres. A deletion can expose a new
    // corner on either side, so revisit the previous surviving vertex.
    function simplify(path,clearance){
        const count=path.length/2;
        if(count<3||!(clearance>0))return path;
        const prev=new Int32Array(count),next=new Int32Array(count);
        for(let j=0;j<count;j++){
            prev[j]=j?j-1:count-1;
            next[j]=j+1===count?0:j+1;
        }
        const limit=clearance*clearance;
        let size=count,i=1,stable=0;
        while(size>=3&&stable<size){
            const a=prev[i],b=next[i],x=path[2*a],y=path[2*a+1];
            const dx=path[2*i]-x,dy=path[2*i+1]-y,ex=path[2*b]-x,ey=path[2*b+1]-y;
            const u=dx*dx+dy*dy,v=ex*ex+ey*ey,w=(dx-ex)**2+(dy-ey)**2;
            // Find the middle vertex along the dominant incoming axis.
            // Break ties consistently on the integer grid used for the sweep.
            const axis=Math.abs(dx)>Math.abs(dy)+1.1e-7,p=axis?dx:dy,q=axis?ex:ey;
            const baseline=(p<0)===(q>0)?w:(p>0)===(p<q)?v:u;
            const cross=dx*ey-dy*ex;
            if(u>limit&&v>limit&&cross*cross>=limit*baseline){
                stable++;i=b;continue;
            }
            const spike=u>limit&&v<=limit;
            const after=spike?next[b]:b;
            prev[after]=a;next[a]=after;
            size-=spike?2:1;i=a;stable=0;
        }
        if(size<3)return [];
        if(size===count)return path;
        const out=[];
        for(let j=0;j<size;j++,i=next[i])out.push(path[2*i],path[2*i+1]);
        return out;
    }
    // Closing a convex corner with a miter limit of two cuts off
    // angles below 60 degrees. Compute the two bevel endpoints from
    // the bisector without expanding either full outline.
    function bevel(path,d,minimum){
        const n=path.length,out=[];
        let low=1,cut=false;
        for(let k=3;k<n;k+=2)if(path[k]<path[low])low=k;
        for(let i=0;i<n;i+=2){
            const x=path[i],y=path[i+1],j=(i+n-2)%n,k=(i+2)%n;
            const a=path[j]-x,b=path[j+1]-y,u=path[k]-x,v=path[k+1]-y;
            const p=Math.hypot(a,b),q=Math.hypot(u,v);
            if(a*v>=b*u||a*u+b*v<=.5*p*q){out.push(x,y);continue}
            const sin=.5*Math.hypot(a/p-u/q,b/p-v/q);
            if(sin<1e-8){out.push(x,y);continue}
            cut=true;
            const dx=a/p+u/q,dy=b/p+v/q,len=Math.hypot(dx,dy);
            const depth=Math.min(d*(1/sin-1),.49*Math.min(p,q))/len;
            const width=d*(1-sin)/(len*.5);
            const cx=x+dx*depth,cy=y+dy*depth,rx=-dy*width/len,ry=dx*width/len;
            // Rings start just after the lowest vertex. A very short
            // closing edge is simplified from the same starting point.
            if(width*2>minimum)out.push(cx+rx,cy+ry,cx-rx,cy-ry);
            else if(i+1===low&&ry<0)out.push(cx+rx,cy+ry);
            else out.push(cx-rx,cy-ry);
        }
        return cut?out:path;
    }
    function paths(c,root,target){
        const n=c.component.$node,body=S.world(root),iq=inv(body.q),o=target.center;
        if(c.sphere||c.capsule!==undefined)return curved(n,c,body,iq,o);
        const input=c.tileChanges||c.autoTiling&&c.pieces?c.pieces:c.paths;
        const tile=!!c.tileChanges;
        let raw=input;
        if(!raw&&c.kind==='BoxCollider2D'){
            const a=c.size.x*.5,b=c.size.y*.5;
            raw=[[-a,-b,a,-b,a,b,-a,b]];
        }
        const result=[];
        for(const ring of raw||[]){
            const out=[];
            for(let i=0;i<ring.length;i+=2){
                const x=ring[i]+(tile?0:c.center.x),y=ring[i+1]+(tile?0:c.center.y);
                if(n===root)out.push(x*body.s.x+o.x,y*body.s.y+o.y);
                else{
                    const point=rotate(iq,sub(S.project(n,v(x,y)),body.p));
                    out.push(point.x+o.x,point.y+o.y);
                }
            }
            result.push(tile?extrude(out,c.extrusionFactor):out);
        }
        return result;
    }
    // Closing an extremely narrow notch by offset d moves its apex
    // along the angle bisector. Keep the change local to this outline,
    // bounded by both adjacent edges, and leave outside corners intact.
    function weldNotches(path,d){
        if(!(d>0))return path;
        const out=path.slice(),n=path.length;
        for(let i=0;i<n;i+=2){
            const x=path[i],y=path[i+1],j=(i+n-2)%n,k=(i+2)%n;
            const a=path[j]-x,b=path[j+1]-y,u=path[k]-x,v=path[k+1]-y;
            if(a*v<=b*u||a*u+b*v<=0)continue;
            const p=Math.hypot(a,b),q=Math.hypot(u,v);
            const sin=.5*Math.hypot(a/p-u/q,b/p-v/q);
            if(sin>=.25||sin<1e-9)continue;
            const dx=a/p+u/q,dy=b/p+v/q;
            const r=Math.min(.45*p,.45*q,d*(1/sin-1))/Math.hypot(dx,dy);
            out[i]+=r*dx;out[i+1]+=r*dy;
        }
        return out;
    }
    function publish(body,force=false){
        const row=bodies.get(body);
        if(!row||body.fixedComposite||body.generationType&&!force)return;
        const root=body.component.$node;
        if(!S.active(root)||!body.enabled)return;
        const sources=members(row);
        const rounded=sources.some(c=>c.sphere||c.capsule!==undefined);
        const groups=sources.map(c=>({rounded,op:c.compositeOperation,
            evenOdd:c.kind==='PolygonCollider2D'&&!c.autoTiling,paths:paths(c,root,body)}));
        // A single disc already has one closed contour. Save two sweeps
        // and preserve its very short closing arc at zero offset.
        const solo=rounded&&sources.length===1;
        let result;
        if(solo&&sources[0].sphere&&groups[0].paths.length===1){
            const ring=groups[0].paths[0];
            let low=0;
            for(let i=2;i<ring.length;i+=2)if(ring[i+1]<ring[low+1])low=i;
            if(Math.hypot(ring[0]-ring[ring.length-2],ring[1]-ring[ring.length-1])<1e-7)ring.length-=2;
            result={paths:[ring.slice(low).concat(ring.slice(0,low))]};
        }else result=polyContourUnion(groups,solo?0:body.offsetDistance,rounded?0:body.vertexDistance);
        if(rounded&&body.offsetDistance>0&&body.vertexDistance>0){
            const cleaned=result.paths.map(r=>simplify(r,body.vertexDistance))
                .filter(p=>p.length>=6).map(p=>bevel(p,body.offsetDistance,body.vertexDistance));
            if(cleaned.length!==result.paths.length||cleaned.some((r,i)=>r!==result.paths[i])){
                result.paths=cleaned;
                result.pieces=null;
            }
        }
        if(solo)result.paths=result.paths.map(orderRing);
        if(!body.lines&&solo&&result.paths.length===1){
            const {path,count}=spaced(result.paths[0],body.vertexDistance);
            result.pieces=convexStrips(path,count)||polyContourUnion([{op:1,rounded:true,paths:[path]}],0,0,false).pieces;
        }
        if(!body.lines&&!result.pieces){
            // Preserve holes when splitting cleaned rings into contact pieces.
            result.pieces=polyContourUnion([{op:1,oriented:true,rounded:true,paths:result.paths}],0,0,false).pieces;
        }
        if(!body.lines&&body.useDelaunayMesh)result.pieces=polyImproveContacts(result.pieces);
        body.paths=body.lines?result.paths.map(r=>weldNotches(r,body.offsetDistance)):result.paths;
        body.empty=!body.paths.length;
        body.pieces=body.lines?body.paths.map(path=>path.concat(path[0],path[1])):result.pieces;
        row.dirty=false;
        row.pose=S.world(root);
        row.basis=linear(root,row.pose);
        for(const c of row.members)save(c);
    }
    function changed(c){
        const target=c.bodyPaths?c:owners.get(c),row=bodies.get(target);
        if(!row||target.fixedComposite)return;
        row.dirty=true;
        publish(target);
    }
    function tick(){
        for(const [body,row] of bodies){
            if(body.fixedComposite||body.generationType)continue;
            const root=body.component.$node;
            if(!body.enabled||!S.active(root))continue;
            const w=S.world(root),bodyMoved=w!==row.pose;
            if(bodyMoved){
                // With a non-uniform ancestor a turn can shear a circle into
                // a different outline even when the stored scales still match.
                const s=row.pose.s;
                if(s.x!==w.s.x||s.y!==w.s.y||s.z!==w.s.z||distorted(row.basis,linear(root,w)))row.dirty=true;
                row.pose=w;
            }
            if(!row.dirty)for(const c of row.members)if(c.merged){
                const p=snapshots.get(c),n=c.component.$node;
                if(p.enabled!==c.enabled||p.active!==S.active(n)||n!==root&&moved(n,root,p,bodyMoved)||
                   p.paths!==c.paths||p.pieces!==c.pieces||p.sx!==c.size.x||p.sy!==c.size.y||
                   p.cx!==c.center.x||p.cy!==c.center.y||p.axis!==c.capsule){row.dirty=true;break}
            }
            if(row.dirty)publish(body);
        }
    }
    function call(c,name,a){
        const target=owners.get(c),row=bodies.get(c);
        switch(name){
            case 'get_composite':return c.merged?target?.component||null:null;
            case 'get_compositeCapable':return +(c.compositeOperation!==undefined);
            case 'get_usedByComposite':return +!!c.merged;
            case 'get_compositeOperation':return c.compositeOperation||0;
            case 'get_compositeOrder':return c.compositeOrder||0;
            case 'set_compositeOrder':c.compositeOrder=a|0;changed(c);return;
            case 'set_usedByComposite':case 'set_compositeOperation':
                c.compositeOperation=name==='set_usedByComposite'?+!!a:a;
                c.merged=!!(c.compositeOperation&&target);
                changed(c);return;
            case 'GenerateGeometry':publish(c,true);return;
            case 'GetCompositedColliders':
                if(!Array.isArray(a))throw S.exception('Expected a collider list');
                a.length=0;
                for(const source of row?members(row):[])a.push(source.component);
                a.$version=(a.$version||0)+1;
                return a.length;
            case 'set_geometryType':
                c.lines=c.closed=a===0;changed(c);return;
            case 'get_geometryType':return c.lines?0:1;
            case 'get_useDelaunayMesh':return +!!c.useDelaunayMesh;
            default:{
                const key=name.slice(4);
                if(name.startsWith('get_'))return c[key]||0;
                c[key]=key==='generationType'?+!!a:key==='useDelaunayMesh'?!!a:Math.max(0,a);
                changed(c);
            }
        }
    }
    return {link,detach,remove,tick,changed,call};
}
