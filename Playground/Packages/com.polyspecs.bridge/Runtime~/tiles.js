// A sparse logical board, independent of render chunks. Palette entries are
// shared until a C# setter changes one cell. Prefabs retain their own lifecycle.
function polyTiles(M,S){
    const {v,ar,vec,add,mul,copy,color,product}=M;
    const maps=new Set(),meshes=new Map();
    const id=p=>p.x+','+p.y+','+p.z;
    const chunk=p=>Math.floor(p.x/32)+':'+Math.floor(p.y/32)+':'+p.z;
    const mapType='Tilemaps.Tilemap',limit=262144;
    const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
    const orientations=[null, // XY
        [1,0,0,0,0,0,1,0,0,-1,0,0,0,0,0,1], // XZ
        [0,1,0,0,1,0,0,0,0,0,-1,0,0,0,0,1], // YX
        [0,1,0,0,0,0,1,0,1,0,0,0,0,0,0,1], // YZ
        [0,0,1,0,1,0,0,0,0,1,0,0,0,0,0,1], // ZX
        [0,0,1,0,0,1,0,0,-1,0,0,0,0,0,0,1], // ZY
    ];
    const entity=t=>t?S.entityId(t):{$type:'EntityId',$struct:true,[S.doc.entityBits===64?'m_rawData':'m_Data']:0};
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
        m.orientationMode=data.orientationMode??(m.orientation?6:0);
        m.custom=m.orientationMode===6?m.orientation:data.custom||null;
        m.cells=new Map();m.groups=new Map();m.regions=new Map();m.dirty=new Set();m.parts=new Map();
        m.pages=new Map();m.expiry=Infinity;
        m.epochs=new Map();m.animated=new Set();m.prefabs=new Set();m.unscaled=0;m.clock=0;m.revision=0;
        const r=data.renderer||n.raw.tileRenderer||{};
        m.renderer={maxChunkCount:32,maxFrameAge:64,mode:0,detectChunkCullingBounds:0,maskInteraction:0,...r,
            chunkSize:vec(r.chunkSize||[32,32,32]),chunkCullingBounds:vec(r.chunkCullingBounds||[0,0,0])};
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
                if(entry.prefab)m.prefabs.add(cell);
                if(entry.frames?.length)startAnimation(m,cell);
            }
        }
        S.tileCollision?.seed(m);
    }
    function snapshot(m){
        const data={copied:true,enabled:m.$enabled,origin:ar(m.origin),size:ar(m.size),anchor:ar(m.tileAnchor),color:ar(m.color),
            frameRate:m.animationFrameRate,sort:m.sort,orientation:m.orientation,orientationMode:m.orientationMode,custom:m.custom,palette:[],runs:[]};
        data.renderer={...m.renderer,chunkSize:ar(m.renderer.chunkSize),chunkCullingBounds:ar(m.renderer.chunkCullingBounds)};
        for(const c of m.cells.values()){
            data.runs.push([...ar(c.p),1,data.palette.length]);
            data.palette.push({...c.entry,asset:c.tile});
        }
        return data;
    }
    // Rendering and physics partition the board independently. A renderer
    // mode or chunk-size change must not invalidate a collider or its contacts.
    function register(m,c){
        const p=c.p,s=m.renderer.chunkSize;
        const key=c.region=Math.floor(p.x/Math.max(1,s.x))+':'+Math.floor(p.y/Math.max(1,s.y))+':'+Math.floor(p.z/Math.max(1,s.z));
        let list=m.regions.get(key);
        if(!list)m.regions.set(key,list=new Set());
        list.add(c);m.dirty.add(key);m.sequence=null;
    }
    function regroup(m){
        m.regions.clear();m.parts.clear();m.pages.clear();m.expiry=Infinity;m.dirty.clear();m.sequence=null;
        for(const c of m.cells.values()){
            c.unit=null;register(m,c);
        }
        m.revision++;
    }
    function cellOrder(m,a,b){
        return b.z-a.z||(a.y-b.y)*(m.sort&2?-1:1)||(a.x-b.x)*(m.sort&1?-1:1);
    }
    // Pass cell centers to the same sorting pass as SpriteRenderer. Sorting
    // groups remain atomic. No scene objects are allocated for tile sprites.
    function enqueue(m,list,measure){
        const n=m.$node;
        m.sequence||=[];m.sequence.length=0;
        for(const c of m.cells.values()){
            const e=c.entry,sprite=e&&S.visual.sprites[e.image??e.sprite];
            if(!sprite)continue;
            const u=c.unit||={board:m,cell:c};
            u.instance=n.instance;u.sortLayer=n.sortLayer;u.order=n.order;
            const d=sprite.center||[0,0,0];
            u.dist=measure?measure(n,add(center(m,c.p),apply(m.orientation,transform(e.matrix,d[0],d[1],d[2])))):0;
            list.push(u);
        }
    }
    function assignOrder(unit,order,light){
        const m=unit.board,n=m.$node;
        if(!m.sequence.length){
            n.drawOrder=order;n.lightLayer=light;
        }
        if(unit.drawOrder!==order)m.dirty.add(unit.cell.region);
        unit.drawOrder=order;
        m.sequence.push(unit.cell);
    }
    function create(m,p,asset){
        const key=id(p),group=chunk(p),cell={p:copy(p),tile:asset,group,entry:null};
        m.cells.set(key,cell);
        let list=m.groups.get(group);
        if(!list)m.groups.set(group,list=new Set());
        list.add(cell);register(m,cell);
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
    // Unity caches the implicit context per Tilemap. An explicitly
    // constructed ITilemap wraps the same board but has its own identity.
    const context=m=>m.context||={$type:'Tilemaps.ITilemap',board:m};
    function startup(m,c){
        const method=S.doc.types?.[c.tile?.$type]?.$StartUp;
        if(method!=null&&!c.started&&m.populated){
            c.started=true;
            S.run(method,[c.tile,copy(c.p),context(m),c.instance?.components.GameObject||null]);
        }
    }
    function populate(m){
        m.populated=true;
        for(const c of m.cells.values()){
            const hooks=S.doc.types?.[c.tile?.$type];
            if(hooks?.$GetTileData!=null||hooks?.$GetTileAnimationData!=null)resolve(m,c);
            else if(c.entry.prefab)updateInstance(m,c);
        }
        // All cells are visible through ITilemap before any StartUp callback.
        // A callback can change the same map, so preserve the current batch.
        for(const c of Array.from(m.cells.values()))if(sample(m,c.p)===c)startup(m,c);
    }
    function invalidate(m,collision=true){
        if(collision)S.tileCollision?.mark(m);
        for(const key of m.regions.keys())m.dirty.add(key);
        for(const c of m.prefabs)updateInstance(m,c,true);
    }
    function invalidateGrid(g){for(const m of maps)if(grid(m)===g)invalidate(m)}
    // A Tile uses the same data path whether it is placed by the scene, created
    // by a script, or used as the base of a player-authored ScriptableObject.
    function tileFields(t){
        return {sprite:S.visual.sprites[t.sprite]||t.m_Sprite||null,color:t.color?tint(t.color):copy(t.m_Color)||color(),
            transform:t.matrix?values(t.matrix):copy(t.m_Transform)||values(),
            flags:t.flags??t.m_Flags??1,colliderType:t.collider??t.m_ColliderType??1,
            gameObject:t.prefab??t.m_InstancedGameObject??null};
    }
    function select(m,p,t){
        const hooks=S.doc.types?.[t.$type],method=hooks?.$GetTileData;
        let d;
        if(method!=null){
            const box={data:{sprite:null,gameObject:null,color:color(),transform:values(),flags:0,colliderType:0}};
            S.run(method,[t,copy(p),context(m),S.ref(box,'data')]);
            d=box.data;
        }else if(t.$type==='Tilemaps.Tile'||S.matches(t,'Tilemaps.Tile')||t.sprite!==undefined)d=tileFields(t);
        else d={color:color(),transform:values(),flags:0,colliderType:0};
        const entry={asset:t,sprite:d.sprite?.index??-1,matrix:d.transform?columns(d.transform):null,color:ar(d.color||color()),
            flags:d.flags||0,collider:d.colliderType||0,prefab:d.gameObject};
        if(hooks?.$GetTileAnimationData!=null){
            const box={data:{animatedSprites:null,animationSpeed:0,animationStartTime:0,flags:0}};
            if(S.run(hooks.$GetTileAnimationData,[t,copy(p),context(m),S.ref(box,'data')])){
                const a=box.data;
                if(a.animatedSprites?.length){
                    entry.frames=a.animatedSprites.map(x=>x?.index??-1);
                    entry.speed=a.animationSpeed;
                    entry.start=a.animationStartTime;
                    entry.animationFlags=a.flags;
                }
            }
        }
        return entry;
    }
    function refresh(m,p){
        const c=sample(m,p);
        if(!c)return;
        if(m.refreshing)m.refreshing.add(c);
        else resolve(m,c);
    }
    // Notify both the outgoing and incoming types after applying the whole
    // batch. ITilemap.RefreshTile schedules a cell, never recursively calls
    // its TileBase.RefreshTile. Each requested position resolves once.
    function dispatch(m,p,t){
        const method=S.doc.types?.[t?.$type]?.$RefreshTile;
        if(method!=null)S.run(method,[t,copy(p),context(m)]);
        else refresh(m,p);
    }
    function resolve(m,c){
        if(!c?.tile||sample(m,c.p)!==c)return;
        const entry=select(m,c.p,c.tile);
        if(sample(m,c.p)!==c)return;
        S.tileCollision?.mark(m,c.group);
        // Refresh re-evaluates the asset, but an unlocked field belongs
        // to the painted cell. Identity and white are valid overrides too.
        const prior=c.entry;
        if(prior&&!prior.fresh){
            if(!(entry.flags&1))entry.color=prior.color;
            if(!(entry.flags&2))entry.matrix=prior.matrix;
        }
        c.entry=entry;
        if(entry.frames?.length)startAnimation(m,c);else stopAnimation(m,c);
        if(entry.prefab)m.prefabs.add(c);else m.prefabs.delete(c);
        updateInstance(m,c,true);
        m.dirty.add(c.region);
    }
    function change(m,c,fields){
        if(!c)return;
        if(m.collision&&(fields.collider!==undefined&&fields.collider!==c.entry.collider||
            fields.matrix?.some((x,i)=>x!==(c.entry.matrix||identity)[i])))S.tileCollision.mark(m,c.group);
        c.entry={...c.entry,...fields};
        m.dirty.add(c.region);
        if(fields.matrix)updateInstance(m,c,true);
    }
    function expand(m,p){
        for(const k of ['x','y','z']){
            const start=m.origin[k],end=Math.max(start+m.size[k],p[k]+1);
            m.origin[k]=Math.min(start,p[k]);
            m.size[k]=end-m.origin[k];
        }
    }
    function remove(m,c){
        if(c.instance)S.dispose(c.instance);
        m.cells.delete(id(c.p));stopAnimation(m,c);m.prefabs.delete(c);
        const group=m.groups.get(c.group);group.delete(c);
        if(!group.size)m.groups.delete(c.group);
        m.sequence=null;
        const region=m.regions.get(c.region);region.delete(c);
        if(!region.size)m.regions.delete(c.region);
        m.dirty.add(c.region);
        S.tileCollision?.mark(m,c.group);
    }
    function replace(m,positions,tiles,constant=false,adjustments=null,ignoreLocks=false){
        if(!constant&&positions.length!==tiles.length)throw S.exception('Tile position and tile counts differ');
        if(positions.length>limit)throw S.exception('Tile edit exceeds cell budget');
        const edits=new Map();
        let total=m.cells.size;
        for(let i=0;i<positions.length;i++){
            const p=positions[i],key=id(p);
            const t=constant?tiles:tiles[i],old=m.cells.get(key);
            // Unity decides which tile identities changed against the board
            // at entry. The paint pass still visits all positions, including
            // duplicates that restored the original identity in the input.
            const earlier=edits.get(key),edit=adjustments?.[i];
            if(earlier){
                earlier.edit=edit;
                if((t||null)===(old?.tile||null))continue;
            }
            total+=+!!t-+!!(earlier?earlier.t:old);
            edits.set(key,{p,old,t,edit,cleared:!t||earlier?.cleared});
        }
        if(total>limit)throw S.exception('Tilemap capacity exceeded');
        const pending=new Set(),updates=listening()?[]:null;
        for(const {p,old,t,cleared} of edits.values()){
            if((old?.tile||null)===(t||null))continue;
            if(old)remove(m,old);
            if(t){
                expand(m,p);
                const cell=create(m,p,t);
                const previous=!cleared&&old?.entry;
                cell.entry={asset:t,sprite:-1,collider:0,flags:0,fresh:!previous,
                    color:previous?.color,matrix:previous?.matrix};
                pending.add(cell);
            }
        }
        const parent=m.refreshing;
        m.refreshing=pending;
        try{
            for(const {p,old,t} of edits.values()){
                if((old?.tile||null)===(t||null))continue;
                if(old)dispatch(m,p,old.tile);
                if(t)dispatch(m,p,t);
            }
        }finally{m.refreshing=parent}
        for(const c of pending)resolve(m,c);
        const oldEntry=updates&&adjustments?new Map():null;
        if(adjustments)for(const {p,edit} of edits.values()){
            const c=sample(m,p);
            if(!c)continue;
            if(oldEntry)oldEntry.set(c,c.entry);
            const flags=ignoreLocks?0:c.entry.flags;
            if(!(flags&1)&&edit.color)change(m,c,{color:ar(edit.color)});
            if(!(flags&2)&&edit.transform)change(m,c,{matrix:columns(edit.transform)});
        }
        if(updates)for(const {p,old,t,edit} of edits.values()){
            if((old?.tile||null)!==(t||null)){updates.push(p);continue}
            if(!t||!edit)continue;
            const cell=sample(m,p),before=oldEntry.get(old);
            if(!cell||!before)continue;
            const after=cell.entry;
            if(after.color?.some((x,i)=>x!==(before.color?.[i]??1))||
                after.matrix?.some((x,i)=>x!==(before.matrix||identity)[i]))updates.push(p);
        }
        for(const c of pending)if(sample(m,c.p)===c)startup(m,c);
        if(updates)notify(m,updates);
    }
    function replaceData(m,edits,ignore){
        return replace(m,edits.map(e=>e.position||v()),edits.map(e=>e.tile),false,edits,ignore);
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
    // Sparse APIs iterate rows first, then columns, then layers. Dense
    // GetTilesBlock has a separate x-fastest order and includes holes.
    const byCell=(p,q)=>p.y-q.y||p.x-q.x||p.z-q.z;
    const ordered=(m,from,to,bounded=false)=>{
        const backwards=!bounded&&byCell(from,to)>0;
        if(backwards)[from,to]=[to,from];
        const rows=[];
        for(const c of m.cells.values()){
            const p=c.p;
            if(bounded?inside(p,from,to):byCell(from,p)<=0&&byCell(p,to)<=0)rows.push(c);
        }
        rows.sort((a,b)=>byCell(a.p,b.p));
        if(backwards)rows.reverse();
        return rows;
    };
    const inside=(p,lo,hi)=>p.x>=lo.x&&p.x<hi.x&&p.y>=lo.y&&p.y<hi.y&&p.z>=lo.z&&p.z<hi.z;
    function interval(m,name,from,to,positions,tiles){
        const list=ordered(m,from,to);
        if(name==='GetTilesRangeCount')return list.length;
        if(!positions||!tiles)throw S.exception('Missing Tilemap output array','System.ArgumentNullException');
        const n=Math.min(list.length,positions.length,tiles.length);
        for(let i=0;i<n;i++){positions[i]=copy(list[i].p);tiles[i]=list[i].tile}
        return n;
    }
    const arrayType=mapType+'+TileArray';
    function owned(type,n,allocator,data){
        if(!Number.isInteger(n)||n<0||n>limit)throw S.exception('Tile collection outside capacity','System.ArgumentOutOfRangeException');
        const positions=type===mapType+'+PositionArray';
        return S.buffers.fromValues(type,n,allocator,positions?v():null,positions?12:8,data);
    }
    function buffer(type,name,x,a,b){
        if(name==='.ctor'){
            const value=owned(type,a,b);
            if(x)Object.assign(x,value);
            return value;
        }
        return S.buffers.fixed(type,name,x,a,b);
    }
    function arrays(m,args){
        const [bounds,positions,tiles,allocator,bounded]=args;
        const start=bounds.position,d=bounds.size;
        if(args.length===2){
            const cells=region(start,d).sort(byCell);
            return owned(arrayType,cells.length,positions,cells.map(p=>tile(m,p)));
        }
        const rows=ordered(m,start,add(start,d),!!bounded);
        const p=owned(mapType+'+PositionArray',rows.length,allocator,rows.map(c=>c.p));
        let t;
        try{t=owned(arrayType,rows.length,allocator,rows.map(c=>c.tile))}
        catch(e){S.buffers.dispose(p);throw e}
        S.write(positions,p);S.write(tiles,t);
        return rows.length;
    }
    function batch(m,p,t,colors,matrices,ignore){
        const api=S.buffers;
        const n=api.count(p);
        if(api.count(t)!==n||colors&&n!==api.count(colors)||matrices&&n!==api.count(matrices))
            throw S.exception('Inconsistent Tilemap array lengths','System.ArgumentException');
        const edits=colors||matrices?Array.from({length:n},(_,i)=>({
            color:colors?api.get(colors,i):null,transform:matrices?api.get(matrices,i):null
        })):null;
        replace(m,api.toArray(p),api.toArray(t),false,edits,ignore);
    }
    // Collect the complete operation before dispatch. Listeners can edit
    // this map again or unsubscribe during a notification.
    const events=Object.create(null);
    const listening=()=>events.tilemapTileChanged||events.tilemapPositionsChanged;
    function sendPositions(m,callback,points){
        if(!callback||!points.length)return;
        const array=S.buffers.borrow(points.map(copy),12),allocation=array.block;
        try{S.broadcast(callback,[m,array])}
        finally{allocation.live=false;allocation.data=null}
    }
    function syncTile(m,p){
        const c=sample(m,p),e=c?.entry;
        const tileData={$type:'Tilemaps.TileData',$struct:true,
            sprite:S.visual.sprites[e?.image??e?.sprite]||null,gameObject:e?.prefab||null,
            color:tint(e?.color),transform:values(e?.matrix),flags:e?.flags||0,colliderType:e?.collider||0};
        return {$type:mapType+'+SyncTile',$struct:true,position:copy(p),tile:c?.tile||null,tileData};
    }
    function notify(m,positions){
        if(!listening()||!positions.length)return;
        const points=positions.sort(byCell);
        if(events.tilemapTileChanged){
            const result=points.map(p=>syncTile(m,p));
            S.broadcast(events.tilemapTileChanged,[m,result]);
        }
        sendPositions(m,events.tilemapPositionsChanged,points);
    }
    function patch(m,cell,fields){
        if(!cell)return;
        const current=cell.entry;
        for(const key in fields){
            const before=current[key],after=fields[key];
            const defaults=key==="color"?[1,1,1,1]:identity;
            if(Array.isArray(after)?after.some((value,i)=>value!==(before||defaults)[i]):before!==after){
                change(m,cell,fields);
                if(listening())notify(m,[cell.p]);
                return;
            }
        }
    }
    function mark(m,operation){
        if(!listening())return operation(null);
        const touched=new Map();
        const result=operation(p=>touched.set(id(p),p));
        if(touched.size)notify(m,Array.from(touched.values()));
        return result;
    }
    function shape(m,p,size,erase){
        // Shift entire rows, columns and layers in sequence. Removing
        // everything first avoids overwriting a neighbour that must move.
        mark(m,touch=>{
            const old=[],fresh=[];
            const plan=Array.from(m.cells.values(),c=>({c,next:copy(c.p)})),extent=copy(m.size);
            for(const axis of ['x','y','z']){
                const n=size[axis],start=p[axis],lo=m.origin[axis],max=lo+extent[axis];
                if(!n||start<lo||start>=max)continue;
                if(n<0||!Number.isInteger(n))throw S.exception('Negative cell count','System.ArgumentOutOfRangeException');
                extent[axis]+=erase?-Math.min(n,max-start):n;
                if(extent[axis]>2147483647||lo+extent[axis]>2147483647)throw S.exception('Tilemap bounds overflow');
                for(const row of plan){
                    const at=row.next;
                    if(!at||at[axis]<start)continue;
                    if(touch)touch(copy(at));
                    if(erase&&at[axis]<start+n)row.next=null;
                    else {
                        at[axis]+=erase?-n:n;
                        if(touch)touch(copy(at));
                    }
                }
            }
            for(const {c,next} of plan){
                if(next&&byCell(c.p,next)===0)continue;
                old.push(c);remove(m,c);
            }
            m.size=extent;
            for(const {c,next} of plan){
                if(!next||byCell(c.p,next)===0)continue;
                const moved=create(m,next,c.tile);
                moved.entry=c.entry;
                fresh.push(moved);
            }
            rebuild(m,old,fresh);
        });
    }
    function trim(m){
        const first=m.origin,last=add(first,m.size),gone=[];
        for(const c of m.cells.values())if(!inside(c.p,first,last)){remove(m,c);gone.push(c)}
        rebuild(m,gone,[]);
        if(listening())notify(m,gone.map(c=>c.p));
    }
    function rebuild(m,old,fresh){
        if(!old.length)return;
        const targets=new Set(fresh),prior=m.refreshing;
        m.refreshing=targets;
        try{
            for(const c of old)dispatch(m,c.p,c.tile);
            for(const c of fresh)dispatch(m,c.p,c.tile);
        }finally{m.refreshing=prior}
        for(const c of targets)resolve(m,c);
        for(const c of fresh)if(sample(m,c.p)===c)startup(m,c);
    }
    function call(type,name,m,args,generic){
        const [a,b,c,d,e,f]=args;
        const p=name.slice(4);
        if(type.startsWith(mapType+'+')){
            if(type===mapType+'+SyncTile')return copy(m[p]);
            return buffer(type,name,m,a,b);
        }
        if(type==='Tilemaps.TilemapRenderer'){
            const n=m.$node,owner=n.tilemap,info=owner.renderer;
            if(name==='SetShaderUserValue'){n.shaderUser=a>>>0;return}
            if(name==='GetShaderUserValue')return n.shaderUser??n.raw.shaderUser??info.shaderUserValue??0;
            if(name==='get_sortOrder')return owner.sort;
            if(name==='set_sortOrder'){owner.sort=a;invalidate(owner,false);return}
            if(name.startsWith('get_'))return copy(info[p]);
            if(name.startsWith('set_')){
                info[p]=copy(a);
                if(p==='maskInteraction'){
                    if(S.spriteMasks)S.spriteMasks.call(n,name,m,a);
                    else n.maskInteraction=a;
                    return;
                }
                if(p==='maxFrameAge'||p==='maxChunkCount')owner.revision++;
                else if(p==='mode'||p==='chunkSize')regroup(owner);
                else if(p==='detectChunkCullingBounds'||p==='chunkCullingBounds')invalidate(owner,false);
                return;
            }
        }
        if(type==='Tilemaps.ITilemap'){
            if(name==='.ctor'){
                if(!a)throw S.exception('Argument tilemap cannot be null','System.ArgumentNullException');
                return Object.assign(m||{},{$type:type,board:a});
            }
            if(name==='op_Implicit'){
                if(!a)throw S.exception('Missing Tilemap','System.NullReferenceException');
                return context(a);
            }
            m=m.board||m;
            if(name==='RefreshTiles'){
                for(let i=0;i<S.buffers.count(a);i++)refresh(m,S.buffers.get(a,i));
                return;
            }
        }
        if(type===mapType&&(name.startsWith('add_')||name.startsWith('remove_'))){
            const event=name.slice(name.indexOf('_')+1);
            events[event]=S.combine(events[event],a,name.startsWith('remove_'));return;
        }
        if(type==='Tilemaps.TilemapCollider2D'){
            const board=m.$node.tilemap;
            if(name==='get_useDelaunayMesh')return +!!m.shape.useDelaunayMesh;
            if(name==='set_useDelaunayMesh'){
                if(!!m.shape.useDelaunayMesh===!!a)return;
                m.shape.useDelaunayMesh=!!a;
                // Changing decomposition immediately regenerates the
                // collider. Unity does not queue a new tile edit.
                S.tileCollision?.mark(board);
                S.tileCollision?.flush(board);
                return;
            }
            if(name==='ProcessTilemapChanges')return S.tileCollision?.flush(board);
            if(name==='get_hasTilemapChanges')return +!!board?.cellEdits;
            if(name.startsWith('get_'))return m.shape[p]??0;
            m.shape[p]=Math.max(0,a);
            if(p==='extrusionFactor'&&m.shape.merged)S.composites?.changed(m.shape);
            return;
        }
        if(type==='Tilemaps.TileBase'||type==='Tilemaps.Tile'){
            if(name==='StartUp'||name==='GetTileAnimationData')return 0;
            if(name==='RefreshTile')return refresh(b.board||b,a);
            if(name==='OnEnable'){m.$tileId=S.entityId(m);return}
            if(name==='OnDisable')return;
            if(name==='get_cachedEntityId')return copy(m.$tileId||S.entityId(m));
            if(name==='GetTileData'){
                if(type==='Tilemaps.Tile')Object.assign(S.get(c),tileFields(m));
                return;
            }
        }
        if(type==='Tilemaps.TileChangeData'||type==='Tilemaps.TileData'||type==='Tilemaps.TileAnimationData'||type==='Tilemaps.TileAnimationEntityIdData'){
            if(p==='animatedSpritesEntityIds'){
                if(a?.block){
                    S.buffers.check(a);
                    m.ids=copy(a);
                }
                return;
            }
            if(name==='.ctor'){
                const entry={$type:type,$struct:true,position:copy(a),tile:b,color:copy(c),transform:copy(d)};
                if(m)Object.assign(m,entry);
                return entry;
            }
            if(p==='spriteEntityId'||p==='gameObjectEntityId'){
                const key=p==='spriteEntityId'?'sprite':'gameObject';
                if(name.startsWith('get_'))return entity(m[key]);
                m[key]=S.resources.call('EntityIdToObject',a);return;
            }
            const object=p==='animatedSprites'||p==='tile'||p==='sprite'||p==='gameObject';
            if(name.startsWith('get_')){
                if(object)return m[p]??null;
                if(m[p]!==undefined)return copy(m[p]);
                if(p==='position')return v();
                if(p==='color')return color(0,0,0,0);
                if(p==='transform')return values(new Array(16).fill(0));
                return 0;
            }
            m[p]=object?a:copy(a);return;
        }
        if(type==='Tilemaps.ITilemap'&&name==='GetComponent')return S.component(m.$node,generic);
        if(type==='Tilemaps.Tile'){
            if(name==='.ctor'){
                const t=m||{$type:type,$asset:true};
                t.flags=1;t.collider=1;t.sprite=-1;return t;
            }
            if(name.startsWith('get_'))return tileFields(m)[p];
            const key=p==='transform'?'matrix':p==='gameObject'?'prefab':p==='colliderType'?'collider':p;
            if(key==='sprite'){m.sprite=a?.index??-1;m.m_Sprite=a}
            else if(key==='prefab'){m.prefab=a;m.m_InstancedGameObject=a}
            else m[key]=key==='color'?ar(a):key==='matrix'?columns(a):a;
            return;
        }
        if(name==='GetCellCenterWorld'||name==='GetCellCenterLocal')return S.grid.call(type,name,m,args);
        if(name==='get_orientation')return m.orientationMode;
        if(name==='get_orientationMatrix')return values(m.orientation);
        if(name==='set_orientation'){
            if(a<0||a>6)throw S.exception('Invalid Tilemap orientation','System.ArgumentOutOfRangeException');
            m.orientationMode=a;
            m.orientation=a===6?m.custom:orientations[a];
            invalidate(m);return;
        }
        if(name==='set_orientationMatrix'){
            m.custom=columns(a);
            if(m.orientationMode===6){m.orientation=m.custom;invalidate(m)}
            return;
        }
        if(name==='get_layoutGrid')return S.grid.owner(m.$node);
        if(name==='get_cellBounds')return S.values.decode('BoundsInt',[...ar(m.origin),...ar(m.size)]);
        if(name==='get_localBounds')return S.grid.bounds(grid(m),m.origin,m.size);
        if(name.startsWith('get_'))return copy(m[p]);
        if(name.startsWith('set_')){m[p]=copy(a);invalidate(m,p==='tileAnchor');return}
        if(name==='GetTiles')return arrays(m,args);
        if(name==='GetTilesRangeNonAlloc'||name==='GetTilesRangeCount')return interval(m,name,a,b,c,d);
        if(name==='DeleteCells'||name==='InsertCells')
            return shape(m,a,args.length===2?b:v(b,c,d),name==='DeleteCells');
        if(name==='ResizeBounds')return trim(m);
        if(name.startsWith('GetUsed')){
            const list=used(m,name.includes('Sprites'));
            if(name.endsWith('Count'))return list.length;
            if(name==='GetUsedTiles'||name==='GetUsedSprites')
                return owned(name==='GetUsedTiles'?arrayType:mapType+'+SpriteArray',list.length,a,list);
            const count=Math.min(a.length,list.length);
            for(let i=0;i<count;i++)a[i]=list[i];
            return count;
        }
        switch(name){
            case 'SetTile':return typeof b==='number'||typeof b==='boolean'?replaceData(m,[a],b):replace(m,[a],[b]);
            case 'SetTiles':
                if(b?.$type===arrayType)return batch(m,a,b,c,d,e);
                return typeof b==='number'||typeof b==='boolean'?replaceData(m,a,b):replace(m,a,b);
            case 'GetTilesBlockNonAlloc':{
                const cells=region(a.position,a.size),count=Math.min(cells.length,b.length);
                for(let i=0;i<count;i++)b[i]=tile(m,cells[i]);
                return count;
            }
            case 'GetTileEntityIdsFromOffsets':{
                const length=S.buffers.count(c);
                if(length!==S.buffers.count(b))return;
                for(let i=0;i<length;i++)S.buffers.put(c,i,entity(tile(m,add(a,S.buffers.get(b,i)))));
                return;
            }
            case 'GetTileEntityIdsFromBlockOffset':{
                const block=region(add(a,b.position),b.size);
                const length=Math.min(S.buffers.count(c),block.length);
                for(let i=0;i<length;i++)S.buffers.put(c,i,entity(tile(m,block[i])));
                return;
            }
            case 'SetTilesBlock':return replace(m,region(a.position,a.size),b?.$type===arrayType?S.buffers.toArray(b):b);
            case 'GetTilesBlock':return region(a.position,a.size).map(p=>tile(m,p));
            case 'RefreshAllTiles':for(const c of m.cells.values())resolve(m,c);return;
            case 'SwapTile':return replace(m,Array.from(m.cells.values()).filter(c=>c.tile===a).map(c=>c.p),b,true);
            case 'ContainsTile':return +used(m,false).includes(a);
            case 'ClearAllTiles':
                for(const c of m.prefabs)if(c.instance)S.dispose(c.instance);
                if(m.cells.size)S.tileCollision?.mark(m);
                m.cells.clear();m.parts.clear();m.pages.clear();m.expiry=Infinity;m.groups.clear();m.regions.clear();m.sequence=null;m.dirty.clear();m.epochs.clear();m.animated.clear();m.prefabs.clear();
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
                return !generic||generic==='Tilemaps.TileBase'||generic===t?.$type||t&&S.matches(t,generic)?t:null;
            }
            case 'GetTileEntityId':return entity(cell?.tile);
            case 'GetAnimationFrameCount':return entry?.frames?.length||0;
            case 'GetAnimationFrame':return cell?.frame??-1;
            case 'SetAnimationFrame':if(entry?.frames?.length)setFrame(m,cell,b,true);return;
            case 'GetAnimationTime':return (entry?.animationFlags&2)||(cell?.ended&&entry?.animationFlags&1)?0:cell?.time||0;
            case 'SetAnimationTime':
                if(entry?.frames?.length)seekTime(m,cell,b);return;
            case 'GetTileAnimationFlags':return entry?.animationFlags||0;
            case 'SetTileAnimationFlags':if(entry?.frames?.length)patch(m,cell,{animationFlags:b});return;
            case 'AddTileAnimationFlags':if(entry?.frames?.length)patch(m,cell,{animationFlags:entry.animationFlags|b});return;
            case 'RemoveTileAnimationFlags':if(entry?.frames?.length)patch(m,cell,{animationFlags:entry.animationFlags&~b});return;
            case 'HasTile':return +!!cell;
            case 'GetSprite':return S.visual.sprites[entry?.image??entry?.sprite]||null;
            case 'GetTransformMatrix':return values(entry?.matrix);
            case 'SetTransformMatrix':if(!(entry?.flags&2))patch(m,cell,{matrix:columns(b)});return;
            case 'GetColor':return tint(entry?.color);
            case 'SetColor':if(!(entry?.flags&1))patch(m,cell,{color:ar(b)});return;
            case 'GetTileFlags':return entry?.flags||0;
            case 'SetTileFlags':return patch(m,cell,{flags:b});
            case 'AddTileFlags':return patch(m,cell,{flags:entry?.flags|b});
            case 'RemoveTileFlags':return patch(m,cell,{flags:entry?.flags&~b});
            case 'GetColliderType':return entry?.collider||0;
            case 'SetColliderType':return patch(m,cell,{collider:b});
            case 'GetObjectToInstantiate':return entry?.prefab||null;
            case 'GetInstantiatedObject':return cell?.instance?.components.GameObject||null;
            case 'RefreshTile':return refresh(m,a);
        }
        throw Error(type+'.'+name);
    }
    function startAnimation(m,c){
        const e=c.entry;
        const group=(e.animationFlags&16)?[e.animationFlags&8,e.speed??1,e.start||0,...e.frames].join(','):null;
        const before=c.groupTime;
        if(before!==group){
            detachClock(m,c);
            if(group){
                let source=m.epochs.get(group);
                if(!source){
                    source={offset:e.animationFlags&8?m.unscaled:m.clock,count:0};
                    m.epochs.set(group,source);
                }
                source.count++;
                c.groupTime=group;
            }
        }
        // SyncAnimation shares the initial epoch, not a continuously
        // rewritten frame. Later seeks are local to the individual cell.
        const time=group?(e.animationFlags&8?m.unscaled:m.clock)-m.epochs.get(group).offset:0;
        c.time=(e.start||0)+time*(e.speed??1);
        c.frame=-1;c.ended=false;
        m.animated.add(c);
    }
    function detachClock(m,c){
        if(c.groupTime){
            if(!--m.epochs.get(c.groupTime).count)m.epochs.delete(c.groupTime);
            c.groupTime=null;
        }
    }
    function stopAnimation(m,c){
        if(m.animated.delete(c)){
            detachClock(m,c);
            c.time=0;c.frame=-1;c.ended=false;
        }
    }
    function setFrame(m,c,frame,seek){
        const e=c.entry,count=e.frames?.length;
        if(!count)return;
        const rate=m.animationFrameRate||0;
        const index=Math.max(0,frame)%count;
        if(seek){c.time=rate?index/rate:0;c.ended=false}
        c.frame=index;
        const sprite=e.frames[index];
        if(e.image!==sprite){
            change(m,c,{image:sprite});
            if((e.animationFlags&4)&&m.collision)S.tileCollision.mark(m,c.group);
        }
    }
    function seekTime(m,c,value){
        const rate=m.animationFrameRate,count=c.entry.frames.length;
        c.ended=false;
        c.time=rate>0?value%(count/rate):value;
        setFrame(m,c,Math.floor(Math.fround(c.time*rate)),false);
    }
    function animate(m,c,dt,finished,first){
        const e=c.entry,flags=e.animationFlags||0;
        const delta=flags&8?S.time.unscaledDeltaTime:dt;
        const speed=e.speed??1,rate=m.animationFrameRate;
        c.time+=delta*speed;
        if(!(rate>0)||c.ended&&flags&1)return;
        c.ended=false;
        // The player advances its clock before the first rendered frame.
        // Keep GetTileData's sprite until the renderer has submitted it.
        if(first||flags&2)return;
        const count=e.frames.length;
        let frame=Math.floor(Math.fround(c.time*rate));
        if(frame>=count){
            if(flags&1){
                c.ended=true;
                setFrame(m,c,count-1,false);
                if(finished)finished.push(c.p);
                return;
            }
            const duration=count/rate;
            c.time=Math.max(0,c.time-duration*Math.floor(frame/count));
            frame%=count;
        }
        if(frame!==c.frame)setFrame(m,c,frame,false);
    }
    function tick(){
        for(const m of maps)if(m.cellEdits)S.tileCollision.flush(m);
    }
    function advance(){
        for(const m of maps)if(S.active(m.$node)){
            const first=!m.clockStarted;
            m.clockStarted=true;
            m.clock+=S.time.deltaTime;
            m.unscaled+=S.time.unscaledDeltaTime;
            if(!m.animated.size)continue;
            const callback=events.loopEndedForTileAnimation;
            const finished=callback?[]:null;
            for(const c of m.animated)animate(m,c,S.time.deltaTime,finished,first);
            if(finished?.length)sendPositions(m,callback,finished.sort(byCell));
        }
    }
    function chunkBounds(part,r){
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
        return box(r,x0,x1,y0,y1,z0,z1);
    }
    function box(r,x0,x1,y0,y1,z0,z1){
        const pad=r.detectChunkCullingBounds?ar(r.chunkCullingBounds):[0,0,0];
        return {center:[(x0+x1)*.5,(y0+y1)*.5,(z0+z1)*.5],
            size:[x1-x0,y1-y0,z1-z0].map((extent,i)=>extent+2*Math.max(0,pad[i]))};
    }
    // Keep just an envelope for an unseen chunk. Transform the center
    // and the three half axes of each sprite box, including the cell's
    // rotation and scale. A diagonal matrix or nonuniform parent scale
    // cannot shrink this bound past a rendered corner.
    function pageBounds(m,cells){
        let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
        for(const c of cells){
            const e=c.entry,sprite=e&&S.visual.sprites[e.image??e.sprite];
            if(!sprite)continue;
            if(!sprite.center||!sprite.size)return null;
            const a=e.matrix||identity,b=m.orientation;
            const point=add(center(m,c.p),apply(b,transform(a,...sprite.center)));
            const extent=row=>{
                let sum=0;
                for(let i=0;i<3;i++){
                    const j=i*4;
                    const t=b?b[row]*a[j]+b[4+row]*a[j+1]+b[8+row]*a[j+2]:a[j+row];
                    sum+=Math.abs(t)*(sprite.size[i]||0);
                }
                return sum*.5;
            };
            const x=extent(0),y=extent(1),z=extent(2);
            x0=Math.min(x0,point.x-x);x1=Math.max(x1,point.x+x);
            y0=Math.min(y0,point.y-y);y1=Math.max(y1,point.y+y);
            z0=Math.min(z0,point.z-z);z1=Math.max(z1,point.z+z);
        }
        if(!Number.isFinite(x0+y0+z0+x1+y1+z1))return null;
        return box(m.renderer,x0,x1,y0,y1,z0,z1);
    }
    function drop(m,page){
        if(page.parts)for(const id of page.parts)m.parts.delete(id);
        page.parts=null;page.unused=null;
    }
    function hide(m){
        if(m.pages.size){
            m.pages.clear();m.parts.clear();m.expiry=Infinity;
        }
        return null;
    }
    // Count a region once regardless of how many textures or 16-bit
    // index buffers it uses. Visible chunks must always be submitted,
    // even when they exceed the requested cache size.
    function geometry(m,decode){
        const individual=m.renderer.mode===1;
        if(individual){
            if(m.dirty.size){
                m.parts.clear();
                build(m,decode,'individual',m.cells.values(),null);
            }
        }else{
            const pages=m.pages,frame=S.time.frameCount,options=m.renderer;
            const budget=Math.max(0,options.maxChunkCount),age=Math.max(0,options.maxFrameAge);
            const idle=[];
            let active=0;
            for(const key of m.dirty){
                const page=pages.get(key);
                if(page){drop(m,page);pages.delete(key)}
            }
            for(const [key,cells] of m.regions){
                let page=pages.get(key);
                if(!page){
                    page={bounds:S.visibility?pageBounds(m,cells):null,parts:null,unused:null};
                    pages.set(key,page);
                }
                if(S.visibility&&!S.visibility.inside(m.$node,page.bounds)){
                    if(page.parts){
                        page.unused??=frame;
                        if(frame-page.unused>=age)drop(m,page);
                        else idle.push(page);
                    }
                    continue;
                }
                page.unused=null;active++;
                if(!page.parts){
                    page.parts=[];
                    build(m,decode,key,cells,page.parts);
                }
            }
            m.expiry=Infinity;
            if(idle.length+active>budget)idle.sort((a,b)=>b.unused-a.unused);
            for(let i=0;i<idle.length;i++){
                if(i+active>=budget)drop(m,idle[i]);
                else m.expiry=Math.min(m.expiry,idle[i].unused+age);
            }
        }
        if(m.dirty.size){m.dirty.clear();m.revision++}
        return m.parts;
    }
    function build(m,decode,key,cells,keys){
        const prefix=key+'|',individual=m.renderer.mode===1;
        const groups=new Map();
        const sorted=individual&&m.sequence||Array.from(cells).sort((a,b)=>cellOrder(m,a.p,b.p));
        for(const cell of sorted){
            const entry=cell.entry;
            if(!entry)continue;
            const sprite=S.visual.sprites[entry.image??entry.sprite];
            if(!sprite)continue;
            let mesh=meshes.get(sprite.mesh);
            if(!mesh){mesh=decode(sprite.mesh);meshes.set(sprite.mesh,mesh)}
            const image=sprite.texture,raw=mesh.vertices;
            const material=(sprite.mask?image+'@'+sprite.mask:image)+(sprite.normal?'#'+sprite.normal:'');
            let part=groups.get(material);
            const rank=individual?cell.unit?.drawOrder:undefined;
            if(!part||rank!==undefined&&part.tail+1!==rank||part.vertices.length/12+raw.length/8>65535){
                part={vertices:[],indices:[],texture:image,mask:sprite.mask,normal:sprite.normal,slot:part?part.slot+1:0};
                if(individual)part.order=rank;
                groups.set(material,part);
                const id=prefix+material+'|'+part.slot;
                m.parts.set(id,part);
                if(keys)keys.push(id);
            }
            if(individual)part.tail=rank;
            const offset=part.vertices.length/12,paint=rgb(m.color,tint(entry.color));
            const at=center(m,cell.p);
            for(let i=0;i<raw.length;i+=8){
                const pos=apply(m.orientation,transform(entry.matrix,raw[i],raw[i+1],-raw[i+2]));
                part.vertices.push(at.x+pos.x,at.y+pos.y,-at.z-pos.z,0,0,1,raw[i+6],raw[i+7],
                    paint.r,paint.g,paint.b,paint.a);
            }
            for(const k of mesh.indices)part.indices.push(offset+k);
        }
        if(S.visibility)for(const id of keys||m.parts.keys()){
            const part=m.parts.get(id);
            part.bounds=chunkBounds(part,m.renderer);
        }
    }
    return {attach,hydrate,snapshot,release,populate,invalidateGrid,geometry,hide,advance,tick,call,enqueue,ordered:assignOrder,cellOrder};
}
