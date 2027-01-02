// Terrain prototypes are assets, not GameObject children. Keep the logical
// instance tables separate from the visible pool and the collider cache.
function polyTerrainFoliage(M,S,{region,dim,grid,fail,sample,normal,hole}){
    const {v,v2,q,vec,ar,color,copy,clamp,add,mul,sub,rotate,product,len,mix,fromTo,slerp}=M;
    const sources=new Set(),draws=[],shapes=new WeakMap();
    const invalid=msg=>{throw S.exception(msg,'System.ArgumentException')};
    const index=(i,n)=>{
        if(!Number.isInteger(i)||i<0||i>=n)throw S.exception('Invalid index '+i,'System.ArgumentOutOfRangeException');
        return i;
    };
    function initial(type){
        if(type==='TreeInstance')return {$struct:true,$type:type,position:v(),prototypeIndex:0,rotation:0,widthScale:0,
            heightScale:0,color:color(0,0,0,0),lightmapColor:color(0,0,0,0)};
        if(type==='DetailInstanceTransform')return {$struct:true,$type:type,posX:0,posY:0,posZ:0,
            scaleXZ:0,scaleY:0,rotationY:0};
        if(type==='TreePrototype')return {$type:type,prefab:null,bendFactor:0,navMeshLod:0};
        return {$type:type,prototype:null,prototypeTexture:null,minWidth:1,maxWidth:2,minHeight:1,maxHeight:2,
            noiseSeed:0,noiseSpread:.1,density:1,holeEdgePadding:0,renderMode:2,
            healthyColor:color(67/255,249/255,42/255),dryColor:color(205/255,188/255,26/255),
            usePrototypeMesh:false,useInstancing:false,useDensityScaling:false,
            alignToGround:0,positionJitter:0,targetCoverage:1};
    }
    function model(m){
        const n={...m};
        if(m.$type==='DetailPrototype'){n.dryColor=copy(m.dryColor);n.healthyColor=copy(m.healthyColor)}
        return n;
    }
    function validate(m){
        if(m.usePrototypeMesh){
            if(!m.prototype?.$node)return 'A detail mesh needs a prefab';
            if(m.renderMode===0)return 'A mesh cannot use grass billboard mode';
        }else if(!m.prototypeTexture)return 'A grass detail needs a texture';
        if(m.maxWidth<m.minWidth||m.minWidth<=0||m.maxHeight<m.minHeight||m.minHeight<=0)
            return 'Invalid width or height range';
        if(m.density<0||m.noiseSpread<0)return 'Invalid scatter settings';
        return '';
    }
    function prototype(type,name,x,args){
        const [a]=args;
        if(name==='.ctor')return a?model(a):initial(type);
        if(name==='Validate'){
            const error=validate(x);
            if(a?.$ref)S.write(a,error);
            return +!error;
        }
        if(name==='Equals'){
            if(!a||a.$type!==type)return 0;
            for(const k of Object.keys(initial(type))){
                const u=x[k],w=a[k];
                if(k==='healthyColor'||k==='dryColor'){
                    if(u.r!==w.r||u.g!==w.g||u.b!==w.b||u.a!==w.a)return 0;
                }else if(u!==w)return 0;
            }
            return 1;
        }
        if(name==='GetHashCode'){
            // A stable, equal hash for two copied prototypes.
            let h=17;
            for(const k of Object.keys(initial(type))){
                const f=x[k];
                if(typeof f==='number'||typeof f==='boolean')h=(Math.imul(31,h)+Math.round(f*1024))|0;
            }
            return h;
        }
        const k=name.slice(4);
        if(!Object.prototype.hasOwnProperty.call(x,k))fail('Invalid prototype property '+k);
        const flag=typeof x[k]==='boolean',tint=k==='healthyColor'||k==='dryColor';
        if(name.startsWith('get_'))return flag?+x[k]:tint?copy(x[k]):x[k];
        x[k]=flag?!!a:tint?copy(a):a;
    }
    function packed(encoded){
        const bytes=new Uint8Array(S.adapter.bytes(encoded));
        return new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    }
    function trees(r){
        if(!r?.treeItems)return [];
        const view=packed(r.treeItems),a=[];
        if(view.byteLength!==36*r.trees)fail('Invalid tree table');
        const f=i=>view.getFloat32(i,true);
        const tint=i=>color(view.getUint8(i),view.getUint8(i+1),view.getUint8(i+2),view.getUint8(i+3));
        for(let i=0;i<view.byteLength;i+=36)a.push({$type:'TreeInstance',$struct:true,prototypeIndex:view.getInt32(i,true),
            position:v(f(i+4),f(i+8),f(i+12)),widthScale:f(i+16),heightScale:f(i+20),
            rotation:f(i+24),color:tint(i+28),lightmapColor:tint(i+32)});
        return a;
    }
    // Resolve prefab IDs after all scene nodes exist. Serialized terrain
    // assets can be encountered before any of their referenced templates.
    function state(t){
        if(t.grove)return t.grove;
        const r=t.cover;
        const patches=[],details=[];
        for(const record of r?.detailModels||[]){
            const {patches:entries,coverage,prototype,prototypeTexture,healthyColor,dryColor,...rest}=record;
            details.push({...initial('DetailPrototype'),...rest,prototype:S.decode(prototype),
                prototypeTexture:S.visual.texture(prototypeTexture),healthyColor:color(...healthyColor),dryColor:color(...dryColor)});
            const cells=new Map();
            for(const [key,density,raw,center,size] of entries)cells.set(key,{density,raw,center,size});
            patches.push({coverage,cells});
        }
        return t.grove={trees:trees(r),sources:(r?.treeModels||[]).map(p=>({...p,$type:'TreePrototype',prefab:S.decode(p.prefab)})),
            details,patches,mode:r?.scatter||0,revision:1,grass:{
                wavingGrassTint:r?.grassTint?color(...r.grassTint):color(.7,.6,.5),
                wavingGrassAmount:r?.grassAmount??.5,wavingGrassStrength:r?.grassStrength??.5,wavingGrassSpeed:r?.grassSpeed??.5
            }};
    }
    function clone(t){
        const g=t.grove;
        if(!g)return;
        const patches=g.patches.map(p=>({coverage:p.coverage,cells:new Map(Array.from(p.cells,([i,c])=>
            [i,{...c,bytes:c.bytes?.slice()}]))}));
        t.grove={...g,details:g.details.map(model),sources:g.sources.map(model),trees:g.trees.map(copy),patches,grass:{...g.grass}};
    }
    function refresh(t,reset=false){
        if(reset&&t.cover&&!t.grove)state(t);
        const g=t.grove;
        if(!g)return;
        g.revision++;
        if(reset)for(const layer of g.patches)for(const p of layer.cells.values()){
            p.raw=p.points=p.bounds=null;
        }
    }
    function updateTrees(t,items,snap,append=false){
        const g=state(t);
        if(!Array.isArray(items))invalid('Expected TreeInstance[]');
        const next=items.map(item=>{
            index(item.prototypeIndex,g.sources.length);
            const x=copy(item),p=x.position;
            if(snap)p.y=sample(t,clamp(p.x),clamp(p.z))/t.size.y;
            return x;
        });
        if(append)g.trees.push(next[0]);else g.trees=next;
        t.trees=g.trees.length;
        refresh(t);
    }
    function changeTree(t,i,entry){
        const g=state(t),current=g.trees[index(i,t.trees)];
        const p=current.position,b=entry.position;
        if(current.prototypeIndex!==entry.prototypeIndex||p.x!==b.x||p.y!==b.y||p.z!==b.z)
            invalid('Changing a tree position or prototype requires SetTreeInstances');
        g.trees[i]=copy(entry);
        refresh(t);
    }
    function setModels(t,items,details){
        const g=state(t);
        const type=details?'DetailPrototype':'TreePrototype';
        if(!Array.isArray(items)||items.some(x=>!x||x.$type!==type))invalid('Expected '+type+'[]');
        if(details){
            const changed=items.map(model);
            g.patches=changed.map((p,i)=>{
                const layer=g.patches[i]||{cells:new Map()},old=g.details[i];
                if(old&&(p.prototype!==old.prototype||p.usePrototypeMesh!==old.usePrototypeMesh||p.useInstancing!==old.useInstancing||
                    p.minWidth!==old.minWidth||p.maxWidth!==old.maxWidth||p.density!==old.density))
                    delete layer.coverage;
                return layer;
            });
            g.details=changed;
            refresh(t,true);
        }else{
            g.sources=items.map(model);
            g.trees=g.trees.filter(x=>x.prototypeIndex<items.length);
            t.trees=g.trees.length;
            refresh(t);
        }
    }
    function resize(t,resolution,perPatch){
        const size=clamp(perPatch,8,128),patches=clamp(Math.floor(resolution/size),0,1024);
        if(t.patch===size&&t.details===size*patches)return;
        const g=state(t);
        t.details=size*patches;t.patch=size;
        g.patches=g.details.map(()=>({cells:new Map()}));
        refresh(t);
    }
    function density(t,source,x,y,create=false){
        const n=t.patch,id=Math.floor(y/n)*(t.details/n)+Math.floor(x/n);
        let p=source.cells.get(id);
        if(!p&&create){p={bytes:new Uint8Array(n*n)};source.cells.set(id,p)}
        if(p&&!p.bytes){
            p.bytes=new Uint8Array(S.adapter.bytes(p.density));
            if(p.bytes.length!==n*n)fail('Invalid detail patch');
        }
        return p;
    }
    function detailRegion(t,name,args){
        const n=t.patch,g=state(t),layers=g.patches,setting=name==='SetDetailLayer',all=name==='GetSupportedLayers';
        const data=setting?args[args.length-1]:null;
        const [x,y,w,h,k]=typeof args[0]==='number'?args:setting?[args[0].x,args[0].y,args[1]]:
            [args[0].x,args[0].y,args[1].x,args[1].y,args[2]];
        const width=setting?dim(data,1):w,height=setting?dim(data,0):h;
        region(x,y,width,height,t.details);
        const layer=all?0:index(setting?w:k,layers.length);
        const a=all?[]:data||grid(height,width);
        const max=g.mode===0?255:16;
        for(let l=layer;l<(all?layers.length:layer+1);l++){
            let at=0;
            outer:for(let z=y;z<y+height;z++)for(let i=x;i<x+width;i++){
                const p=density(t,layers[l],i,z,setting&&!!data[at]),b=z%n*n+i%n;
                if(all){if(p?.bytes[b]){a.push(l);break outer}}
                else if(setting){
                    if(p){
                        p.bytes[b]=clamp(data[at],0,max);
                        p.raw=p.points=p.bounds=null;
                    }
                    at++;
                }else a[at++]=p?.bytes[b]||0;
            }
        }
        if(!setting)return a;
        refresh(t);
    }

    // Use the authored scatter table when available. A changed patch
    // must have reproducible placement without advancing Unity's RNG.
    // Coverage is a linear frequency. Unity applies both density and
    // the layer mask on each horizontal axis. Authored mesh prototypes
    // carry Unity's computed value alongside their placement table.
    // Unity 6.7 uses the width of the local mesh bounds for an instanced
    // detail. A rotating non-instanced detail sweeps out a circle about
    // its actual pivot. Neither measurement includes the prefab scale.
    const footprints=new WeakMap();
    function footprint(p){
        if(!p.usePrototypeMesh)return 1;
        const n=p.prototype?.$node;
        if(!n||n.dead)return 1;
        const m=n.drawMesh?n.drawMesh.mesh:n.filterId!=null?S.meshes.load(n.filterId):null;
        if(!m||m.$dead){
            const authored=!n.drawMesh&&n.raw?.detailFootprint;
            return authored?authored[p.useInstancing?1:0]:1;
        }
        if(p.useInstancing)return m.bounds.size.x;
        const previous=footprints.get(m);
        if(previous&&previous.revision===m.revision)return previous.width;
        let radius2=0;
        for(const v of m.vertices){
            const r=Math.fround(Math.fround(v.x*v.x)+Math.fround(v.z*v.z));
            radius2=Math.max(radius2,r);
        }
        const width=Math.fround(2*Math.sqrt(radius2));
        footprints.set(m,{width,revision:m.revision});
        return width;
    }
    function coverage(g,l){
        const layer=g.patches[index(l,g.details.length)],p=g.details[l];
        if(g.mode!==0)return 0;
        if(layer.coverage!==undefined)return layer.coverage;
        const mean=Math.fround((p.minWidth+p.maxWidth)*.5);
        return mean>0?Math.fround(p.density/Math.fround(mean*footprint(p))):0;
    }
    function points(t,x,z,l,d){
        const g=state(t),size=t.patch,n=t.details/size;
        const layer=g.patches[index(l,g.details.length)],proto=g.details[l];
        index(x,n);index(z,n);
        const p=density(t,layer,x*size,z*size);
        if(!p)return {items:[],bounds:S.meshes.bounds(v(),v())};
        d=proto.useDensityScaling?clamp(d):1;
        if(p.points&&p.rate===d)return {items:p.points,bounds:p.bounds};
        const a=[];
        function push(px,py,pz,w,h,r){
            a.push({$type:'DetailInstanceTransform',$struct:true,posX:px,posY:py,posZ:pz,scaleXZ:w,scaleY:h,rotationY:r});
        }
        if(p.raw!==undefined&&p.raw!==null&&d===1){
            const bytes=packed(p.raw),f=i=>bytes.getFloat32(i,true);
            if(bytes.byteLength%24)fail('Malformed detail transforms');
            for(let i=0;i<bytes.byteLength;i+=24)push(f(i),f(i+4),f(i+8),f(i+12),f(i+16),f(i+20));
            p.bounds=S.meshes.bounds(vec(p.center),vec(p.size));
        }else{
            let seed=Math.imul(x+1,179424673)^Math.imul(z+1,49979687)^Math.imul(l+1,32452843)^proto.noiseSeed;
            function random(){
                seed=(Math.imul(seed,1664525)+1013904223)>>>0;
                return seed/4294967296;
            }
            let lo=v(Infinity,Infinity,Infinity),hi=v(-Infinity,-Infinity,-Infinity);
            const sx=t.size.x/t.details,sz=t.size.z/t.details,spread=proto.positionJitter;
            const frequency=g.mode===0?coverage(g,l)*d/255:0;
            for(let j=0;j<size;j++)for(let i=0;i<size;i++){
                const value=p.bytes[j*size+i];if(!value)continue;
                const count=g.mode===0?(frequency*value)**2*sx*sz:d*value;
                const total=Math.floor(count+random());
                if(!Number.isFinite(total)||a.length+total>65536)fail('Limit a detail patch to 65536 instances');
                for(let k=0;k<total;k++){
                    const u=(x*size+i+.5+(random()-.5)*(1+spread))/t.details;
                    const w=(z*size+j+.5+(random()-.5)*(1+spread))/t.details;
                    if(hole(t,clamp(Math.floor(u*(t.n-1)),0,t.n-2),clamp(Math.floor(w*(t.n-1)),0,t.n-2)))continue;
                    const px=clamp(u)*t.size.x,pz=clamp(w)*t.size.z,py=sample(t,clamp(u),clamp(w));
                    const width=mix(proto.minWidth,proto.maxWidth,random());
                    const height=mix(proto.minHeight,proto.maxHeight,random());
                    push(px,py,pz,width,height,random()*2*Math.PI);
                    lo.x=Math.min(lo.x,px-width*.5);lo.y=Math.min(lo.y,py);lo.z=Math.min(lo.z,pz-width*.5);
                    hi.x=Math.max(hi.x,px+width*.5);hi.y=Math.max(hi.y,py+height);hi.z=Math.max(hi.z,pz+width*.5);
                }
            }
            p.bounds=a.length?S.meshes.bounds(M.scale(add(lo,hi),.5),sub(hi,lo)):S.meshes.bounds(v(),v());
        }
        p.rate=d;p.points=a;
        return {items:a,bounds:p.bounds};
    }
    function call(name,t,args){
        const [a,b,c,d,e]=args;
        const g=state(t);
        switch(name){
            case 'get_treePrototypes':return g.sources.map(model);
            case 'set_treePrototypes':return setModels(t,a,false);
            case 'get_treeInstances':return g.trees.map(copy);
            case 'set_treeInstances':return updateTrees(t,a,false);
            case 'GetTreeInstance':return copy(g.trees[index(a,t.trees)]);
            case 'SetTreeInstance':return changeTree(t,a,b);
            case 'SetTreeInstances':return updateTrees(t,a,b);
            case 'AddTreeInstance':return updateTrees(t,[a],false,true);
            case 'RefreshPrototypes':
                for(let l=0;l<g.patches.length;l++)if(g.details[l].usePrototypeMesh)
                    delete g.patches[l].coverage;
                return refresh(t,true);
            case 'get_detailPrototypes':return g.details.map(model);
            case 'set_detailPrototypes':return setModels(t,a,true);
            case 'RemoveDetailPrototype':
                // The player reports an Editor-only call and retains the prototype
                // and density maps. Games can assign detailPrototypes at runtime.
                S.call('Debug','LogError',null,['RemoveDetailPrototype is only implemented in editor']);
                return;
            case 'get_detailWidth':case 'get_detailHeight':return t.details;
            case 'get_detailPatchCount':return t.details/t.patch;
            case 'get_detailScatterMode':return g.mode;
            case 'get_maxDetailScatterPerRes':return g.mode===0?255:16;
            case 'SetDetailScatterMode':
                if(a!==0&&a!==1)invalid('Unknown scatter mode');
                if(g.mode!==a){
                    g.mode=a;
                    g.patches=g.details.map(()=>({cells:new Map()}));
                    refresh(t);
                }
                return;
            case 'SetDetailResolution':return resize(t,a,b);
            case 'GetDetailLayer':case 'SetDetailLayer':case 'GetSupportedLayers':return detailRegion(t,name,args);
            case 'ComputeDetailCoverage':return coverage(g,a);
            case 'ComputeDetailInstanceTransforms':{
                const r=points(t,a,b,c,d);
                S.write(e,copy(r.bounds));
                return r.items.map(copy);
            }
        }
        const key=name.slice(4);
        if(Object.prototype.hasOwnProperty.call(g.grass,key)){
            if(name.startsWith('get_'))return copy(g.grass[key]);
            g.grass[key]=copy(a);refresh(t);return;
        }
        fail('unsupported terrain operation '+name);
    }

    function appendPose(w,p,r,s){
        return {p:add(w.p,rotate(w.q,mul(w.s,p))),q:product(w.q,r),s:mul(w.s,s)};
    }
    function instance(t,w,item){
        const a=item.rotation*.5;
        return appendPose(w,mul(item.position,t.size),q(0,Math.sin(a),0,Math.cos(a)),
            v(item.widthScale,item.heightScale,item.widthScale));
    }
    function walk(root,pose,visit,first=true){
        if(!root||root.dead||!first&&!root.active)return;
        const here=first?{p:pose.p,q:product(pose.q,root.q),s:mul(pose.s,root.s)}:
            appendPose(pose,root.p,root.q,root.s);
        visit(root,here);
        for(const child of S.childNodes(root))walk(child,here,visit,false);
    }
    function colliders(n,c,out,build,owner){
        const t=c.data;
        if(!t?.trees)return;
        const g=state(t),pose=S.world(n);
        let a=shapes.get(c);
        if(!a||a.g!==g||a.revision!==g.revision||a.pose!==pose||a.owner!==owner){
            a={g,revision:g.revision,pose,owner,items:[]};
            shapes.set(c,a);
            for(const item of g.trees){
                const root=g.sources[item.prototypeIndex]?.prefab?.$node;
                if(!root)continue;
                walk(root,instance(t,pose,item),(node,w)=>{
                    for(const raw of node.shapes||[]){
                        if(raw.d2||!raw.enabled||raw.empty||raw.kind==='TerrainCollider')continue;
                        // Shapes belong to a single TerrainCollider. Keep their
                        // contact keys distinct without adding fake components.
                        const src={...raw,component:c.component,index:-(1+c.index+65536*a.items.length)};
                        const b=build(w,src);
                        b.n=n;b.owner=owner;
                        a.items.push(b);
                    }
                });
            }
        }
        for(const b of a.items)out.push(b);
    }
    function drawable(c,w,parts,source,mesh){
        const n={$foliage:true,name:source?.name||'Detail',kind:'MeshRenderer',active:true,visible:true,
            tag:'Untagged',layer:c.$node.layer,parent:0,components:Object.create(null),scripts:[],raw:{},
            scene:c.$node.scene,order:0,sortLayer:0,parts,p:w.p,q:w.q,s:w.s,bounds:source?.bounds,
            renderingLayerMask:source?.renderingLayerMask??1};
        if(mesh)n.drawMesh={mesh};
        S.attach(n,'MeshRenderer');
        return n;
    }
    function tint(p,t){
        if(!t||!p.color)return p;
        const a=p.color;
        return {...p,color:color(a.r*t.r/255,a.g*t.g/255,a.b*t.b/255,a.a*t.a/255)};
    }
    function collect(art,c,w,root,t,range){
        const first=art.items.length;
        let groups;
        walk(root,w,(src,pose)=>{
            if(src.lod&&S.levels&&range==='treeDistance'){
                if(!groups)groups=new Map();
                const group=S.levels.attachTree(src.lod,c,pose);
                groups.set(src.lod,group);
                art.groups.push(group);
            }
            if(!src.parts?.length||!src.visible||src.kind!=='MeshRenderer')return;
            const parts=src.parts.map(p=>tint(p,t));
            const n=drawable(c,pose,parts,src,src.drawMesh?.mesh);
            if(src.slots)n.slots=src.slots.map(p=>tint(p,t));
            art.items.push({n,range,source:src});
        });
        if(groups)for(let i=first;i<art.items.length;i++){
            const {n,source}=art.items[i];
            const owner=source.levelOwner,group=groups.get(owner);
            if(!group)continue;
            group.links.set(n,owner.links.get(source));
            n.levelOwner=group;n.levelMask=0;
        }
    }
    // A patch of grass uses a shared, crossed-card mesh, not one Lens
    // object per blade. Keep generated vertices below the 16-bit limit.
    function grass(art,c,w,proto,items,range){
        if(!proto.prototypeTexture)return;
        const material={name:'Terrain detail',color:copy(proto.healthyColor),
            texture:proto.prototypeTexture.id,lit:true,roughness:.8,transparent:true,doubleSided:true};
        for(let i=0;i<items.length;i+=4096){
            const p=items[i],pivot=v(p.posX,p.posY,p.posZ),m=S.meshes.create('Detail patch'),indices=m.parts[0].indices;
            for(let j=i;j<Math.min(i+4096,items.length);j++){
                const vtx=items[j],h=vtx.scaleY,r=vtx.scaleXZ*.5;
                for(let k=0;k<2;k++){
                    const a=vtx.rotationY+k*Math.PI*.5,dx=Math.cos(a),dz=Math.sin(a),start=m.vertices.length;
                    for(let side=0;side<4;side++){
                        const u=side&1,b=side>>1,o=u?r:-r;
                        m.vertices.push(v(vtx.posX+dx*o-pivot.x,vtx.posY+h*b-pivot.y,vtx.posZ+dz*o-pivot.z));
                        m.uv.push(v2(u,b));m.normals.push(v(-dz,0,dx));
                    }
                    for(const n of [0,1,2,1,3,2,2,1,0,2,3,1])indices.push(start+n);
                }
            }
            m.vertexCount=m.vertices.length;
            S.meshes.measure(m);
            const n=drawable(c,appendPose(w,pivot,q(),v(1,1,1)),[{...material}],null,m);
            n.bounds={center:ar(m.bounds.center),size:ar(m.bounds.size)};
            art.items.push({n,range});art.meshes.push(m);
        }
    }
    function drop(c){
        const art=c.foliage;
        if(art){
            for(const group of art.groups)S.levels.releaseTree(group);
            for(const m of art.meshes)S.meshes.destroy(m);
            c.foliage=null;
        }
    }
    // Rebuild only tile batches that reference this prototype. The next
    // presentation recomputes renderer memberships before per-view selection.
    function relink(group){
        for(const c of sources)if(c.foliage?.groups.some(x=>x.source===group))drop(c);
    }
    function rebuild(c,t,g,w,s){
        drop(c);
        const art=c.foliage={g,w,revision:g.revision,density:s.detailObjectDensity,items:[],meshes:[],groups:[]};
        for(const entry of g.trees){
            const root=g.sources[entry.prototypeIndex]?.prefab?.$node;
            if(root)collect(art,c,instance(t,w,entry),root,entry.color,'treeDistance');
        }
        const patches=t.details/t.patch;
        for(let i=0;i<g.details.length;i++){
            const proto=g.details[i],src=proto.prototype?.$node;
            for(const key of g.patches[i].cells.keys()){
                const x=key%patches,z=Math.floor(key/patches);
                const {items}=points(t,x,z,i,proto.useDensityScaling?s.detailObjectDensity:1);
                if(!proto.usePrototypeMesh){grass(art,c,w,proto,items,'detailObjectDistance');continue}
                if(!src)continue;
                for(const p of items){
                    const angle=p.rotationY*.5;
                    let r=q(0,Math.sin(angle),0,Math.cos(angle));
                    if(proto.alignToGround>0){
                        const up=normal(t,p.posX/t.size.x,p.posZ/t.size.z);
                        r=product(slerp(q(),fromTo(v(0,1,0),up),proto.alignToGround),r);
                    }
                    const tr=appendPose(w,v(p.posX,p.posY,p.posZ),r,v(p.scaleXZ,p.scaleY,p.scaleXZ));
                    collect(art,c,tr,src,null,'detailObjectDistance');
                }
            }
        }
        return art;
    }
    function present(camera=S.map[S.doc.camera]){
        draws.length=0;
        const eye=camera&&S.world(camera).p;
        for(const c of sources){
            const t=c.data,n=c.$node;
            // Rendering overrides must not mutate the serialized Terrain. An
            // inactive bit restores the latest per-component value immediately.
            const q=S.host?.level,mask=c.settings.ignoreQualitySettings?0:q?.terrainQualityOverrides||0;
            let s=c.settings;
            if(mask&28)s={...s,
                detailObjectDensity:mask&4?q.terrainDetailDensityScale:s.detailObjectDensity,
                detailObjectDistance:mask&8?q.terrainDetailDistance:s.detailObjectDistance,
                treeDistance:mask&16?q.terrainTreeDistance:s.treeDistance};
            if(!t||n.prefab||n.dead||!c.$enabled||!s.drawTreesAndFoliage||!S.active(n))continue;
            const g=state(t),w=S.world(n);
            let art=c.foliage;
            if(!art||art.g!==g||art.w!==w||art.revision!==g.revision||art.density!==s.detailObjectDensity)
                art=rebuild(c,t,g,w,s);
            for(const d of art.items)if(!eye||len(sub(d.n.p,eye))<s[d.range]){
                d.n.layer=s.preserveTreePrototypeLayers&&d.range==='treeDistance'?d.source.layer:n.layer;
                draws.push(d.n);
            }
        }
        return draws;
    }
    function bind(c){
        if(c.$type==='Terrain')sources.add(c);
    }
    function release(c){
        sources.delete(c);
        shapes.delete(c);
        drop(c);
    }
    return {call,prototype,initial,refresh,clone,bind,release,colliders,present,draws,relink};
}
