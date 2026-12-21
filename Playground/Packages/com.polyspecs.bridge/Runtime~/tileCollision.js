// Unity batches TilemapCollider2D changes. Keep the last published shape
// queryable until ProcessTilemapChanges or the automatic late-frame flush.
function polyTileCollision(M,S){
    const {v,add}=M;
    function init(m){
        const c=m.$node.shapes?.find(s=>s.tileChanges);
        if(!c)return;
        m.collision=c;
        if(c.rebuild){
            m.cellEdits=new Set(m.groups.keys());
            c.rebuild=false;
        }
    }
    function mark(m,group){
        if(!m.collision)return;
        if(!m.cellEdits)m.cellEdits=new Set();
        if(group===undefined){
            m.hulls=null;
            for(const k of m.groups.keys())m.cellEdits.add(k);
        }else m.cellEdits.add(group);
        m.collision.rebuild=true;
    }
    function basis(m){
        const g=S.grid.owner(m.$node)||S.grid.fallback;
        const {cellSize:size,cellLayout:layout,cellGap:gap}=g;
        const hex=layout===1,iso=layout>=2;
        const halfX=size.x*.5,halfY=size.y*.5;
        const xy=hex?[1,-.5,1,.5,0,1,-1,.5,-1,-.5,0,-1]:
            iso?[1,0,0,1,-1,0,0,-1]:[1,-1,1,1,-1,1,-1,-1];
        const hull=[];
        for(let i=0;i<xy.length;i+=2){
            const point=S.grid.swizzle(g.cellSwizzle,v(
                xy[i]*halfX-(iso||hex?0:gap.x*.5),
                xy[i+1]*halfY-(hex?0:gap.y*.5)));
            hull.push(point.x,point.y);
        }
        const a=m.tileAnchor;
        const ratio=(x,d)=>x+d===0?1:x/(x+d);
        const anchor=S.grid.local(g,hex?a:v(a.x*ratio(size.x,gap.x),a.y*ratio(size.y,gap.y),a.z*ratio(size.z,gap.z)));
        return {g,hull:[hull],anchor};
    }
    function spritePieces(s,delaunay){
        if(!s)return;
        if(s.outlines?.length&&s.collision===undefined){
            // A script can generate a sprite or override its outline
            // after export. Split the new contours just once per mode.
            s.collision=polyContactPaths(s.outlines,false);
            s.collisionDelaunay=polyImproveContacts(s.collision);
        }
        return delaunay?s.collisionDelaunay??s.collision:s.collision;
    }
    function collect(cells,b,delaunay){
        const parts=[];
        for(const cell of cells){
            const entry=cell.entry;
            if(!entry?.collider)continue;
            const source=entry.collider===2?b.hull:spritePieces(S.visual.sprites[(entry.animationFlags&4)?entry.image??entry.sprite:entry.sprite],delaunay);
            if(!source?.length)continue;
            const base=add(S.grid.local(b.g,cell.p),b.anchor),mat=entry.matrix;
            const x=base.x+(mat?mat[12]:0),y=base.y+(mat?mat[13]:0);
            const a=mat?mat[0]:1,d=mat?mat[5]:1,u=mat?mat[4]:0,w=mat?mat[1]:0;
            const det=a*d-u*w;
            if(Math.abs(det)<1e-9)continue;
            for(const raw of source){
                const out=[];
                for(let j=0;j<raw.length;j+=2){
                    const i=det<0?raw.length-j-2:j;
                    out.push(x+a*raw[i]+u*raw[i+1],y+w*raw[i]+d*raw[i+1]);
                }
                parts.push(out);
            }
        }
        return parts;
    }
    function flush(m,initial=false){
        const edits=m?.cellEdits,c=m?.collision;
        if(!edits||!c||!initial&&(!c.enabled||!S.active(m.$node)))return;
        const b=basis(m),all=!m.hulls||edits.size>c.maximumTileChangeCount;
        const groups=all?new Map():m.hulls;
        for(const key of all?m.groups.keys():edits){
            const cells=m.groups.get(key);
            if(!cells)groups.delete(key);
            else groups.set(key,collect(cells,b,c.useDelaunayMesh));
        }
        // Publish atomically. A fresh buffer also invalidates cached contact
        // trees. Clones can share the old pieces without seeing later edits.
        let count=0;
        const pieces=[];
        for(const set of groups.values())for(const p of set){
            count+=p.length/2;
            if(count>262144)throw S.exception('Tilemap collision exceeds 262144 vertices');
            pieces.push(p);
        }
        c.pieces=pieces;c.empty=!pieces.length;c.rebuild=false;
        m.hulls=groups;m.cellEdits=null;
        if(!initial&&c.merged)S.composites?.changed(c);
    }
    function seed(m){
        // A merged source has no GetShapes of its own. Snapshot the
        // initial cells before edits are allowed to enter the next batch.
        if(m.collision?.merged&&!m.collision.pieces){
            m.cellEdits=new Set(m.groups.keys());
            flush(m,true);
        }
    }
    return {init,mark,flush,seed};
}
