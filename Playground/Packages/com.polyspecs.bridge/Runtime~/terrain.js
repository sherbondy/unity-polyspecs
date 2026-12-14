// One grid per TerrainData asset. Renderer and collider references may be
// assigned independently. Only changes to the grid invalidate shared geometry.
function polyTerrain(M,S){
    const {v,v2,vec,color,copy,sub,unit,clamp,scale,deg}=M;
    const tiles=[],layers=[],directions=['left','top','right','bottom'];
    const fail=message=>{throw S.exception('Terrain: '+message)};
    const vertices=32766;
    function dimensions(t,n){
        if(!Number.isInteger(n)||n<33||n>513||((n-1)&(n-2)))fail('expected 33, 65, 129, 257 or 513 height samples per side');
        t.n=n;t.steps=Math.min(n-1,128);
        t.heights=new Uint16Array(n*n);
        t.holes=new Uint8Array(Math.ceil((n-1)*(n-1)/8));
    }
    function layer(id){
        if(id==null||id<0)return null;
        if(layers[id])return layers[id];
        const item=S.doc.terrainLayers[id];
        if(!item)fail('missing layer '+id);
        return layers[id]={...item,$asset:true,$type:'TerrainLayer',tileSize:vec(item.tileSize),
            tileOffset:vec(item.tileOffset),specular:color(...item.specular)};
    }
    function create(){
        const t={$type:'TerrainData',$asset:true,$clone:true,name:'',users:new Set(),size:v(32,1,32),
            layers:[],trees:0,details:0,patch:32,baseMap:512,alpha:512};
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
        if(bytes.length!==t.heights.length*2)fail('invalid height data');
        for(let i=0;i<t.heights.length;i++)t.heights[i]=bytes[i*2]|bytes[i*2+1]<<8;
        if(r.holes){
            const a=S.adapter.bytes(r.holes);
            if(a.length!==t.holes.length)fail('invalid hole mask');
            t.holes.set(a);
        }
        if(t.layers.length){
            t.weights=S.adapter.bytes(r.weights);
            if(t.weights.length!==r.alpha*r.alpha*t.layers.length)fail('invalid layer weights');
        }
        return tiles[id]=t;
    }
    function clone(t){
        return {...t,$clone:true,users:new Set(),name:t.name+'(Clone)',mesh:null,model:undefined,
            size:copy(t.size),heights:t.heights.slice(),holes:t.holes.slice(),layers:t.layers.slice()};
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
    // Tiles already have a regular layout. Partition rectangles in X/Z,
    // avoiding a sort of every triangle and an edge hash on every brush stroke.
    // Four cells per leaf keep the same tree shape as other MeshColliders.
    function tree(t,m){
        const n=t.steps,width=n+1,draw=m.parts[0].indices,length=draw.length/3;
        if(!length)return null;
        const cells=[],indices=new Uint32Array(length*4),active=new Uint8Array(length);
        const rank=new Int32Array(n*n),leaves=new Int32Array(n*n),occupied=new Int32Array(width*width);
        const result={terrain:true,convex:false,points:m.vertices,indices,active,cells,rank,leaves,
            extent:copy(t.size),steps:n,interior:v()};
        // Index the visible quads. A hole has no faces in either representation.
        rank.fill(-1);
        for(let i=0;i<length;i+=2){
            const a=draw[i*3];rank[a-Math.floor(a/width)]=i;
        }
        for(let z=0;z<n;z++){
            let count=0;
            for(let x=0;x<n;x++){
                const k=z*width+x+1;
                if(rank[z*n+x]>=0)count++;
                occupied[k+width]=occupied[k]+count;
            }
        }
        function count(x,z,w,h){
            const i=z*width+x,j=i+h*width;
            return occupied[j+w]-occupied[j]-occupied[i+w]+occupied[i];
        }
        let next=0;
        function branch(x,z,w,h,parent){
            if(w*h>4){
                const dw=w>=h?w/2:0,dh=w>=h?0:h/2;
                const first=count(x,z,w-dw,h-dh),second=count(x+dw,z+dh,w-dw,h-dh);
                if(!first)return branch(x+dw,z+dh,w-dw,h-dh,parent);
                if(!second)return branch(x,z,w-dw,h-dh,parent);
                const id=cells.length;
                const node={lo:v(),hi:v(),n:0,start:0,parent};
                cells.push(node);
                branch(x,z,w-dw,h-dh,id);
                node.start=cells.length;
                branch(x+dw,z+dh,w-dw,h-dh,id);
                merge(cells,id);
                return;
            }
            const id=cells.length,node={lo:v(),hi:v(),start:next,n:0,parent};
            cells.push(node);
            for(let j=z;j<z+h;j++)for(let i=x;i<x+w;i++){
                const cell=j*n+i,src=rank[cell];
                if(src<0)continue;
                rank[cell]=next;leaves[cell]=id;
                for(let f=src;f<src+2;f++){
                    const k=4*next++;
                    indices[k]=draw[3*f];indices[k+1]=draw[3*f+1];indices[k+2]=draw[3*f+2];indices[k+3]=f;
                }
            }
            node.n=next-node.start;
            leaf(result,id);
        }
        branch(0,0,n,n,-1);
        for(let z=0;z<n;z++)for(let x=0;x<n;x++)edges(result,x,z);
        return S.cooking.finish(result);
    }
    function leaf(g,id){
        const node=g.cells[id],{lo,hi}=node;
        lo.x=lo.y=lo.z=Infinity;
        hi.x=hi.y=hi.z=-Infinity;
        for(let j=node.start;j<node.start+node.n;j++){
            for(let k=0;k<3;k++){
                const p=g.points[g.indices[4*j+k]];
                if(p.x<lo.x)lo.x=p.x;if(p.x>hi.x)hi.x=p.x;
                if(p.y<lo.y)lo.y=p.y;if(p.y>hi.y)hi.y=p.y;
                if(p.z<lo.z)lo.z=p.z;if(p.z>hi.z)hi.z=p.z;
            }
        }
    }
    function merge(cells,id){
        const node=cells[id],a=cells[id+1],b=cells[node.start];
        node.lo.x=a.lo.x<b.lo.x?a.lo.x:b.lo.x;
        node.lo.y=a.lo.y<b.lo.y?a.lo.y:b.lo.y;
        node.lo.z=a.lo.z<b.lo.z?a.lo.z:b.lo.z;
        node.hi.x=a.hi.x>b.hi.x?a.hi.x:b.hi.x;
        node.hi.y=a.hi.y>b.hi.y?a.hi.y:b.hi.y;
        node.hi.z=a.hi.z>b.hi.z?a.hi.z:b.hi.z;
    }
    // A shared edge participates in a separating axis only at a sharp ridge.
    function seam(g,f,k,b,l){
        const p=g.points,i=g.indices;
        let sharp=true;
        if(b>=0){
            const a=p[i[f*4]],d=p[i[f*4+1]],c=p[i[f*4+2]];
            const u=p[i[b*4]],w=p[i[b*4+1]],r=p[i[b*4+2]];
            // f is always the first half of a cell and b the second.
            const fx=(d.y-c.y)/(c.x-d.x),fz=(a.y-d.y)/(d.z-a.z);
            const bx=(u.y-r.y)/(r.x-u.x),bz=(r.y-w.y)/(w.z-r.z);
            const vtx=l===0?r:l===1?u:w;
            const plane=fx*(vtx.x-a.x)+vtx.y-a.y+fz*(vtx.z-a.z);
            const dot=1+fx*bx+fz*bz,product=(1+fx*fx+fz*fz)*(1+bx*bx+bz*bz);
            sharp=plane<0&&(dot<0||dot*dot<.990033289*product);
            if(sharp)g.active[b]|=1<<l;
            else g.active[b]&=~(1<<l);
        }
        if(sharp)g.active[f]|=1<<k;
        else g.active[f]&=~(1<<k);
    }
    function edges(g,x,z){
        const n=g.steps,k=z*n+x,f=g.rank[k];
        if(f<0)return;
        seam(g,f,0,x&&g.rank[k-1]>=0?g.rank[k-1]+1:-1,1);
        seam(g,f,1,z+1<n&&g.rank[k+n]>=0?g.rank[k+n]+1:-1,2);
        seam(g,f,2,f+1,0);
        if(x+1===n||g.rank[k+1]<0)g.active[f+1]|=2;
        if(!z||g.rank[k-n]<0)g.active[f+1]|=4;
    }
    function patch(t,x,z,w,h){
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
        const g=t.model;
        if(g){
            const changed=new Set();
            for(let j=Math.max(0,z0-1);j<=Math.min(z1,n-1);j++)
                for(let i=Math.max(0,x0-1);i<=Math.min(x1,n-1);i++){
                    const k=j*n+i;
                    if(g.rank[k]>=0)changed.add(g.leaves[k]);
                }
            const parents=new Set();
            for(const id of changed){
                leaf(g,id);
                for(let p=g.cells[id].parent;p!==-1&&!parents.has(p);p=g.cells[p].parent)parents.add(p);
            }
            for(const id of Array.from(parents).sort((a,b)=>b-a))merge(g.cells,id);
            for(let j=Math.max(0,z0-2);j<=Math.min(z1+1,n-1);j++)
                for(let i=Math.max(0,x0-2);i<=Math.min(x1+1,n-1);i++)edges(g,i,j);
            // Keep old native actors alive until the next simulation sync.
            const {lo,hi}=g.cells[0];
            m.bounds=S.meshes.bounds(scale(M.add(lo,hi),.5),sub(hi,lo));
            t.model=S.cooking.finish({...g});
            for(const c of t.users)if(c.kind==='TerrainCollider')S.cooking.use(c,t.model);
        }else S.meshes.measure(m);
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

    function show(c){c.$node.visible=!!(c.data&&c.$enabled&&c.settings.drawHeightmap)}
    function refresh(c){
        const t=c.data;
        if(c.kind==='TerrainCollider'){
            if(t&&t.model===undefined)t.model=tree(t,surface(t));
            S.cooking.use(c,t?.model);
        }else{
            const n=c.$node;
            n.parts=[{name:'Terrain layers',lit:true,roughness:.8,metallic:0,color:color(),texture:t?.texture}];
            S.meshes.assign(n,t?surface(t):null,false);
            show(c);
        }
    }
    function invalidate(t){
        t.mesh=null;t.model=undefined;
        for(const c of t.users)refresh(c);
    }
    function release(c){
        c.data?.users.delete(c);
    }
    function assign(c,t){
        if(t&&(t.$type!=='TerrainData'||t.$dead))fail('invalid TerrainData');
        release(c);c.data=t||null;
        if(t)t.users.add(c);
        refresh(c);
    }
    function dispose(t){
        for(const c of t.users)assign(c,null);
    }
    function collider(shape){
        assign(shape,shape.data===undefined?data(shape.terrainId):shape.data);
    }
    function attach(n,r){
        if(n.terrain)return n.terrain;
        const c=n.terrain=S.attach(n,'Terrain');
        const {enabled,id,dataRef,neighbors,...fields}=r;
        c.settings={drawHeightmap:true,drawTreesAndFoliage:true,drawInstanced:false,
            heightmapPixelError:5,heightmapMaximumLOD:0,basemapDistance:1000,
            detailObjectDensity:1,detailObjectDistance:80,treeDistance:5000,treeBillboardDistance:50,
            treeCrossFadeLength:5,treeMaximumFullLODCount:50,allowAutoConnect:true,groupingID:0,...fields};
        c.$enabled=enabled!==false;
        c.neighbors=neighbors?.slice()||[0,0,0,0];
        assign(c,dataRef===undefined?data(id):dataRef);
        return c;
    }
    function snapshot(c){
        return {...c.settings,enabled:c.$enabled,neighbors:c.neighbors.slice(),dataRef:c.data};
    }
    function active(list){
        list.length=0;
        for(const n of S.nodes)if(n.terrain?.$enabled&&!n.dead&&S.active(n))list.push(n.terrain);
        return list;
    }

    // The public API takes x and z (named y by Unity) but stores float[,]
    // and bool[,] in [z,x] order, then layer index for float[,,].
    function grid(...dims){return S.rectArrays.access('.ctor',null,dims,0,0)}
    const dim=(a,i)=>S.rectArrays.call('GetLength',a,[i]);
    function region(x,z,w,h,width,height=width){
        if(![x,z,w,h].every(Number.isInteger)||x<0||z<0||w<0||h<0||x>width-w||z>height-h)
            fail('rectangle outside grid');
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
                const start=((z+j)*t.alpha+x+i)*channels;
                for(let k=0;k<channels;k++)result[at++]=t.weights[start+k]/255;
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
        if(holes)invalidate(t);
        else patch(t,x,z,w,h);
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
                t.size=copy(a);invalidate(t);return;
            case 'get_bounds':return bounds(t);
            case 'get_heightmapScale':return v(t.size.x/(t.n-1),t.size.y,t.size.z/(t.n-1));
            case 'get_heightmapResolution':return t.n;
            case 'set_heightmapResolution':{
                if(a>513)fail('use at most 513 samples per side');
                const n=1+(1<<Math.max(5,Math.round(Math.log2(Math.max(a-1,1)))));
                if(n!==t.n){
                    const s=(n-1)/(t.n-1);
                    dimensions(t,n);t.size.x*=s;t.size.z*=s;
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
            case 'SyncHeightmap':return;
            case 'get_alphamapWidth':case 'get_alphamapHeight':case 'get_alphamapResolution':return t.alpha;
            case 'get_alphamapLayers':return t.layers.length;
            case 'get_alphamapTextureCount':return Math.ceil(t.layers.length/4);
            case 'get_terrainLayers':return t.layers.slice();
            case 'get_treeInstanceCount':return t.trees;
            case 'get_detailResolution':return t.details;
            case 'get_detailResolutionPerPatch':return t.patch;
            case 'get_baseMapResolution':return t.baseMap;
        }
        fail('unsupported data operation '+name);
    }

    function call(type,name,x,args){
        const [a]=args;
        if(type==='TerrainData')return terrainData(name,x,args);
        if(type==='TerrainLayer')return copy(x[name.slice(4)]);
        if(type==='TerrainCollider')x=x.shape;
        switch(name){
            case 'CreateTerrainGameObject':
                return S.makeNode({name:'Terrain',terrain:{dataRef:a},shapes:[{kind:'TerrainCollider',data:a}]}).components.GameObject;
            case 'get_activeTerrain':return active([])[0]||null;
            case 'get_activeTerrains':return active([]);
            case 'GetActiveTerrains':active(a);a.$version=(a.$version||0)+1;return;
            case 'GetPosition':return copy(S.world(x.$node).p);
            case 'SampleHeight':{
                const t=x.data,p=sub(a,S.world(x.$node).p);
                return t?sample(t,p.x/t.size.x,p.z/t.size.z):0;
            }
            case 'Flush':case 'ApplyDelayedHeightmapModification':return;
            case 'get_terrainData':return x.data;
            case 'set_terrainData':assign(x,a);return;
            case 'SetNeighbors':x.neighbors=args.map(c=>c?.$node.id||0);return;
            case 'set_drawHeightmap':x.settings.drawHeightmap=!!a;show(x);return;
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
    return {call,attach,snapshot,data,layer,show,collider,clone,dispose,release,surface,bounds};
}
