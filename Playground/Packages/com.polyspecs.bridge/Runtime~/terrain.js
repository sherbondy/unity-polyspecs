// One grid per TerrainData asset. Renderer and collider references may be
// assigned independently. Only changes to the grid invalidate shared geometry.
function polyTerrain(M,S){
    const {v,v2,vec,color,copy,sub,unit,clamp,scale,deg}=M;
    const tiles=[],layers=[],directions=['left','top','right','bottom'];
    const fail=message=>{throw S.exception('Terrain: '+message)};
    const vertices=32766;
    const events={};
    const foliage=S.doc.foliage?polyTerrainFoliage(M,S,{region,dim,grid,fail,sample,normal,hole}):null;
    const paint=S.doc.terrainPaint?polyTerrainPaint(M,S,{region,dim,weight,fail,changed}):null;
    const transfers=S.doc.terrainTargets?polyTerrainTargets(M,S,{paint,region,changed,markLod,patch,invalidate,hole,foliage,vertices}):null;
    function changed(t,texture,x,z,width,height,sync){
        const event=texture?events.textureChanged:events.heightmapChanged;
        if(!event||!width||!height)return;
        // Listeners may reassign terrainData while dispatching.
        const users=Array.from(t.users).filter(c=>c.$type==='Terrain');
        for(const c of users){
            const rect={$type:'RectInt',$struct:true,x,y:z,width,height};
            S.broadcast(event,texture?[c,texture,rect,+sync]:[c,rect,+sync]);
        }
    }
    // Adjacent 16-cell LOD patches share their boundary samples. A height
    // edit also invalidates the neighbours used to recompute the normals.
    // Keep these flags independent of GPU readback. HeightOnly exposes
    // heights immediately but still defers the patch notification.
    const deferred=new WeakMap();
    const patches=polyTerrainPatches(M,S,{height,slope,hole,vertices,flags:t=>deferred.get(t),fail,surface});
    function markLod(t,x,y,w,h,delay){
        patches.edit(t,x,y,w,h);
        let flags=deferred.get(t);
        if((!delay&&!flags)||!w||!h)return;
        const n=(t.n-1)>>4;
        if(!flags)deferred.set(t,flags=new Uint8Array(n*n));
        const left=Math.max(0,(x-2)>>4),bottom=Math.max(0,(y-2)>>4);
        const right=Math.min(n,((x+w)>>4)+1),top=Math.min(n,((y+h)>>4)+1);
        for(let j=bottom;j<top;j++)flags.fill(+delay,j*n+left,j*n+right);
    }
    function sync(t){
        transfers?.call('SyncHeightmap',t,[]);
        const flags=deferred.get(t);
        if(!flags)return;
        deferred.delete(t);patches.synced(t);
        if(!events.heightmapChanged)return;
        const n=(t.n-1)>>4;
        let left=n,bottom=n,right=-1,top=-1;
        for(let k=0;k<flags.length;k++)if(flags[k]){
            const i=k%n,j=Math.floor(k/n);
            left=Math.min(left,i);bottom=Math.min(bottom,j);
            right=Math.max(right,i);top=j;
        }
        if(right>=0)changed(t,null,left*16,bottom*16,(right-left+1)*16+1,(top-bottom+1)*16+1,true);
    }
    function dimensions(t,n){
        deferred.delete(t);patches.reset(t);
        if(!Number.isInteger(n)||n<33||n>4097||((n-1)&(n-2)))fail('expected 2^n+1 samples per side from 33 through 4097');
        t.n=n;t.steps=Math.min(n-1,128);
        t.heights=new Uint16Array(n*n);
        t.holes=new Uint8Array(Math.ceil((n-1)*(n-1)/8));
    }
    function layer(id){
        if(id==null||id<0)return null;
        if(layers[id])return layers[id];
        const item=S.doc.terrainLayers[id];
        if(!item)fail('missing layer '+id);
        const l={...item,$asset:true,$type:'TerrainLayer',tileSize:vec(item.tileSize),
            tileOffset:vec(item.tileOffset),specular:color(...item.specular)};
        return layers[id]=paint?paint.layer(l):l;
    }
    function create(){
        const t={$type:'TerrainData',$asset:true,$clone:true,name:'',users:new Set(),size:v(32,1,32),
            layers:[],trees:0,details:0,patch:32,baseMap:512,alpha:512,compressHoles:true};
        dimensions(t,33);
        return t;
    }
    function data(id){
        if(id==null||id<0)return null;
        if(tiles[id])return tiles[id];
        const r=S.doc.terrainData[id];
        if(!r)fail('missing data '+id);
        const t=Object.assign(create(),{$clone:false,name:r.name,size:vec(r.size),trees:r.trees,
            details:r.details,patch:r.patch,baseMap:r.baseMap,alpha:r.alpha,layers:r.layers.map(layer),texture:r.texture});
        dimensions(t,r.n);
        const bytes=S.adapter.bytes(r.heights);
        if(r.heightDeltas){
            let i=0,at=0,h=0;
            function number(){
                let value=0;
                for(let shift=0;shift<=21;shift+=7){
                    if(i>=bytes.length)fail('truncated height data');
                    const a=bytes[i++];
                    value|=(a&127)<<shift;
                    if(!(a&128))return value;
                }
                fail('invalid height delta');
            }
            while(at<t.heights.length){
                const z=number();
                if(z){
                    h+=(z>>>1)^-(z&1);
                    if(h<0||h>vertices)fail('height outside sample range');
                    t.heights[at++]=h;
                }else{
                    const end=at+number();
                    if(end<=at||end>t.heights.length)fail('invalid height run');
                    t.heights.fill(h,at,end);at=end;
                }
            }
            if(i!==bytes.length)fail('trailing height data');
        }else{
            if(bytes.length!==t.heights.length*2)fail('invalid height data');
            for(let i=0;i<t.heights.length;i++)t.heights[i]=bytes[i*2]|bytes[i*2+1]<<8;
        }
        if(r.holes){
            const a=S.adapter.bytes(r.holes);
            if(a.length!==t.holes.length)fail('invalid hole mask');
            t.holes.set(a);
        }
        if(r.pages){
            if(r.alpha%32||r.weightMap?.length!==(r.alpha/32)**2)fail('invalid weight pages');
            t.pages=r.pages;t.weightMap=r.weightMap;t.cache=new Map();
        }else if(t.layers.length&&r.weights){
            t.weights=S.adapter.bytes(r.weights);
            if(t.weights.length!==r.alpha*r.alpha*t.layers.length)fail('invalid layer weights');
        }
        patches.restore(t,r.patchTable);
        t.compressHoles=r.compressHoles!==false;
        if(foliage)t.cover=r;
        if(paint)paint.bind(t);
        return tiles[id]=t;
    }
    function clone(t){
        const result={...t,$clone:true,users:new Set(),name:t.name+'(Clone)',mesh:null,model:undefined,
            size:copy(t.size),heights:t.heights.slice(),holes:t.holes.slice(),layers:t.layers.slice()};
        patches.clone(result,t);
        if(paint)paint.clone(result,t);
        foliage?.clone(result);
        return result;
    }
    function height(t,x,z){
        return t.heights[clamp(z,0,t.n-1)*t.n+clamp(x,0,t.n-1)]*(t.size.y/vertices);
    }
    function sample(t,u,w){
        const x=u*(t.n-1),z=w*(t.n-1),i=Math.trunc(x),j=Math.trunc(z),a=x-i,b=z-j;
        const h00=height(t,i,j),h11=height(t,i+1,j+1);
        return a>b?h00*(1-a)+height(t,i+1,j)*(a-b)+h11*b:
                   h00*(1-b)+height(t,i,j+1)*(b-a)+h11*a;
    }
    // Unity extrapolates a one-sample border along each missing direction.
    function extended(t,x,z){
        const i=clamp(x,0,t.n-1),j=clamp(z,0,t.n-1);
        if(x===i&&z===j)return height(t,x,z);
        return 2*height(t,i,j)-height(t,i+Math.sign(i-x),j+Math.sign(j-z));
    }
    function slope(t,i,j){
        const a=extended(t,i-1,j-1),b=extended(t,i,j-1),c=extended(t,i+1,j-1);
        const d=extended(t,i-1,j),e=extended(t,i+1,j);
        const f=extended(t,i-1,j+1),g=extended(t,i,j+1),h=extended(t,i+1,j+1);
        const k=(t.n-1)/8;
        return unit(v((a+2*d+f-c-2*e-h)*k/t.size.x,1,(a+2*b+c-f-2*g-h)*k/t.size.z));
    }
    function normal(t,u,w){
        const x=u*(t.n-1),z=w*(t.n-1),i=Math.trunc(x),j=Math.trunc(z),a=x-i,b=z-j;
        const p=slope(t,i,j),q=slope(t,i+1,j),r=slope(t,i,j+1),s=slope(t,i+1,j+1);
        const blend=k=>(p[k]*(1-a)+q[k]*a)*(1-b)+(r[k]*(1-a)+s[k]*a)*b;
        return unit(v(blend('x'),blend('y'),blend('z')));
    }
    function hole(t,x,z){
        const bit=z*(t.n-1)+x;
        return (t.holes[bit>>3]>>(bit&7))&1;
    }
    function bounds(t){
        let lo=vertices,hi=0;
        for(const y of t.heights){lo=Math.min(lo,y);hi=Math.max(hi,y)}
        const dy=t.size.y/vertices;
        return S.meshes.bounds(v(t.size.x*.5,(lo+hi)*.5*dy,t.size.z*.5),v(t.size.x,(hi-lo)*dy,t.size.z));
    }
    // Collision keeps the original grid independently of the display LOD.
    // Store two 16-bit height bounds per 8x8 patch, then one pair per parent.
    // Enumerate triangles only in patches touched by a query. No JS vertex
    // objects, index arrays or cooked triangle soup per height sample.
    function collisionGrid(t){
        const side=t.n-1,n=t.n,block=8;
        const dx=t.size.x/side,dy=t.size.y/vertices,dz=t.size.z/side;
        const levels=[];
        for(let size=side/block;size>=1;size>>=1)levels.push(new Uint16Array(2*size*size));
        const root={lo:v(),hi:copy(t.size)};
        function update(x,z,w,h){
            let x0=Math.max(x-1,0)>>3,z0=Math.max(z-1,0)>>3;
            let x1=Math.min(x+w-1,side-1)>>3,z1=Math.min(z+h-1,side-1)>>3;
            for(let l=0;l<levels.length;l++){
                const layer=levels[l],width=side>>(l+3),sub=levels[l-1];
                for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){
                    let min=65535,max=0;
                    if(l===0){
                        for(let b=j*block;b<(j+1)*block;b++)for(let a=i*block;a<(i+1)*block;a++){
                            if(hole(t,a,b))continue;
                            const k=b*n+a,y=t.heights;
                            min=Math.min(min,y[k],y[k+1],y[k+n],y[k+n+1]);
                            max=Math.max(max,y[k],y[k+1],y[k+n],y[k+n+1]);
                        }
                    }else{
                        const k=4*(j*2*width+i),q=k+4*width;
                        min=Math.min(sub[k],sub[k+2],sub[q],sub[q+2]);
                        max=Math.max(sub[k+1],sub[k+3],sub[q+1],sub[q+3]);
                    }
                    const k=2*(j*width+i);
                    layer[k]=min;layer[k+1]=max;
                }
                x0>>=1;x1>>=1;z0>>=1;z1>>=1;
            }
            const pair=levels[levels.length-1];
            root.lo.y=pair[0]*dy;root.hi.y=pair[1]*dy;
            return pair[0]!==65535;
        }
        if(!update(0,0,n,n))return null;
        function indices(i){
            const c=i>>1,k=c+Math.floor(c/side);
            return i&1?[k,k+n+1,k+1]:[k,k+n,k+n+1];
        }
        function point(i){
            return v((i%n)*dx,t.heights[i]*dy,Math.floor(i/n)*dz);
        }
        // Return only exposed or sharp convex edges for triangle SAT.
        function mask(index){
            const cell=index>>1,x=cell%side,z=Math.floor(cell/side);
            const k=z*n+x,y=t.heights;
            function edge(a,b,opposite){
                const ax=(y[a+n]-y[a+n+1])*dy/dx,az=(y[a]-y[a+n])*dy/dz;
                const bx=(y[b]-y[b+1])*dy/dx,bz=(y[b+1]-y[b+n+1])*dy/dz;
                const dot=1+ax*bx+az*bz,product=(1+ax*ax+az*az)*(1+bx*bx+bz*bz);
                const plane=ax*(opposite%n-a%n)*dx+(y[opposite]-y[a])*dy+
                    az*(Math.floor(opposite/n)-Math.floor(a/n))*dz;
                return plane<0&&(dot<0||dot*dot<.990033289*product)?1:0;
            }
            const diagonal=edge(k,k,k+1);
            return index&1?diagonal|
                ((x+1===side||hole(t,x+1,z)||edge(k+1,k,k))<<1)|
                ((!z||hole(t,x,z-1)||edge(k-n,k,k+n+1))<<2):
                ((!x||hole(t,x-1,z)||edge(k,k-1,k-1))|0)|
                ((z+1===side||hole(t,x,z+1)||edge(k,k+n,k+2*n+1))<<1)|(diagonal<<2);
        }
        function walk(score,limit,visit){
            function scan(l,x,z){
                const length=block<<l;
                const k=2*((z/length)*(side/length)+x/length),layer=levels[l];
                if(layer[k]===65535)return;
                const lo=v(x*dx,layer[k]*dy,z*dz),hi=v((x+length)*dx,layer[k+1]*dy,(z+length)*dz);
                const distance=score({lo,hi});
                if(distance===Infinity||distance>limit())return;
                if(l){
                    const half=length>>1;
                    scan(l-1,x,z);scan(l-1,x+half,z);scan(l-1,x,z+half);scan(l-1,x+half,z+half);
                    return;
                }
                // Keep the leaf test flat. In particular, a ray or sphere
                // should not allocate 128 triangles just to test one cell.
                const cell={lo,hi};
                for(let b=z;b<z+block;b++)for(let a=x;a<x+block;a++){
                    if(hole(t,a,b))continue;
                    lo.x=a*dx;lo.z=b*dz;hi.x=(a+1)*dx;hi.z=(b+1)*dz;
                    const d=score(cell);
                    if(d===Infinity||d>limit())continue;
                    const f=2*(b*side+a);visit(f);visit(f+1);
                }
            }
            scan(levels.length-1,0,0);
        }
        return S.cooking.finish({grid:t,terrain:true,convex:false,cells:[root],extent:copy(t.size),
            indicesFor:indices,point,walk,mask,update});
    }
    function patch(t,x,z,w,h){
        if(w<1||h<1)return;
        if(t.model){
            // Native shapes retain their immutable heightfield until they
            // detach at simulation sync. JS queries see edits immediately.
            t.model.update(x,z,w,h);
            t.model=S.cooking.finish({...t.model});
            for(const c of t.users)if(c.kind==='TerrainCollider')S.cooking.use(c,t.model);
        }
        const m=t.mesh;
        if(!m)return;
        const n=t.steps,stride=(t.n-1)/n;
        const x0=Math.max(0,Math.ceil((x-1)/stride)),x1=Math.min(n,Math.floor((x+w)/stride));
        const z0=Math.max(0,Math.ceil((z-1)/stride)),z1=Math.min(n,Math.floor((z+h)/stride));
        if(x0>x1||z0>z1)return;
        for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){
            const k=j*(n+1)+i;
            m.vertices[k].y=height(t,i*stride,j*stride);
            m.normals[k]=slope(t,i*stride,j*stride);
        }
        S.meshes.measure(m);
        S.meshes.dirty(m);
    }
    function surface(t){
        if(t.mesh)return t.mesh;
        const m=S.meshes.create(t.name),n=t.steps,width=n+1,stride=(t.n-1)/n,mid=stride>>1;
        const indices=m.parts[0].indices;
        for(let z=0;z<=n;z++)for(let x=0;x<=n;x++){
            const u=x/n,w=z/n,i=z*width+x,sx=x*stride,sz=z*stride;
            m.vertices.push(v(u*t.size.x,height(t,sx,sz),w*t.size.z));
            m.uv.push(v2(u,w));
            m.normals.push(slope(t,sx,sz));
            if(z<n&&x<n&&!hole(t,sx+mid,sz+mid))indices.push(i,i+width,i+width+1,i,i+width+1,i+1);
        }
        m.vertexCount=m.vertices.length;
        S.meshes.measure(m);
        return t.mesh=m;
    }

    let baseMaterial;
    function standard(){
        return baseMaterial||(baseMaterial=S.visual.asset({name:'Terrain layers',lit:true,roughness:.8,metallic:0,color:color()}));
    }
    function repaint(c){
        // A terrain template is shared by reference. Keep the composed layer
        // image and splat overrides on its draw slot, independent of the
        // material's own default texture and any other tile using it.
        const n=c.$node,m=c.template||standard();
        if(!c.slot){
            if(n.parts)S.visual.release(n);
            c.slot={name:'Terrain layers'};
            n.parts=[c.slot];
        }
        const p=c.slot;
        p.layerImage=c.data?.texture;
        p.overrides=n.block;
        p.lit=m.lit;p.transparent=m.transparent;p.pbr=m.pbr;
        S.visual.setMaterial(p,m,false);
    }
    function show(c){c.$node.visible=!!(c.data&&c.$enabled&&c.settings.drawHeightmap)}
    function refresh(c){
        const t=c.data;
        if(c.kind==='TerrainCollider'){
            if(t&&t.model===undefined)t.model=collisionGrid(t);
            S.cooking.use(c,t?.model);
        }else{
            const n=c.$node;
            if(t&&paint)paint.visible(t);
            repaint(c);
            S.meshes.assign(n,t?surface(t):null,false);
            patches.attach(c);show(c);
        }
    }
    function invalidate(t){
        t.mesh=null;t.model=undefined;
        for(const c of t.users)refresh(c);
    }
    function release(c){
        if(c.$type==='Terrain')patches.release(c);
        c.data?.users.delete(c);
        foliage?.release(c);
    }
    function assign(c,t){
        if(t&&(t.$type!=='TerrainData'||t.$dead))fail('invalid TerrainData');
        release(c);c.data=t||null;
        if(t){t.users.add(c);foliage?.bind(c)}
        refresh(c);
    }
    function dispose(t){
        for(const c of t.users)assign(c,null);
        transfers?.dispose(t);
        if(paint)paint.dispose(t);
    }
    function collider(shape){
        assign(shape,shape.data===undefined?data(shape.terrainId):shape.data);
    }
    function attach(n,r){
        if(n.terrain)return n.terrain;
        const c=n.terrain=S.attach(n,'Terrain');
        const {enabled,id,dataRef,neighbors,material,materialRef,...fields}=r;
        c.template=materialRef!==undefined?materialRef:material===undefined?standard():S.visual.asset(material);
        n.renderFlags=n.raw.renderFlags?.slice()||[2,true,true,1,1];
        c.settings={drawHeightmap:true,drawTreesAndFoliage:true,drawInstanced:false,
            heightmapPixelError:5,heightmapMaximumLOD:0,heightmapMinimumLODSimplification:0,
            enableHeightmapLODFrustumCulling:true,patchBoundsMultiplier:v(1,1,1),basemapDistance:1000,
            ignoreQualitySettings:false,preserveTreePrototypeLayers:false,treeLODBiasMultiplier:1,
            detailObjectDensity:1,detailObjectDistance:80,treeDistance:5000,treeBillboardDistance:50,
            treeCrossFadeLength:5,treeMaximumFullLODCount:50,allowAutoConnect:true,groupingID:0,...fields};
        if(r.patchBoundsMultiplier)c.settings.patchBoundsMultiplier=Array.isArray(r.patchBoundsMultiplier)?
            vec(r.patchBoundsMultiplier):copy(r.patchBoundsMultiplier);
        c.$enabled=enabled!==false;
        c.neighbors=neighbors?.slice()||[0,0,0,0];
        assign(c,dataRef===undefined?data(id):dataRef);
        return c;
    }
    function snapshot(c){
        return {...c.settings,enabled:c.$enabled,neighbors:c.neighbors.slice(),dataRef:c.data,materialRef:c.template};
    }
    function active(list){
        list.length=0;
        for(const n of S.nodes)if(n.terrain?.$enabled&&!n.dead&&S.active(n))list.push(n.terrain);
        return list;
    }

    // The public API takes x and z (named y by Unity) but stores float[,]
    // and bool[,] in [z,x] order, then layer index for float[,,].
    function grid(...dims){return S.rectArrays.access('.ctor',null,dims,0,0)}
    function dim(a,i){return S.rectArrays.call('GetLength',a,[i])}
    function region(x,z,w,h,width,height=width){
        if(![x,z,w,h].every(Number.isInteger)||x<0||z<0||w<0||h<0||x>width-w||z>height-h)
            fail('rectangle outside grid');
    }
    // Untouched pages remain shared across all clones. A write overlay
    // takes priority over the imported grid, including compressed pages.
    function weight(t,x,z,out,at){
        const count=t.layers.length;
        if(!count)return;
        const key=(z>>5)*Math.ceil(t.alpha/32)+(x>>5);
        const pixel=(z&31)*32+(x&31);
        const edit=t.edits?.get(key);
        let row=edit||t.weights,n=edit?count:t.channels??count;
        let start=(edit?pixel:z*t.alpha+x)*n;
        if(!edit&&t.pages){
            const id=t.weightMap[key];
            row=t.cache.get(id);
            if(!row){
                if(t.cache.size>=32)t.cache.delete(t.cache.keys().next().value);
                if(typeof t.pages[id]!=='string')fail('missing weight page');
                row=S.adapter.bytes(t.pages[id]);
                if(row.length!==1024*n)fail('invalid weight page');
                t.cache.set(id,row);
            }
            start=pixel*n;
        }
        if(!row&&!t.initial)fail('missing layer weights');
        const keep=edit?count:Math.min(count,t.keep??n);
        for(let k=0;k<count;k++)out[at+k]=row?k<keep?row[start+k]:0:k?0:255;
    }
    function read(t,name,x,z,w,h){
        const holes=name==='GetHoles',maps=name==='GetAlphamaps';
        region(x,z,w,h,holes?t.n-1:maps?t.alpha:t.n);
        const channels=t.layers.length;
        const result=maps?grid(h,w,channels):grid(h,w);
        let at=0;
        for(let j=0;j<h;j++)for(let i=0;i<w;i++){
            if(holes)result[at++]=1-hole(t,x+i,z+j);
            else if(maps){
                weight(t,x+i,z+j,result,at);
                for(let k=0;k<channels;k++)result[at++]/=255;
            }else result[at++]=t.heights[(z+j)*t.n+x+i]/vertices;
        }
        return result;
    }
    function write(t,name,x,z,items){
        const holes=name.startsWith('SetHoles'),w=dim(items,1),h=dim(items,0);
        region(x,z,w,h,holes?t.n-1:t.n);
        if(!holes)for(const y of items)if(!Number.isFinite(y))fail('non-finite height');
        let at=0;
        for(let j=0;j<h;j++)for(let i=0;i<w;i++){
            const y=items[at++];
            if(holes){
                const bit=(z+j)*(t.n-1)+x+i,mask=1<<(bit&7);
                if(y)t.holes[bit>>3]&=~mask;
                else t.holes[bit>>3]|=mask;
            }else t.heights[(z+j)*t.n+x+i]=Math.round(clamp(y)*vertices);
        }
        transfers?.update(t,holes,x,z,w,h);
        if(holes)invalidate(t);
        else patch(t,x,z,w,h);
        foliage?.refresh(t,true);
        const delayed=name.endsWith('DelayLOD');
        if(!holes)markLod(t,x,z,w,h,delayed);
        changed(t,holes?'holes':null,x,z,w,h,!delayed);
    }
    function interpolated(t,args){
        const filling=args.length===9;
        const [u,v,w,h,du,dv]=filling?args.slice(3):args;
        const output=filling?args[0]:grid(h,w),ox=filling?args[1]:0,oz=filling?args[2]:0;
        const width=dim(output,1);
        region(ox,oz,w,h,width,dim(output,0));
        for(let j=0;j<h;j++)for(let i=0;i<w;i++)output[(oz+j)*width+ox+i]=sample(t,u+du*i,v+dv*j);
        if(!filling)return output;
    }
    function terrainData(name,t,args){
        const [a,b,c,d]=args;
        switch(name){
            case '.ctor':return create();
            case 'get_size':return copy(t.size);
            case 'set_size':
                if(![a.x,a.y,a.z].every(x=>x>0&&Number.isFinite(x)))fail('size must be finite and positive');
                t.size=copy(a);invalidate(t);paint?.resize(t);foliage?.refresh(t,true);return;
            case 'get_bounds':return bounds(t);
            case 'get_heightmapScale':return v(t.size.x/(t.n-1),t.size.y,t.size.z/(t.n-1));
            case 'GetPatchMinMaxHeights':return patches.read(t,true);
            case 'GetMaximumHeightError':return patches.read(t,false);
            case 'OverrideMinMaxPatchHeights':return patches.override(t,a,true);
            case 'OverrideMaximumHeightError':return patches.override(t,a,false);
            case 'get_heightmapWidth':case 'get_heightmapHeight':case 'get_heightmapResolution':return t.n;
            case 'set_heightmapResolution':{
                // Unity 6000.2 rounds the requested number of 17-sample
                // patches up to a power of two. Adjacent patches share an edge.
                const patches=clamp(Math.floor(a/17),2,256);
                const n=1+16*(1<<Math.ceil(Math.log2(patches)));
                if(n!==t.n){
                    const s=(n-1)/(t.n-1);
                    transfers?.dispose(t);
                    dimensions(t,n);t.size.x*=s;t.size.z*=s;paint?.resize(t);foliage?.refresh(t,true);
                    invalidate(t);
                }
                return;
            }
            case 'get_holesResolution':return t.n-1;
            case 'GetHeight':region(a,b,1,1,t.n);return height(t,a,b);
            case 'GetInterpolatedHeight':return sample(t,a,b);
            case 'GetInterpolatedHeights':return interpolated(t,args);
            case 'GetInterpolatedNormal':return normal(t,a,b);
            case 'GetSteepness':return Math.acos(clamp(normal(t,a,b).y,-1,1))*deg;
            case 'IsHole':region(a,b,1,1,t.n-1);return hole(t,a,b);
            case 'GetHeights':case 'GetHoles':case 'GetAlphamaps':return read(t,name,a,b,c,d);
            case 'SetHoles':case 'SetHeights':case 'SetHeightsDelayLOD':case 'SetHolesDelayLOD':return write(t,name,a,b,c);
            case 'SyncHeightmap':return sync(t);
            case 'get_heightmapTexture':case 'get_holesTexture':case 'get_enableHolesTextureCompression':
            case 'set_enableHolesTextureCompression':case 'SyncTexture':case 'DirtyTextureRegion':
            case 'DirtyHeightmapRegion':case 'UpdateDirtyRegion':case 'CopyActiveRenderTextureToHeightmap':
            case 'CopyActiveRenderTextureToTexture':return transfers.call(name,t,args);
            case 'set_alphamapResolution':case 'set_terrainLayers':
                transfers?.discard(t);return paint.call(name,t,args);
            case 'get_alphamapWidth':case 'get_alphamapHeight':case 'get_alphamapResolution':return t.alpha;
            case 'get_alphamapLayers':return t.layers.length;
            case 'get_alphamapTextureCount':return Math.ceil(t.layers.length/4);
            case 'get_terrainLayers':return t.layers.slice();
            case 'get_treeInstanceCount':return t.trees;
            case 'get_detailResolution':return t.details;
            case 'get_detailResolutionPerPatch':return t.patch;
            case 'get_baseMapResolution':return t.baseMap;
            case 'set_baseMapResolution':t.baseMap=1<<Math.ceil(Math.log2(clamp(a,16,2048)));return;
            case 'get_AlphamapTextureName':return 'alphamap';
            case 'get_HolesTextureName':return 'holes';
        }
        if(foliage&&(/(tree|detail|prototype)/i.test(name)||name.includes('wavingGrass')||name==='GetSupportedLayers'))
            return foliage.call(name,t,args);
        if(paint)return paint.call(name,t,args);
        fail('unsupported data operation '+name);
    }

    function call(type,name,x,args){
        const [a]=args;
        if(type==='TerrainData')return terrainData(name,x,args);
        if(type==='Terrain'&&name.endsWith('Format'))return S.doc.terrainTargets[name.slice(4)];
        if(type==='TerrainLayer')return paint?paint.access(name,x,a):copy(x[name.slice(4)]);
        if(type==='TreePrototype'||type==='DetailPrototype')return foliage.prototype(type,name,x,args);
        if(type==='TerrainCallbacks'){
            const k=name.slice(name.indexOf('_')+1);
            events[k]=S.combine(events[k],a,name.startsWith('remove_'));return;
        }
        if(type==='TerrainCollider')x=x.shape;
        switch(name){
            case 'CreateTerrainGameObject':
                return S.makeNode({name:'Terrain',terrain:{dataRef:a},shapes:[{kind:'TerrainCollider',data:a}]}).components.GameObject;
            case 'AddTreeInstance':return foliage.call(name,x.data,args);
            case 'get_activeTerrain':return active([])[0]||null;
            case 'get_activeTerrains':return active([]);
            case 'GetActiveTerrains':active(a);a.$version=(a.$version||0)+1;return;
            case 'GetPosition':return copy(S.world(x.$node).p);
            case 'SampleHeight':{
                const t=x.data,p=sub(a,S.world(x.$node).p);
                return t?sample(t,p.x/t.size.x,p.z/t.size.z):0;
            }
            case 'Flush':if(x.data)paint?.flush(x.data);return;
            case 'ApplyDelayedHeightmapModification':return;
            case 'get_terrainData':return x.data;
            case 'set_terrainData':assign(x,a);return;
            case 'SetNeighbors':x.neighbors=args.map(c=>c?.$node.id||0);return;
            case 'set_drawHeightmap':x.settings.drawHeightmap=!!a;show(x);return;
            case 'get_materialTemplate':return x.template;
            case 'set_materialTemplate':x.template=a||null;repaint(x);return;
            case 'SetSplatMaterialPropertyBlock':
                return S.visual.call('Renderer','SetPropertyBlock',x,args);
            case 'GetSplatMaterialPropertyBlock':
                if(a==null)throw S.exception('Value cannot be null.','System.ArgumentNullException');
                return S.visual.call('Renderer','GetPropertyBlock',x,args);
            case 'get_renderingLayerMask':case 'set_renderingLayerMask':
            case 'get_shadowCastingMode':case 'set_shadowCastingMode':
            case 'get_reflectionProbeUsage':case 'set_reflectionProbeUsage':
            case 'get_lightmapIndex':case 'set_lightmapIndex':
            case 'get_lightmapScaleOffset':case 'set_lightmapScaleOffset':
            case 'get_realtimeLightmapIndex':case 'set_realtimeLightmapIndex':
            case 'get_realtimeLightmapScaleOffset':case 'set_realtimeLightmapScaleOffset':
            case 'GetClosestReflectionProbes':
                return S.call('Renderer',name,x,args);
            case 'set_detailObjectDensity':x.settings.detailObjectDensity=clamp(a,0,1);return;
            case 'set_treeLODBiasMultiplier':x.settings.treeLODBiasMultiplier=Math.max(.001,a);return;
            case 'get_patchBoundsMultiplier':return copy(x.settings.patchBoundsMultiplier);
            case 'set_patchBoundsMultiplier':x.settings.patchBoundsMultiplier=copy(a);return;
            case 'set_heightmapMinimumLODSimplification':
            case 'set_heightmapMaximumLOD':{
                const limit=Math.max(0,Math.floor(Math.log2((x.data?.n||2)-1))-4);
                const k=name.slice(4),other=k==='heightmapMaximumLOD'?'heightmapMinimumLODSimplification':'heightmapMaximumLOD';
                x.settings[k]=clamp(a,0,Math.max(0,limit-x.settings[other]));
                return;
            }
        }
        const k=name.slice(4);
        if(k.endsWith('Neighbor'))return S.map[x.neighbors[directions.indexOf(k.slice(0,-8))]]?.terrain||null;
        if(Object.prototype.hasOwnProperty.call(x.settings,k)){
            const flag=typeof x.settings[k]==='boolean';
            if(name.startsWith('get_'))return flag?+x.settings[k]:x.settings[k];
            x.settings[k]=flag?!!a:a;
            return;
        }
        fail('unsupported operation '+name);
    }
    return {call,attach,snapshot,data,layer,show,repaint,collider,clone,dispose,release,surface,bounds,height,hole,paint,foliage,patches};
}
