// A sparse logical board, independent of render chunks. Palette entries are
// shared until a C# setter changes one cell. Prefabs retain their own lifecycle.
function polyTiles(M,S){
    const {v,ar,vec,add,mul,copy,color,product}=M;
    const maps=new Set(),meshes=new Map();
    const id=p=>p.x+','+p.y+','+p.z;
    const chunk=p=>Math.floor(p.x/32)+':'+Math.floor(p.y/32)+':'+p.z;
    const mapType='Tilemaps.Tilemap',limit=262144;
    const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
    const values=m=>S.values.decode('Matrix4x4',m||identity);
    const columns=m=>identity.map((_,i)=>m['m'+(i%4)+Math.floor(i/4)]);
    const tint=c=>c?color(...c):color();
    const rgb=(a,b)=>color(a.r*b.r,a.g*b.g,a.b*b.b,a.a*b.a);
    const grid=m=>S.grid.owner(m.$node)||S.grid.fallback;
    const center=(m,p)=>S.grid.local(grid(m),add(p,m.tileAnchor));
    const sample=(m,p)=>m.cells.get(id(p));
    const tile=(m,p)=>sample(m,p)?.tile||null;
    const transform=(mat,x,y,z=0)=>mat?v(mat[0]*x+mat[4]*y+mat[8]*z+mat[12],
        mat[1]*x+mat[5]*y+mat[9]*z+mat[13],mat[2]*x+mat[6]*y+mat[10]*z+mat[14]):v(x,y,z);
    const apply=(mat,p)=>mat?transform(mat,p.x,p.y,p.z):p;
    function attach(n,data){
        const m=n.tilemap=S.attach(n,mapType);
        m.$enabled=data.enabled!==false;
        m.origin=vec(data.origin);m.size=vec(data.size);m.tileAnchor=vec(data.anchor);
        m.color=color(...data.color);m.animationFrameRate=data.frameRate;
        m.sort=data.sort;m.orientation=data.orientation;
        m.cells=new Map();m.groups=new Map();m.dirty=new Set();m.parts=new Map();
        m.animated=new Set();m.prefabs=new Set();m.radius=0;m.clock=0;m.revision=0;
        maps.add(m);
    }
    function hydrate(m,remap){
        const data=m.$node.raw.tiles;
        S.tileCollision?.init(m);
        const palette=data.copied?data.palette:S.decode(data.palette,remap);
        for(const [x,y,z,count,i] of data.runs){
            if(count<0||count+m.cells.size>limit||!palette[i])throw Error('Invalid tile run');
            const entry=palette[i];
            for(let j=0;j<count;j++){
                const p=v(x+j,y,z),cell=create(m,p,entry.asset);
                cell.entry=entry;
                if(!entry.frames&&entry.asset?.frames)entry.frames=entry.asset.frames;
                if(!entry.frames&&entry.asset?.rules?.length){
                    const rule=entry.asset.rules.find(r=>r.frames?.includes(entry.sprite));
                    if(rule){entry.frames=rule.frames;entry.speed=rule.speed}
                }
                if(entry.prefab)m.prefabs.add(cell);
                if(entry.frames?.length)m.animated.add(cell);
            }
        }
        S.tileCollision?.seed(m);
    }
    function snapshot(m){
        const data={copied:true,enabled:m.$enabled,origin:ar(m.origin),size:ar(m.size),anchor:ar(m.tileAnchor),color:ar(m.color),
            frameRate:m.animationFrameRate,sort:m.sort,orientation:m.orientation,palette:[],runs:[]};
        for(const c of m.cells.values()){
            data.runs.push([...ar(c.p),1,data.palette.length]);
            data.palette.push({...c.entry,asset:c.tile});
        }
        return data;
    }
    function create(m,p,asset){
        const key=id(p),group=chunk(p),cell={p:copy(p),tile:asset,group,entry:null};
        m.cells.set(key,cell);
        let list=m.groups.get(group);
        if(!list)m.groups.set(group,list=new Set());
        list.add(cell);m.dirty.add(group);
        if(asset?.radius>m.radius)m.radius=asset.radius;
        return cell;
    }
    function release(m){maps.delete(m)}
    function updateInstance(m,c,move=false){
        if(!m.populated)return;
        const obj=c.entry.prefab?.$node;
        if(c.instance&&(c.source!==obj||c.instance.dead)){
            S.dispose(c.instance);c.instance=null;
        }
        if(!obj)return;
        const configure=n=>{
            n.tileInstance=true;
            const matrix=c.entry.matrix;
            n.p=add(center(m,c.p),apply(m.orientation,transform(matrix,0,0)));
            if(matrix){
                const mat=values(matrix);
                n.q=product(S.values.call('Matrix4x4','get_rotation',mat,[]),obj.q);
                n.s=mul(S.values.call('Matrix4x4','get_lossyScale',mat,[]),obj.s);
            }else{n.q=copy(obj.q);n.s=copy(obj.s)}
        };
        if(!c.instance){
            c.source=obj;
            c.instance=S.duplicate(obj,[m.$node.components.Transform,false],configure);
        }else if(move)configure(c.instance);
    }
    function startup(m,c){
        const method=S.doc.types?.[c.tile?.$type]?.$StartUp;
        if(method!=null&&!c.started&&m.populated){
            c.started=true;
            S.run(method,[c.tile,copy(c.p),m,c.instance?.components.GameObject||null]);
        }
    }
    function populate(m){
        m.populated=true;
        for(const c of m.cells.values()){
            const hooks=S.doc.types?.[c.tile?.$type];
            if(hooks?.$GetTileData!=null)resolve(m,c);
            else if(c.entry.prefab)updateInstance(m,c);
        }
        // All cells are visible through ITilemap before any StartUp callback.
        // A callback can change the same map, so preserve the current batch.
        for(const c of Array.from(m.cells.values()))if(sample(m,c.p)===c)startup(m,c);
    }
    function invalidate(m,collision=true){
        if(collision)S.tileCollision?.mark(m);
        for(const key of m.groups.keys())m.dirty.add(key);
        for(const c of m.prefabs)updateInstance(m,c,true);
    }
    function invalidateGrid(g){for(const m of maps)if(grid(m)===g)invalidate(m)}
    // Offsets are transformed with the same rotation or reflection as the
    // selected image. Rule order and explicit "not this tile" tests matter.
    const rotations=[[1,0,0,1],[0,-1,1,0],[-1,0,0,-1],[0,1,-1,0]];
    const mirrorX=[-1,0,0,1],mirrorY=[1,0,0,-1];
    function variants(mode){
        if(mode==='Rotated')return rotations;
        if(mode==='MirrorXY')return [rotations[0],rotations[2],mirrorX,mirrorY];
        if(mode==='MirrorX'||mode==='MirrorY')return [rotations[0],mode==='MirrorX'?mirrorX:mirrorY];
        if(mode==='RotatedMirror')return rotations.concat(rotations.map(([a,b,c,d])=>[-a,-b,c,d]));
        return [rotations[0]];
    }
    function select(m,p,t){
        const method=S.doc.types?.[t.$type]?.$GetTileData;
        if(method!=null){
            const receiver={entry:{sprite:null,gameObject:null,color:color(),transform:values(),flags:0,colliderType:0}};
            S.run(method,[t,copy(p),m,S.ref(receiver,'entry')]);
            const d=receiver.entry;
            return {asset:t,sprite:d.sprite?.index??-1,matrix:columns(d.transform),color:ar(d.color),
                flags:d.flags,collider:d.colliderType,prefab:d.gameObject};
        }
        for(const r of t.rules||[]){
            const a=r.test;
            for(const transform of variants(r.mode)){
                const [xx,xy,yx,yy]=transform;
                let match=true;
                for(let k=0;k<a.length;k+=3){
                    const dx=a[k],dy=a[k+1];
                    const at=tile(m,v(p.x+xx*dx+yx*dy,p.y+xy*dx+yy*dy,p.z));
                    if((at===t)!==(a[k+2]===1)){match=false;break}
                }
                if(!match)continue;
                const matrix=transform===rotations[0]?null:[xx,xy,0,0,yx,yy,0,0,0,0,1,0,0,0,0,1];
                const variant=Math.abs(Math.imul(p.x,73856093)^Math.imul(p.y,19349663));
                const sprite=r.variants?.length?r.variants[variant%r.variants.length]:r.sprite;
                return {...r,asset:t,flags:t.flags,sprite,matrix};
            }
        }
        return {asset:t,sprite:t.sprite,matrix:t.matrix,color:t.color,collider:t.collider,flags:t.flags,
            prefab:t.prefab,frames:t.frames,speed:t.speed};
    }
    function resolve(m,c){
        if(!c?.tile)return;
        const entry=select(m,c.p,c.tile);
        S.tileCollision?.mark(m,c.group);
        c.entry=entry;
        if(entry.frames?.length)m.animated.add(c);else m.animated.delete(c);
        if(entry.prefab)m.prefabs.add(c);else m.prefabs.delete(c);
        updateInstance(m,c,true);
        m.dirty.add(c.group);
    }
    function change(m,c,fields){
        if(!c)return;
        if(m.collision&&(fields.collider!==undefined&&fields.collider!==c.entry.collider||
            fields.matrix?.some((x,i)=>x!==(c.entry.matrix||identity)[i])))S.tileCollision.mark(m,c.group);
        c.entry={...c.entry,...fields};
        m.dirty.add(c.group);
        if(fields.matrix)updateInstance(m,c,true);
    }
    function expand(m,p){
        for(const k of ['x','y','z']){
            const start=m.origin[k],end=Math.max(start+m.size[k],p[k]+1);
            m.origin[k]=Math.min(start,p[k]);
            m.size[k]=end-m.origin[k];
        }
    }
    function replace(m,positions,tiles,constant=false){
        if(!constant&&positions.length!==tiles.length)throw S.exception('Tile position and tile counts differ');
        const pending=new Set();
        if(positions.length>limit)throw S.exception('Tile edit exceeds cell budget');
        for(let i=0;i<positions.length;i++){
            const p=positions[i],key=id(p),t=constant?tiles:tiles[i],old=m.cells.get(key);
            if(old){
                if(old.instance)S.dispose(old.instance);
                m.cells.delete(key);m.animated.delete(old);m.prefabs.delete(old);
                const group=m.groups.get(old.group);group.delete(old);
                if(!group.size)m.groups.delete(old.group);
                m.dirty.add(old.group);
                S.tileCollision?.mark(m,old.group);
            }
            if(t){
                if(m.cells.size>=limit)throw S.exception('Tilemap capacity exceeded');
                expand(m,p);create(m,p,t);
            }
        }
        const r=m.radius;
        for(const p of positions){
            const here=sample(m,p);
            if(here)pending.add(here);
            for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){
                const c=sample(m,v(p.x+dx,p.y+dy,p.z));
                if(c?.tile?.rules?.length)pending.add(c);
            }
        }
        for(const c of pending)resolve(m,c);
        for(const c of pending)if(sample(m,c.p)===c)startup(m,c);
    }
    function region(p,d){
        const total=d.x*d.y*d.z;
        if(d.x<0||d.y<0||d.z<0||!Number.isSafeInteger(total)||total>limit)throw S.exception('Tile block outside capacity');
        const out=[];
        for(let i=0;i<total;i++)out.push(v(p.x+(i%d.x),p.y+(Math.floor(i/d.x)%d.y),p.z+Math.floor(i/(d.x*d.y))));
        return out;
    }
    function flood(m,p,t){
        const from=tile(m,p);
        if(t===from)return;
        const todo=[p],seen=new Set([id(p)]);
        for(let i=0;i<todo.length;i++){
            const cur=todo[i];
            for(const delta of [v(1),v(-1),v(0,1),v(0,-1)]){
                const next=add(cur,delta),key=id(next);
                if(seen.has(key)||next.x<m.origin.x||next.y<m.origin.y||
                    next.x>=m.origin.x+m.size.x||next.y>=m.origin.y+m.size.y||tile(m,next)!==from)continue;
                if(todo.length>=limit)throw S.exception('Flood fill exceeds tile capacity');
                seen.add(key);todo.push(next);
            }
        }
        replace(m,todo,t,true);
    }
    function used(m,sprite){
        const out=new Set();
        for(const c of m.cells.values()){
            const item=sprite?S.visual.sprites[c.entry.sprite]:c.tile;
            if(item)out.add(item);
        }
        return Array.from(out);
    }
    function call(type,name,m,args,generic){
        const [a,b,c,d,e,f]=args;
        const p=name.slice(4);
        if(type==='Tilemaps.TilemapCollider2D'){
            const board=m.$node.tilemap;
            if(name==='ProcessTilemapChanges')return S.tileCollision?.flush(board);
            if(name==='get_hasTilemapChanges')return +!!board?.cellEdits;
            if(name.startsWith('get_'))return m.shape[p]??0;
            m.shape[p]=Math.max(0,a);
            if(p==='extrusionFactor'&&m.shape.merged)S.composites?.changed(m.shape);
            return;
        }
        if(type==='Tilemaps.TileBase'){
            if(name==='StartUp')return 1;
            if(name==='RefreshTile')return resolve(b,sample(b,a));
            if(name==='GetTileData')return;
        }
        if(type==='Tilemaps.TileData'){
            if(name.startsWith('get_'))return copy(m[p]);
            m[p]=copy(a);return;
        }
        if(type==='Tilemaps.ITilemap'&&name==='GetComponent')return S.component(m.$node,generic);
        if(type==='Tilemaps.Tile'){
            const key=p==='transform'?'matrix':p==='gameObject'?'prefab':p==='colliderType'?'collider':p;
            if(name.startsWith('get_')){
                if(key==='sprite')return S.visual.sprites[m.sprite]||null;
                if(key==='color')return tint(m.color);
                if(key==='matrix')return values(m.matrix);
                return m[key]??null;
            }
            m[key]=key==='sprite'?a?.index??-1:key==='color'?ar(a):key==='matrix'?columns(a):a;
            return;
        }
        if(name==='GetCellCenterWorld'||name==='GetCellCenterLocal')return S.grid.call(type,name,m,args);
        if(name==='get_layoutGrid')return S.grid.owner(m.$node);
        if(name==='get_cellBounds')return S.values.decode('BoundsInt',[...ar(m.origin),...ar(m.size)]);
        if(name==='get_localBounds')return S.grid.bounds(grid(m),m.origin,m.size);
        if(name.startsWith('get_'))return copy(m[p]);
        if(name.startsWith('set_')){m[p]=copy(a);invalidate(m,p==='tileAnchor');return}
        if(name.startsWith('GetUsed')){
            const list=used(m,name.includes('Sprites'));
            if(name.endsWith('Count'))return list.length;
            const count=Math.min(a.length,list.length);
            for(let i=0;i<count;i++)a[i]=list[i];
            return count;
        }
        switch(name){
            case 'SetTile':return replace(m,[a],[b]);
            case 'SetTiles':return replace(m,a,b);
            case 'SetTilesBlock':return replace(m,region(a.position,a.size),b);
            case 'GetTilesBlock':return region(a.position,a.size).map(p=>tile(m,p));
            case 'RefreshAllTiles':for(const c of m.cells.values())resolve(m,c);return;
            case 'SwapTile':return replace(m,Array.from(m.cells.values()).filter(c=>c.tile===a).map(c=>c.p),b,true);
            case 'ContainsTile':return +used(m,false).includes(a);
            case 'ClearAllTiles':
                for(const c of m.prefabs)if(c.instance)S.dispose(c.instance);
                if(m.cells.size)S.tileCollision?.mark(m);
                m.cells.clear();m.parts.clear();m.groups.clear();m.dirty.clear();m.animated.clear();m.prefabs.clear();
                m.size=v(0,0,1);m.origin=v();m.revision++;return;
            case 'CompressBounds':{
                const first=m.cells.values().next().value;
                m.origin=first?copy(first.p):v();m.size=first?v(1,1,1):v(0,0,1);
                for(const cell of m.cells.values())expand(m,cell.p);
                return;
            }
            case 'FloodFill':return flood(m,a,b);
            case 'BoxFill':
                return replace(m,region(v(a.x+c,a.y+d,a.z),v(e-c+1,f-d+1,1)),b,true);
        }
        const cell=sample(m,a),entry=cell?.entry;
        switch(name){
            case 'GetTile':{
                const t=cell?.tile||null;
                return !generic||generic==='Tilemaps.TileBase'||generic===t?.$type?t:null;
            }
            case 'HasTile':return +!!cell;
            case 'GetSprite':return S.visual.sprites[entry?.sprite]||null;
            case 'GetTransformMatrix':return values(entry?.matrix);
            case 'SetTransformMatrix':if(!(entry?.flags&2))change(m,cell,{matrix:columns(b)});return;
            case 'GetColor':return tint(entry?.color);
            case 'SetColor':if(!(entry?.flags&1))change(m,cell,{color:ar(b)});return;
            case 'GetTileFlags':return entry?.flags||0;
            case 'SetTileFlags':return change(m,cell,{flags:b});
            case 'AddTileFlags':return change(m,cell,{flags:entry?.flags|b});
            case 'RemoveTileFlags':return change(m,cell,{flags:entry?.flags&~b});
            case 'GetColliderType':return entry?.collider||0;
            case 'SetColliderType':return change(m,cell,{collider:b});
            case 'GetObjectToInstantiate':return entry?.prefab||null;
            case 'GetInstantiatedObject':return cell?.instance?.components.GameObject||null;
            case 'RefreshTile':return resolve(m,cell);
        }
        throw Error(type+'.'+name);
    }
    function tick(){
        for(const m of maps)if(m.cellEdits)S.tileCollision.flush(m);
        for(const m of maps)if(m.animated.size&&S.active(m.$node)){
            m.clock+=S.time.deltaTime*m.animationFrameRate;
            for(const c of m.animated){
                const e=c.entry,frames=e.frames;
                const sprite=frames[Math.abs(Math.floor(m.clock*(e.speed||1)))%frames.length];
                if(e.sprite!==sprite)change(m,c,{sprite});
            }
        }
    }
    function chunkBounds(part){
        const data=part.vertices;
        if(!data.length)return null;
        let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
        for(let i=0;i<data.length;i+=12){
            // Vertex Z is already in the Lens basis. Visibility uses Unity.
            const x=data[i],y=data[i+1],z=-data[i+2];
            x0=Math.min(x0,x);x1=Math.max(x1,x);
            y0=Math.min(y0,y);y1=Math.max(y1,y);
            z0=Math.min(z0,z);z1=Math.max(z1,z);
        }
        return {center:[(x0+x1)*.5,(y0+y1)*.5,(z0+z1)*.5],size:[x1-x0,y1-y0,z1-z0]};
    }
    // Build only modified 32x32 regions, grouped by texture and split
    // before a 16-bit index would overflow. Vertices are in Lens handedness.
    function geometry(m,decode){
        if(!m.dirty.size)return m.parts;
        const horizontal=m.sort&1?-1:1,vertical=m.sort&2?-1:1;
        for(const key of m.dirty){
            const prefix=key+'|';
            for(const k of m.parts.keys())if(k.startsWith(prefix))m.parts.delete(k);
            const cells=m.groups.get(key);
            if(!cells)continue;
            const groups=new Map();
            const order=(a,b)=>(a.p.y-b.p.y)*vertical||(a.p.x-b.p.x)*horizontal;
            for(const cell of Array.from(cells).sort(order)){
                const entry=cell.entry;
                if(!entry)continue;
                const sprite=S.visual.sprites[entry.sprite];
                if(!sprite)continue;
                let mesh=meshes.get(sprite.mesh);
                if(!mesh){mesh=decode(sprite.mesh);meshes.set(sprite.mesh,mesh)}
                const image=sprite.texture,raw=mesh.vertices;
                const material=(sprite.mask?image+'@'+sprite.mask:image)+(sprite.normal?'#'+sprite.normal:'');
                let part=groups.get(material);
                if(!part||part.vertices.length/12+raw.length/8>65535){
                    part={vertices:[],indices:[],texture:image,mask:sprite.mask,normal:sprite.normal,slot:part?part.slot+1:0};
                    groups.set(material,part);m.parts.set(prefix+material+'|'+part.slot,part);
                }
                const offset=part.vertices.length/12,paint=rgb(m.color,tint(entry.color));
                const at=center(m,cell.p);
                for(let i=0;i<raw.length;i+=8){
                    const pos=apply(m.orientation,transform(entry.matrix,raw[i],raw[i+1],-raw[i+2]));
                    part.vertices.push(at.x+pos.x,at.y+pos.y,-at.z-pos.z,0,0,1,raw[i+6],raw[i+7],
                        paint.r,paint.g,paint.b,paint.a);
                }
                for(const k of mesh.indices)part.indices.push(offset+k);
            }
        }
        if(S.visibility)for(const part of m.parts.values())if(part.bounds===undefined)part.bounds=chunkBounds(part);
        m.dirty.clear();m.revision++;
        return m.parts;
    }
    return {attach,hydrate,snapshot,release,populate,invalidateGrid,geometry,tick,call};
}
