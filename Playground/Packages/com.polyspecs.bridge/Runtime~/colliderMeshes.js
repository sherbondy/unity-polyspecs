// Build a clockwise, planar Unity mesh from the physics body's frame.
// Convex shapes get circular joins at six-degree intervals. Union their
// coverage before triangulating, so a shared region is never drawn twice.
function polyColliderMesh(M,records,frame,[position,rotation,delaunay]){
    const {v,add,rotate}=M,paths=[],vertices=[],indices=[],lookup=new Map(),tau=Math.PI*2;
    const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
    function hull(path,r){
        const points=[];
        for(let i=0;i<path.length;i+=2)points.push(v(path[i],path[i+1]));
        if(!points.length)return;
        points.sort((a,b)=>a.x-b.x||a.y-b.y);
        const ring=[];
        function side(begin,end,step){
            const start=ring.length;
            for(let i=begin;i!==end;i+=step){
                const p=points[i];
                while(ring.length>=start+2&&cross(ring[ring.length-2],ring[ring.length-1],p)<=1e-12)ring.pop();
                ring.push(p);
            }
            ring.pop();
        }
        if(points.length===1)ring.push(points[0]);
        else{side(0,points.length,1);side(points.length-1,-1,-1)}
        const out=[],n=ring.length;
        if(!r&&n<3)return;
        for(let i=0;i<n;i++){
            const a=ring[(i+n-1)%n],b=ring[i],c=ring[(i+1)%n];
            if(!r){out.push(b.x,b.y);continue}
            const start=n>1?Math.atan2(a.x-b.x,b.y-a.y):0;
            const sweep=n>1?(Math.atan2(b.x-c.x,c.y-b.y)-start+tau)%tau:tau;
            const steps=Math.max(1,Math.round(sweep*60/tau));
            for(let j=0;j<steps+(n>1?1:0);j++){
                const t=start+sweep*j/steps;
                out.push(b.x+r*Math.cos(t),b.y+r*Math.sin(t));
            }
        }
        if(out.length>=6)paths.push(out);
    }
    for(const {type,p,r} of records){
        if(type===3){
            if(r)for(let i=0;i+3<p.length;i+=2)hull(p.slice(i,i+4),r);
        }else hull(p,r);
    }
    function index(x,y){
        const id=Math.round(x*1e7)+','+Math.round(y*1e7);
        if(lookup.has(id))return lookup.get(id);
        let p=v(x,y);
        if(rotation)p=rotate(frame.q,p);
        if(position)p=add(p,frame.pos);
        lookup.set(id,vertices.length);vertices.push(p);return vertices.length-1;
    }
    const pieces=paths.length<2?paths:polyContourUnion([{op:1,paths}]).pieces;
    for(const path of pieces){
        const a=index(path[0],path[1]);
        let b=index(path[2],path[3]);
        for(let i=4;i<path.length;i+=2){
            const c=index(path[i],path[i+1]);
            const s=cross(vertices[a],vertices[b],vertices[c]);
            if(s>1e-12)indices.push(a,c,b);
            if(s< -1e-12)indices.push(a,b,c);
            b=c;
        }
    }
    if(delaunay)improve();
    return {vertices,indices};

    // Lawson flips preserve constrained boundary edges and holes. Test the
    // angle across each diagonal using unnormalised cotangents. Rebuild
    // adjacency between passes, never using an already flipped triangle.
    function improve(){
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
}
