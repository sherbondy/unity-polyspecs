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
            bodies.set(c,row={members:new Set(),dirty:false,scale:w.s});
        }
        return row;
    }
    function save(c){
        const n=c.component.$node;
        snapshots.set(c,{world:S.world(n),active:S.active(n),enabled:c.enabled,paths:c.paths,pieces:c.pieces,
            sx:c.size.x,sy:c.size.y,cx:c.center.x,cy:c.center.y});
    }
    function detach(n){
        for(const c of n.shapes){
            if(c.bodyPaths)bodies.delete(c);
            const body=owners.get(c),row=bodies.get(body);
            if(row){
                row.members.delete(c);
                if(c.merged)row.dirty=true;
            }
            owners.delete(c);snapshots.delete(c);
        }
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
    function paths(c,root,target){
        const n=c.component.$node,body=S.world(root),iq=inv(body.q),o=target.center;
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
        const groups=members(row).map(c=>({op:c.compositeOperation,paths:paths(c,root,body)}));
        const result=polyContourUnion(groups,body.offsetDistance,body.vertexDistance);
        body.paths=body.lines?result.paths.map(r=>weldNotches(r,body.offsetDistance)):result.paths;
        body.empty=!body.paths.length;
        body.pieces=body.lines?body.paths.map(path=>path.concat(path[0],path[1])):result.pieces;
        row.dirty=false;
        row.scale=S.world(root).s;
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
            const w=S.world(root);
            if(w.s.x!==row.scale.x||w.s.y!==row.scale.y)row.dirty=true;
            if(!row.dirty)for(const c of row.members)if(c.merged){
                const p=snapshots.get(c),n=c.component.$node;
                if(p.enabled!==c.enabled||p.active!==S.active(n)||n!==root&&p.world!==S.world(n)||
                   p.paths!==c.paths||p.pieces!==c.pieces||p.sx!==c.size.x||p.sy!==c.size.y||
                   p.cx!==c.center.x||p.cy!==c.center.y){row.dirty=true;break}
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
    return {link,detach,tick,changed,call};
}
