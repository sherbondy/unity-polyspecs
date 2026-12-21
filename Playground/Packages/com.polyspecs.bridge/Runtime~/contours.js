// Polygon Boolean operations for composite colliders. Sweep open horizontal
// bands between vertices and crossings. Each covered interval yields a
// convex cell for physics and two oriented edges for tracing the boundary.
// All inputs and outputs are in the attached Rigidbody2D's local frame.
function polyContourUnion(groups,offset=0,minimum=0,compare=true){
    const rounded=groups.some(g=>g.rounded);
    const scale=rounded?10000000:1e6,eps=1/scale,round=x=>Math.round(x*scale)*eps;
    // A decomposed sprite can end one float short of the grid line.
    // Merge those nearly identical endpoints before computing the sweep.
    // Otherwise a microscopic crack leaves two long collision edges.
    // Prefer a power-of-two step so binary sprite and grid fractions
    // remain on shared diagonals after snapping.
    const weld=!rounded&&offset>eps?Math.pow(2,Math.floor(Math.log2(Math.min(.0001,offset)))):eps;
    const snap=x=>Math.round(x/weld)*weld;
    const events=new Map(),active=new Set(),parts=[],points=new Map(),rows=new Map();
    function event(y){
        let e=events.get(y);if(!e)events.set(y,e={start:[],end:[]});
        return e;
    }
    let count=0;
    const mergeOnly=groups.every(g=>g.op===1&&!g.evenOdd);
    const covered=i=>groups[i].evenOdd?(counts[i]&1)!==0:counts[i]!==0;
    const counts=new Int32Array(mergeOnly?1:groups.length);
    function inside(){
        if(mergeOnly)return counts[0]!==0;
        // Unity uses the first participant as the initial shape,
        // including when it was assigned Difference or Intersect.
        let filled=covered(0);
        for(let j=1;j<groups.length;j++){
            const hit=covered(j);
            switch(groups[j].op){
                case 1:filled=filled||hit;break;
                case 2:filled=filled&&hit;break;
                case 3:filled=filled&&!hit;break;
                case 4:filled=filled!==hit;break;
            }
        }
        return filled;
    }
    for(let i=0;i<groups.length;i++)for(const path of groups[i].paths){
        if(path.length<6)continue;
        count+=path.length/2;
        if(count>262144)throw Error('Composite exceeds 262144 input vertices');
        let area=0;
        for(let j=0,k=path.length-2;j<path.length;k=j,j+=2)area+=path[k]*path[j+1]-path[j]*path[k+1];
        if(!Number.isFinite(area))throw Error('Non-finite composite path');
        // The signed area can vanish at an hourglass crossing. A
        // polygon still fills the lobes on either side of the crossing.
        if(Math.abs(area)<1e-14&&!groups[i].evenOdd)continue;
        for(let j=0,k=path.length-2;j<path.length;k=j,j+=2){
            const y=snap(path[k+1]),y2=snap(path[j+1]);
            if(y===y2)continue;
            const x=snap(path[k]),x2=snap(path[j]);
            const rising=y2>y;
            const e={y:rising?y:y2,x:rising?x:x2,m:(x2-x)/(y2-y),index:mergeOnly?0:i,
                sign:(rising?1:-1)*(area<0&&!groups[i].oriented?-1:1)};
            event(e.y).start.push(e);event(rising?y2:y).end.push(e);
        }
    }
    function point(x,y){
        const key=x+','+y;
        let v=points.get(key);
        if(!v)points.set(key,v={x,y,out:[]});
        return v;
    }
    function connect(x,y,x2,y2){
        if(x!==x2||y!==y2)point(x,y).out.push(point(x2,y2));
    }
    function horizontal(y,x1,x2){
        if(x1===x2)return;
        let r=rows.get(y);if(!r)rows.set(y,r=new Map());
        r.set(x1,(r.get(x1)||0)+1);r.set(x2,(r.get(x2)||0)-1);
    }
    const project=(e,y)=>e.x+(y-e.y)*e.m;
    const at=(e,y)=>round(project(e,y));
    let prior=new Map(),next;
    function cover(left,right,low,high){
        let a=at(left,low),b=at(right,low),c=at(right,high),d=at(left,high);
        // Round shared tips once so crossings, thin corners and diagonally
        // touching cells meet at exactly one endpoint.
        if(Math.abs(a-b)<eps*1.1)a=b=round((a+b)*.5);
        if(Math.abs(d-c)<eps*1.1)c=d=round((c+d)*.5);
        if(a>=b&&d>=c)return;
        horizontal(low,a,b);horizontal(high,c,d);
        connect(b,low,c,high);connect(d,high,a,low);
        let row=prior.get(a+','+b);
        if(row&&Math.abs(row.l-left.m)<eps&&Math.abs(row.r-right.m)<eps){
            row.c=c;row.d=d;row.y2=high;
        }else{
            row={a,b,c,d,y:low,y2:high,l:left.m,r:right.m};
            parts.push(row);
        }
        if(d!==c)next.set(d+','+c,row);
    }
    const heights=Array.from(events.keys()).sort((a,b)=>a-b);
    let work=0;
    for(let i=0;i+1<heights.length;i++){
        let low=heights[i];
        const end=heights[i+1],e=events.get(low);
        for(const x of e.end)active.delete(x);
        for(const x of e.start)active.add(x);
        if(!active.size){prior.clear();continue}
        const list=Array.from(active);
        while(low<end){
            work+=list.length*(mergeOnly?1:groups.length);
            if(work>8000000||parts.length>262144)throw Error('Split complex composite geometry across more bodies');
            for(const edge of list)edge.start=project(edge,low);
            // Keep full precision while locating crossings. Rounding a
            // start ordinate advances the event and opens XOR seams by
            // one lattice unit. Quantize only the resulting endpoints.
            list.sort((a,b)=>Math.abs(a.start-b.start)<1e-10?a.m-b.m:a.start-b.start);
            let high=end;
            // Before the first crossing the sorted order is fixed. Only
            // neighbors can produce that crossing.
            for(let j=1;j<list.length;j++){
                const a=list[j-1],b=list[j],rate=a.m-b.m;
                if(rate<=0)continue;
                const y=low+(b.start-a.start)/rate;
                if(y>low+1e-10&&y<high-1e-10)high=y;
            }
            next=new Map();counts.fill(0);
            const mid=(low+high)*.5;
            for(const edge of list)edge.mid=project(edge,mid);
            list.sort((a,b)=>a.mid-b.mid);
            let left=null;
            for(let k=0;k<list.length;){
                const first=list[k++];
                counts[first.index]+=first.sign;
                while(k<list.length&&list[k].mid-first.mid<=eps*.75){
                    const item=list[k++];counts[item.index]+=item.sign;
                }
                if(inside()){
                    if(!left)left=first;
                }else if(left){
                    // Offset distance joins narrow gaps on otherwise
                    // parallel sides. Never displace the outside boundary.
                    const later=list[k];
                    if(!later||later.mid-first.mid>offset*2||
                        Math.abs(first.m-later.m)>eps||!mergeOnly){
                        cover(left,first,low,high);left=null;
                    }
                }
            }
            prior=next;low=high;
        }
    }
    // Cancel shared horizontal edges even when an endpoint lies in the
    // middle of the opposite segment (for example across chunk borders).
    for(const [y,pointsAtY] of rows){
        let last=0,depth=0;
        for(const x of Array.from(pointsAtY.keys()).sort((a,b)=>a-b)){
            if(depth>0)connect(last,y,x,y);
            else if(depth<0)connect(x,y,last,y);
            depth+=pointsAtY.get(x);last=x;
        }
    }
    function choose(a,b){
        if(b.out.length===1)return b.out.pop();
        let best=-Infinity,chosen=-1;
        const u=b.x-a.x,v=b.y-a.y;
        for(let i=0;i<b.out.length;i++){
            const c=b.out[i],x=c.x-b.x,y=c.y-b.y;
            const turn=Math.atan2(u*y-v*x,u*x+v*y);
            if(turn>best){best=turn;chosen=i}
        }
        if(chosen<0)throw Error('Unclosed composite outline');
        return b.out.splice(chosen,1)[0];
    }
    function redundant(a,b,c){
        const u=b.x-a.x,v=b.y-a.y,x=c.x-b.x,y=c.y-b.y;
        if(u*x+v*y<0)return false;
        const limit=Math.max(rounded?eps:eps*2,minimum);
        return Math.abs(u*y-v*x)<=limit*Math.max(Math.abs(u+x),Math.abs(v+y));
    }
    const loops=[];
    for(const start of points.values())while(start.out.length){
        const ring=[start];
        let p=start,q=start.out.pop();
        while(q!==start){
            while(ring.length>=2&&redundant(ring[ring.length-2],ring[ring.length-1],q))ring.pop();
            ring.push(q);
            const next=choose(p,q);p=q;q=next;
        }
        while(ring.length>2){
            const end=ring.length-1;
            if(redundant(ring[end-1],ring[end],ring[0]))ring.pop();
            else if(redundant(ring[end],ring[0],ring[1]))ring.shift();
            else break;
        }
        if(ring.length<3)continue;
        let pos=0,area=0;
        for(let j=0;j<ring.length;j++){
            const a=ring[j],b=ring[(j+1)%ring.length],t=ring[pos];
            if(a.y<t.y||a.y===t.y&&a.x>t.x)pos=j;
            area+=a.x*b.y-b.x*a.y;
        }
        const path=[];
        for(let i=0;i<ring.length;i++){
            const v=ring[(i+pos)%ring.length];
            path.push(v.x,v.y);
        }
        loops.push({path,area:Math.abs(area)});
    }
    loops.sort((a,b)=>b.area-a.area||b.path[1]-a.path[1]||b.path[0]-a.path[0]);
    // A flip can leave two regions meeting at a crossing. Follow the
    // scan direction through the crossing. This can join two regions
    // into one self-touching path or leave a separate hole. Ordinary
    // corner contacts have no crossing edges and stay disconnected.
    if(offset===0&&loops.length>1&&groups.some(g=>g.op===4)){
        const byPoint=new Map(),vertices=[];
        function opposite(a,b){
            return a.x*b.x+a.y*b.y<0&&
                Math.abs(a.x*b.y-a.y*b.x)<=4*eps*(Math.hypot(a.x,a.y)+Math.hypot(b.x,b.y));
        }
        const side=p=>Math.sign(p.y||-p.x);
        for(const {path:p} of loops){
            const first=vertices.length,len=p.length;
            for(let i=0;i<len;i+=2){
                const x=p[i],y=p[i+1],key=x+','+y;
                const node={x,y,next:i+2===len?first:vertices.length+1,
                    before:{x:p[(i+len-2)%len]-x,y:p[(i+len-1)%len]-y},
                    after:{x:p[(i+2)%len]-x,y:p[(i+3)%len]-y}};
                vertices.push(node);
                if(side(node.before)!==side(node.after))continue;
                const other=byPoint.get(key);
                if(!other)byPoint.set(key,node);
                else if(opposite(node.before,other.before)&&opposite(node.after,other.after)){
                    const next=node.next;
                    node.next=other.next;
                    other.next=next;
                }
            }
        }
        loops.length=0;
        for(const first of vertices){
            if(first.seen)continue;
            const path=[];
            let node=first;
            do{
                node.seen=true;
                path.push(node.x,node.y);
                node=vertices[node.next];
            }while(node!==first);
            loops.push({path});
        }
    }
    // Combine bands across complete shared edges while the outside
    // stays convex. This keeps an extruded octagon one physics shape
    // instead of exposing its temporary internal edges to contacts.
    const candidates=new Map(),pieces=[];
    for(const row of parts){
        const {a,b,c,d,y,y2}=row;
        const prev=candidates.get(a+','+b+','+y);
        const left=[{x:a,y}],right=a===b?[]:[{x:b,y}];
        let item;
        if(prev&&prev.l<=row.l+eps&&prev.r>=row.r-eps&&prev.left.length+prev.right.length<=6){
            item=prev;
            if(Math.abs(prev.l-row.l)<=eps)item.left.pop();
            if(Math.abs(prev.r-row.r)<=eps)item.right.pop();
        }else{
            item={left,right};pieces.push(item);
        }
        item.l=row.l;item.r=row.r;
        item.left.push({x:d,y:y2});
        if(c!==d){
            item.right.push({x:c,y:y2});
            candidates.set(d+','+c+','+y2,item);
        }
    }
    const hulls=pieces.map(({left,right})=>{
        const path=[left[0].x,left[0].y];
        for(const p of right)path.push(p.x,p.y);
        for(let i=left.length-1;i>0;i--)path.push(left[i].x,left[i].y);
        return path;
    });
    // Small mixed-source composites often have protrusions along just
    // one axis. Prefer the sweep that produces fewer internal contacts.
    if(compare&&groups.length>1&&count<=4096&&hulls.length>2){
        function quarter(path,sign){
            const out=[];
            for(let i=0;i<path.length;i+=2)out.push(-sign*path[i+1],sign*path[i]);
            return out;
        }
        const rotated=groups.map(g=>({...g,paths:g.paths.map(p=>quarter(p,1))}));
        const other=polyContourUnion(rotated,offset,minimum,false).pieces;
        if(other.length<hulls.length)return {paths:loops.map(x=>x.path),pieces:other.map(p=>quarter(p,-1))};
    }
    return {paths:loops.map(x=>x.path),pieces:hulls};
}

// Lawson flips preserve constrained boundary edges and holes. Test the
// angle across each diagonal using unnormalised cotangents. Rebuild
// adjacency between passes, never using an already flipped triangle.
function polyImprove2D(vertices,indices){
    const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
    const cot=(a,b,c)=>((a.x-c.x)*(b.x-c.x)+(a.y-c.y)*(b.y-c.y))/Math.abs(cross(a,b,c));
    const put=(i,a,b,c)=>{indices[i]=a;indices[i+1]=b;indices[i+2]=c};
    for(let k=0;k<32;k++){
        let changed=false;
        const edges=new Map(),used=new Set(),stride=vertices.length;
        for(let i=0;i<indices.length;i+=3){
            for(let j=0;j<3;j++){
                const a=indices[i+j],b=indices[i+(j+1)%3],c=indices[i+(j+2)%3];
                const other=edges.get(b*stride+a);
                if(!other){edges.set(a*stride+b,{i,c});continue}
                if(used.has(other.i))continue;
                const d=other.c,A=vertices[a],B=vertices[b],C=vertices[c],D=vertices[d];
                if(cross(C,D,B)>=-1e-12||cross(D,C,A)>=-1e-12||cot(A,B,C)+cot(A,B,D)>=-1e-8)continue;
                put(i,c,d,b);put(other.i,d,c,a);
                used.add(i);used.add(other.i);
                changed=true;break;
            }
        }
        if(!changed)break;
    }
}

// Contact polygons and Collider2D.CreateMesh share the same constrained
// edge flips. Only edges shared by two triangles are candidates. Outer
// boundaries, holes and separate islands are never bridged.
function polyImproveContacts(pieces){
    if(pieces.length<2&&(!pieces.length||pieces[0].length<=16))return pieces;
    const vertices=[],ids=new Map(),indices=[];
    const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
    function index(x,y){
        const key=x+','+y;
        if(ids.has(key))return ids.get(key);
        const i=vertices.length;
        vertices.push({x,y});ids.set(key,i);
        return i;
    }
    // The sweep gives convex cells. Retain their exact coordinates and
    // wind triangles clockwise, as in CreateMesh.
    for(const p of pieces){
        if(p.length<6)continue;
        const a=index(p[0],p[1]);
        let b=index(p[2],p[3]);
        for(let j=4;j<p.length;j+=2){
            const c=index(p[j],p[j+1]),area=cross(vertices[a],vertices[b],vertices[c]);
            if(area>1e-12)indices.push(a,c,b);
            if(area< -1e-12)indices.push(a,b,c);
            b=c;
        }
    }
    polyImprove2D(vertices,indices);
    // Greedily remove a shared diagonal whenever the new polygon stays
    // convex and fits the 8-vertex PhysicsShape2D limit. Reject duplicate
    // vertices at touching contours. Keep the output counterclockwise.
    const groups=[],edges=new Map(),stride=vertices.length;
    function link(row){
        const ids=row.ids;
        for(let i=0;i<ids.length;i++)edges.set(ids[i]*stride+ids[(i+1)%ids.length],row);
    }
    function unlink(row){
        const ids=row.ids;
        for(let i=0;i<ids.length;i++)edges.delete(ids[i]*stride+ids[(i+1)%ids.length]);
    }
    function join(p,i,q){
        const n=p.length,m=q.length;
        if(n+m-2>8)return;
        const j=q.indexOf(p[i]);
        if(j<0||q[(j+m-1)%m]!==p[(i+1)%n])return;
        const ids=[];
        for(let k=1;k<=n;k++)ids.push(p[(i+k)%n]);
        for(let k=1;k<m-1;k++)ids.push(q[(j+k)%m]);
        const size=ids.length;
        for(let k=0;k<size;k++){
            const a=vertices[ids[k]],b=vertices[ids[(k+1)%size]],c=vertices[ids[(k+2)%size]];
            if(cross(a,b,c)<=1e-12||ids.indexOf(ids[k])!==k)return;
        }
        return ids;
    }
    for(let j=0;j<indices.length;j+=3){
        const next={ids:[indices[j],indices[j+2],indices[j+1]]};
        groups.push(next);
        for(let i=0;i<next.ids.length;i++){
            const p=next.ids;
            const candidate=edges.get(p[(i+1)%p.length]*stride+p[i]);
            if(!candidate)continue;
            const ids=join(p,i,candidate.ids);
            if(!ids)continue;
            unlink(candidate);candidate.ids=null;
            next.ids=ids;i=-1;
        }
        link(next);
    }
    const result=[];
    for(const row of groups)if(row.ids){
        const p=[];
        for(const id of row.ids){const q=vertices[id];p.push(q.x,q.y)}
        result.push(p);
    }
    return result;
}

// A PolygonCollider2D combines all its paths with the even-odd fill
// rule, including when two paths have identical winding or cross.
function polyContactPaths(paths,delaunay){
    if(!paths?.length)return [];
    if(paths.length===1&&paths[0].length<=16){
        const p=paths[0],n=p.length;
        if(n<6)return [];
        // A consistently turning star is not convex. Check the whole
        // half-plane before sending a path directly to the solver.
        let winding=0,convex=true;
        for(let j=n-2,i=0;i<n&&convex;j=i,i+=2){
            const dx=p[i]-p[j],dy=p[i+1]-p[j+1];
            for(let k=0;k<n;k+=2){
                if(k===i||k===j)continue;
                const turn=dx*(p[k+1]-p[j+1])-dy*(p[k]-p[j]);
                if(Math.abs(turn)<1e-12||winding&&turn*winding<0){convex=false;break}
                winding=Math.sign(turn);
            }
        }
        if(convex){
            if(winding>0)return paths;
            const reversed=[];
            for(let i=n-2;i>=0;i-=2)reversed.push(p[i],p[i+1]);
            return [reversed];
        }
    }
    const cells=polyContourUnion([{op:1,evenOdd:true,rounded:true,paths}],0,0,false).pieces;
    return delaunay?polyImproveContacts(cells):cells;
}
