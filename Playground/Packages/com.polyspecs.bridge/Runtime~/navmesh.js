// UnityEngine.AI facade for a standalone scene. Immutable baked geometry is
// shared by all instances. Registrations, costs and agent paths are per scene.
function polyNavMesh(M,S){
    const {v,vec,q,add,sub,scale,rotate,copy,len,clamp}=M;
    const N=polyNavTopology(M,S),config=S.doc.navMesh;
    const agent='AI.NavMeshAgent',obstacle='AI.NavMeshObstacle',pathType='AI.NavMeshPath';
    const dataType='AI.NavMeshData',filterType='AI.NavMeshQueryFilter',hitType='AI.NavMeshHit';
    const dataInstance='AI.NavMeshDataInstance',linkInstance='AI.NavMeshLinkInstance';
    const fail=s=>{throw S.exception('NavMesh: '+s)};
    const handles=type=>type.startsWith('AI.')||type.startsWith('Unity.AI.Navigation.')||type.startsWith('Experimental.AI.');
    const costs=config.costs.slice(),names=config.names;
    const ai=type=>registry.find(a=>a.agentTypeID===type);
    const area=i=>Number.isInteger(i)&&i>=0&&i<32?i:fail('invalid area index');
    const price=k=>Number.isFinite(k)&&k>=1?k:fail('area costs must be at least 1');
    const toFilter=f=>typeof f==='number'?{areaMask:f,costs}:{agentTypeID:f.agentTypeID,areaMask:f.areaMask,costs:f.costs};
    const struct=($type,values)=>Object.assign({$type,$struct:true},values);
    const path=()=>({$type:pathType,corners:[],links:[],areas:[],mask:0,status:2});
    const table=new Set(),links=new Set(),surfaces=new Set(),anchors=new Set(),obstacles=new Set();
    const assetCache=[],meshes=[];
    let revision=1,built=0,iterations=config.iterations,prediction=config.prediction;
    const dirty=()=>{revision++};
    const state={N,ai,costs,dirty,meshes,path,query,locate,plan,wall,ray,info,project,
        area,price,obstacles,revision:()=>revision,iterations:()=>iterations,prediction:()=>prediction};
    const agents=polyNavAgents(M,S,state);
    const builder=config.builder||config.collector?polyNavBuilder(M,S,{struct,area,info,dirty,refresh:refreshSurface}):null;

    const queries=config.queries?polyNavQueries(M,S,{...state,struct,links}):null;
    function zero(type){
        if(queries?.handles(type))return queries.zero(type);
        if(type==='AI.NavMeshBuildSource')return struct(type,{component:null,sourceObject:null,shape:0,size:v(),
            area:0,generateLinks:false,transform:S.values?.zero('Matrix4x4')||null});
        if(type==='AI.NavMeshBuildMarkup')return struct(type,{root:null,area:0,overrideArea:false,overrideIgnore:true,
            ignoreFromBuild:false,overrideGenerateLinks:false,generateLinks:false,applyToChildren:true});
        if(type===filterType)return struct(type,{agentTypeID:0,areaMask:0,costs:null});
        if(type===hitType)return struct(type,{position:v(),normal:v(),distance:0,mask:0,hit:false});
        if(type==='AI.NavMeshLinkData')return struct(type,{startPosition:v(),endPosition:v(),costModifier:0,
            bidirectional:false,width:0,area:0,agentTypeID:0});
        if(type==='AI.OffMeshLinkData')return struct(type,{valid:false,activated:false,linkType:0,
            startPos:v(),endPos:v(),owner:null,offMeshLink:null});
        if(type===dataInstance||type===linkInstance)return struct(type,{entry:null});
        if(type==='AI.NavMeshTriangulation')return struct(type,{vertices:null,indices:null,areas:null});
        if(type===debugType)return debug(0);
        if(type===buildType)return struct(type,{debug:debug(0),agentTypeID:0,agentRadius:0,agentHeight:0,agentSlope:0,agentClimb:0,
            ledgeDropHeight:0,maxJumpAcrossDistance:0,minRegionArea:0,overrideVoxelSize:false,voxelSize:0,
            overrideTileSize:false,tileSize:0,maxJobWorkers:0,preserveTilesOutsideBounds:false,buildHeightMesh:false});
        return null;
    }
    // Settings are registered per navigation world. A settings struct is a
    // value copy. Changing one configures a build, never the project defaults.
    const buildType='AI.NavMeshBuildSettings',debugType='AI.NavMeshBuildDebugSettings';
    const debug=flags=>struct(debugType,{flags:flags??0});
    const registry=config.settings.slice(),reserved=new Set(registry.map(s=>s.agentTypeID));
    let nextAgent=1;
    function defaults(id){
        return Object.assign(zero(buildType),{agentTypeID:id,agentRadius:.5,agentHeight:2,agentSlope:45,
            agentClimb:.4,minRegionArea:2,voxelSize:Math.fround(1/6),tileSize:256});
    }
    function info(type){
        const s=ai(type);
        if(!s)return defaults(-1);
        const {name,...fields}=s;
        return Object.assign(zero(buildType),fields,{debug:debug(s.debug?.flags)});
    }
    function registerAgent(){
        while(reserved.has(nextAgent))nextAgent++;
        const names=new Set(registry.map(s=>s.name));
        let name='New Agent';
        for(let i=1;names.has(name);i++)name='New Agent '+i;
        const s=defaults(nextAgent++);
        reserved.add(s.agentTypeID);
        registry.push({...s,name});
        return info(s.agentTypeID);
    }
    function unregisterAgent(id){
        const index=registry.findIndex(s=>s.agentTypeID===id);
        if(index>=0)registry.splice(index,1);
    }
    // Use the public settings and build bounds, including the automatic voxel
    // size. This is a diagnostic query, so invalid combinations are reportable
    // even when geometry collection and the native builder were stripped.
    function validateBuild(s,bounds){
        const issues=[],rad=Math.PI/180;
        const height=Math.max(.001,s.agentHeight),radius=Math.max(.001,s.agentRadius);
        const voxel=Math.max(.01,s.overrideVoxelSize?s.voxelSize:radius/3);
        const climb=Math.min(height,s.agentClimb),slope=s.agentSlope;
        const cellHeight=voxel*.5;
        if(s.agentRadius<.001)issues.push('The agent radius is very small. Adjust the voxel size to limit the build cost.');
        if(s.agentHeight<.001)issues.push('The agent height must be larger than zero.');
        if(slope<0)issues.push('The maximum slope must be at least zero.');
        else if(slope>60)issues.push('A maximum slope above 60.0 degrees can introduce artifacts.');
        if(s.agentClimb>=height)issues.push('Step height should be less than agent height. The build limits it to '+height.toFixed(1)+'.');
        if(s.overrideVoxelSize&&s.voxelSize<Math.fround(.01))issues.push('Choose a voxel size of at least 0.0100.');
        if(s.overrideTileSize&&(s.tileSize<16||s.tileSize>1024))issues.push('Tile size must be in range 16 - 1024.');
        if(s.overrideVoxelSize){
            if(height>125*voxel)issues.push('Too many voxels per agent height. Use a voxel size of at least '+(height/125).toFixed(4)+'.');
            if(radius>8*voxel)issues.push('Too many voxels per agent radius. Try '+(radius/8).toFixed(4)+' (8 voxels per radius).');
            else if(radius<voxel)issues.push('Too few voxels per agent radius. Try '+(radius/2).toFixed(4)+' (2 voxels per radius).');
        }
        // Quantize the riser before testing slope. The builder compares the
        // maximum discrete rise across two horizontal cells.
        const steps=Math.ceil(Math.fround(Math.fround(climb)/Math.fround(cellHeight)));
        const tangent=Math.fround(Math.tan(Math.fround(slope*Math.fround(rad))));
        if(4*tangent>steps&&slope>=0){
            const degrees=(Math.atan(steps*.25)/rad).toFixed(3);
            issues.push('Step height conflicts with maximum slope. Reduce slope below '+degrees+
                ' degrees or increase step height above '+((Math.ceil(4*tangent)-1)*cellHeight).toFixed(3)+'.');
        }
        if((s.overrideVoxelSize||s.agentRadius>=.001)&&height+climb>255*cellHeight)
            issues.push('The agent is too large for this voxel size. Increase it above '+((height+climb)*2/255).toFixed(3)+'.');
        if((bounds.size?.y??2*bounds.extents.y)>65535*cellHeight)
            issues.push('The vertical build bounds are too large. Limit their height to '+Math.floor(65535*cellHeight).toFixed(1)+'.');
        return issues;
    }
    function asset(id){
        if(assetCache[id])return assetCache[id];
        const raw=config.assets[id];
        if(!raw)fail('unknown data asset');
        return assetCache[id]={$asset:true,$type:dataType,name:raw.name,raw,agentTypeID:raw.agentTypeID,
            position:vec(raw.position),rotation:vec(raw.rotation)};
    }
    function addData(data,p=data?.position,r=data?.rotation,owner=null,type=data?.agentTypeID){
        const token=zero(dataInstance);
        if(!data?.raw||!ai(type)||!N.finite(p)||!r)return token;
        if(table.size>=1024)fail('surface limit exceeded');
        token.entry={$type:'navRegistration',valid:true,owner,data,agentTypeID:type,settings:ai(type),position:copy(p),rotation:copy(r)};
        table.add(token.entry);dirty();agents.registered(type);return token;
    }
    function addLink(data,p=v(),r=q(),owner=null,on=true,normal=rotate(r,v(0,1,0))){
        const token=zero(linkInstance);
        if(!data||!ai(data.agentTypeID)||!N.finite(data.startPosition)||!N.finite(data.endPosition))return token;
        if(links.size>=4096)fail('link limit exceeded');
        token.entry={$type:'navLink',valid:true,owner,active:on,occupants:new Set(),agentTypeID:data.agentTypeID,
            startPoint:add(p,rotate(r,data.startPosition)),endPoint:add(p,rotate(r,data.endPosition)),normal,
            area:area(data.area),width:Math.max(0,data.width),bidirectional:!!data.bidirectional,costModifier:data.costModifier};
        links.add(token.entry);dirty();return token;
    }
    function generated(mesh,raw){
        const entries=raw.generatedLinks||[];
        if(links.size-(mesh.generated?.length||0)+entries.length>4096)
            fail('generated and manual links exceed the active link limit');
        for(const link of mesh.generated||[]){
            links.delete(link);
            link.active=link.valid=false;
        }
        const normal=rotate(mesh.rotation,v(0,1,0));
        mesh.generated=entries.map(row=>{
            const p=vec(row.start),d=vec(row.end);
            if(!N.finite(p)||!N.finite(d))fail('invalid generated link');
            const link={$type:'navLink',valid:true,owner:mesh.owner,active:true,occupants:new Set(),
                agentTypeID:mesh.agentTypeID,startPoint:N.toWorld(mesh,p),endPoint:N.toWorld(mesh,d),
                normal,area:area(row.area),width:0,bidirectional:!!row.both,costModifier:-1,
                generated:true,linkType:row.both?2:1};
            links.add(link);
            return link;
        });
    }
    function remove(entry){
        if(!entry?.valid)return;
        if(entry.generated?.length)generated(entry,{});
        entry.valid=false;entry.active=false;entry.owner=null;
        links.delete(entry);table.delete(entry);dirty();
    }
    function toggle(entry,active){
        if(!entry?.valid||entry.active===!!active)return;
        entry.active=!!active;dirty();agents.linksChanged(entry.agentTypeID);
    }
    if(config.world) addData({raw:config.world,agentTypeID:config.world.agentTypeID},v(),q());
    function query(){
        if(revision===built)return;
        meshes.length=0;
        let count=0;
        for(const m of table){
            if(!m.valid)continue;
            const raw=m.data.raw;
            count+=raw.areas.length;
            if(count>131072)fail('active triangle budget exceeded');
            if(!m.root||m.clipped||obstacles.size||m.geometry!==raw){
                const cut=obstacles.size?agents.carve(m):null;
                N.build(m,raw,cut);
                if(m.geometry!==raw&&(raw.generatedLinks?.length||m.generated?.length))generated(m,raw);
                m.geometry=raw;m.clipped=!!cut;
            }else for(const t of m.cells)t.arcs.length=0;
            meshes.push(m);
        }
        for(const l of links)N.bind(meshes,l);
        built=revision;
    }
    function locate(p,f,radius,only){query();return N.closestPoint(meshes,p,f,radius,only)}
    function project(p,f,radius){
        const hit=locate(p,f,radius);
        if(!hit)return N.miss();
        const point=N.ground(hit);
        return N.value({...hit,point,distance:Math.sqrt(N.sq(point,p))});
    }
    function wall(p,f){return N.wallDistance(locate(p,f),f)}
    function ray(a,b,f){return N.cast(locate(a,f),b,f,a)}
    function plan(a,b,f,p){return N.route(locate(a,f),locate(b,f),f,p)}
    function triangles(){
        query();
        const vertices=[],indices=[],areas=[];
        for(const m of meshes){
            if(!m.clipped){
                const raw=m.data.raw,offset=vertices.length;
                for(let j=0;j<raw.vertices.length;j+=3)
                    vertices.push(N.toWorld(m,v(raw.vertices[j],raw.vertices[j+1],raw.vertices[j+2])));
                for(const i of raw.indices)indices.push(i+offset);
                for(const i of raw.areas)areas.push(i);
            }else for(const t of m.cells){
                const index=vertices.length;
                vertices.push(N.toWorld(m,t.a),N.toWorld(m,t.b),N.toWorld(m,t.c));
                indices.push(index,index+1,index+2);areas.push(t.area);
            }
        }
        return struct('AI.NavMeshTriangulation',{vertices,indices,areas});
    }
    function attachPart(n,type,raw,role){
        const c=n.components[type]?{$node:n,$type:type}:S.attach(n,type);
        if(!n.navParts)n.navParts=[];
        n.navParts.push(c);
        c.$enabled=raw.enabled!==false;c.on=false;c.role=role;
        return c;
    }
    function native(n,type,raw){
        const c=attachPart(n,type,raw,type===agent?'agent':'obstacle');
        agents.attach(c,raw);
        return c;
    }
    function create(n,type){
        const c=native(n,type,{});
        activate(n,S.active(n));
        return c;
    }
    const parts=value=>Array.isArray(value)?value:[value];
    function attach(n,raw){
        if(raw.navModifier)for(const m of parts(raw.navModifier)){
            Object.assign(attachPart(n,m.kind,m,'modifier'),m,{size:vec(m.size),center:vec(m.center)});
        }
        if(raw.navSurface)for(const info of parts(raw.navSurface)){
            const s=attachPart(n,info.kind,info,'surface');
            Object.assign(s,info,{size:vec(info.size),center:vec(info.center),
                navMeshData:info.navMeshData?asset(info.navMeshData.$navAsset):null});
        }
        if(raw.navLinks)for(const item of raw.navLinks){
            const s=attachPart(n,item.kind,item,'link');
            Object.assign(s,item,{startPoint:vec(item.startPoint),endPoint:vec(item.endPoint),source:item});
        }
        if(raw.navObstacle)native(n,obstacle,raw.navObstacle);
        if(raw.navAgent)native(n,agent,raw.navAgent);
    }
    function hydrate(n,remap){
        for(const c of n.navParts)if(c.role==='link'){
            c.startTransform=S.decode(c.source.startTransform,remap)||null;
            c.endTransform=S.decode(c.source.endTransform,remap)||null;
        }
    }
    function refreshSurface(s,force){
        const pose=S.world(s.$node),entry=s.instance?.entry;
        if(!force&&(!entry?.valid||N.sq(pose.p,entry.position)<1e-12&&same(pose.q,entry.rotation)))return;
        remove(entry);
        s.instance=addData(s.navMeshData,pose.p,pose.q,s,s.agentTypeID);
    }
    // Scene quaternions come from single-precision Transforms. Compare
    // directions without treating their normalization as a surface move.
    function same(a,b){
        const d=a.x*b.x+a.y*b.y+a.z*b.z+a.w*b.w;
        const norm=q=>q.x*q.x+q.y*q.y+q.z*q.z+q.w*q.w;
        return d*d>(1-2e-10)*norm(a)*norm(b);
    }
    function refreshLink(c,force){
        const w=S.world(c.$node),entry=c.instance?.entry;
        const point=(t,p)=>t?.$node&&!t.$node.dead?S.world(t.$node).p:add(w.p,rotate(w.q,p));
        const a=point(c.startTransform,c.startPoint),b=point(c.endTransform,c.endPoint);
        const normal=rotate(w.q,v(0,1,0));
        if(!force&&entry?.valid&&N.sq(a,entry.startPoint)<smallDistance&&N.sq(b,entry.endPoint)<smallDistance&&
           (!c.width||N.sq(normal,entry.normal)<smallDistance))return;
        remove(entry);
        c.instance=addLink({...c,startPosition:a,endPosition:b},v(),q(),c,c.activated,normal);
    }
    const smallDistance=1e-10;
    function enable(c,on){
        if(c.on===on)return;
        c.on=on;
        if(c.role==='modifier')return;
        if(c.role==='surface'||c.role==='link'){
            const group=c.role==='surface'?surfaces:anchors;
            if(!on){remove(c.instance?.entry);group.delete(c);return}
            group.add(c);
            if(c.role==='surface')refreshSurface(c,true);
            else refreshLink(c,true);
        }else agents.enable(c,on);
    }
    function prepare(group){
        for(const n of group)if(n.navParts)for(const c of n.navParts)
            if(c.role==='agent')enable(c,c.$enabled&&S.active(n));
        for(const n of group)if(n.navParts)for(const c of n.navParts)
            if(c.role!=='agent')enable(c,c.$enabled&&S.active(n));
    }
    function activate(n,on){
        for(const c of n.navParts)enable(c,c.$enabled&&on);
    }
    function dispose(n){
        for(const c of n.navParts)enable(c,false);
    }
    function detach(c){
        const n=c.$node;enable(c,false);
        c.$dead=true;c.$enabled=false;
        n.navParts.splice(n.navParts.indexOf(c),1);
        if(n.components[c.$type]===c){
            const other=n.navParts.find(p=>p.$type===c.$type);
            if(other)n.components[c.$type]=other;
            else delete n.components[c.$type];
        }
    }
    function tick(dt){
        if(builder)builder.tick();
        const listener=S.statics['AI.NavMesh.onPreUpdate'];
        if(listener)S.broadcast(listener,[]);
        for(const s of surfaces)refreshSurface(s,false);
        for(const l of anchors)if(l.autoUpdate)refreshLink(l,false);
        agents.tick(dt);
    }

    function h(out,result){
        S.write(out,struct(hitType,result));return +result.hit;
    }
    function staticCall(name,args){
        const [a,b,c,d]=args,entry=a?.entry;
        switch(name){
            case 'GetAreaNames':return Object.keys(names);
            case 'GetNavMeshLayerFromName':
            case 'GetAreaFromName':return Object.prototype.hasOwnProperty.call(names,a)?names[a]:-1;
            case 'SetLayerCost':case 'SetAreaCost':
                costs[area(a)]=price(b);
                agents.areaCost(a,b);
                return;
            case 'GetLayerCost':case 'GetAreaCost':return costs[area(a)];
            case 'get_avoidancePredictionTime':return prediction;
            case 'set_avoidancePredictionTime':prediction=Math.max(0,a);return;
            case 'get_pathfindingIterationsPerFrame':return iterations;
            case 'set_pathfindingIterationsPerFrame':iterations=Math.max(0,a);return;
            // Unity keeps these two deprecated entry points for binary compatibility.
            case 'AddOffMeshLinks':case 'RestoreNavMesh':return;
            case 'CreateSettings':return registerAgent();
            case 'RemoveSettings':return unregisterAgent(a);
            case 'GetSettingsCount':return registry.length;
            case 'GetSettingsByIndex':return info(registry[a]?.agentTypeID??-1);
            case 'GetSettingsByID':return info(a);
            case 'GetSettingsNameFromID':return ai(a)?.name||'';
            case 'SamplePosition':return h(b,project(a,toFilter(d),c));
            case 'FindClosestEdge':return h(b,wall(a,toFilter(c)));
            case 'Raycast':return h(c,ray(a,b,toFilter(d)));
            case 'CalculatePath':return +plan(a,b,toFilter(c),d);
            case 'CalculateTriangulation':return triangles();
            case 'Triangulate':{const r=triangles();S.write(a,r.vertices);S.write(b,r.indices);return}
            case 'AddNavMeshData':return addData(a,b,c);
            case 'RemoveNavMeshData':case 'RemoveLink':remove(entry);return;
            case 'RemoveAllNavMeshData':for(const m of table)remove(m);return;
            case 'AddLink':return addLink(a,b,c);
            case 'IsLinkValid':return +!!entry?.valid;
            case 'GetLinkOwner':return entry?.owner??null;
            case 'SetLinkOwner':if(entry?.valid)entry.owner=b;return;
            case 'IsLinkActive':return +!!entry?.active;
            case 'SetLinkActive':toggle(entry,b);return;
            case 'IsLinkOccupied':return +!!entry?.occupants.size;
        }
        fail('unsupported query '+name);
    }
    function partCall(c,name,a){
        if(name==='BuildNavMesh'||name==='UpdateNavMesh')return builder.surface(c,name,a,partCall(c,'GetBuildSettings'));
        if(name==='AffectsAgentType')return +c.agents.includes(a);
        if(name==='AddData'){
            if(c.on&&!c.instance?.entry?.valid)refreshSurface(c,true);
            return;
        }
        if(name==='RemoveData'){remove(c.instance?.entry);return}
        if(name==='GetBuildSettings'){
            const settings=info(c.agentTypeID);
            settings.overrideTileSize=c.overrideTileSize;
            settings.overrideVoxelSize=c.overrideVoxelSize;
            if(c.overrideTileSize)settings.tileSize=c.tileSize;
            if(c.overrideVoxelSize)settings.voxelSize=c.voxelSize;
            settings.minRegionArea=c.minRegionArea;settings.buildHeightMesh=c.buildHeightMesh;
            return settings;
        }
        if(name==='get_occupied')return +!!c.instance?.entry?.occupants?.size;
        if(name==='UpdatePositions'||name==='UpdateLink'){
            if(c.on)refreshLink(c,true);
            return;
        }
        let key=name.slice(4);
        if(key==='navMeshLayer')key='area';
        if(key==='costOverride')key='costModifier';
        if(key==='biDirectional')key='bidirectional';
        if(key==='autoUpdatePositions')key='autoUpdate';
        if(name.startsWith('get_'))return copy(c[key]);
        if(!name.startsWith('set_'))fail(name);
        if(key==='layerMask')c[key]=a?.value??a;
        else c[key]=copy(a);
        if(c.on&&c.role==='link'){
            if(key==='activated')toggle(c.instance?.entry,a);
            else refreshLink(c,true);
        }
    }
    function call(type,name,x,args,self){
        const [a,b]=args,key=name.slice(4);
        if(queries?.handles(type))return queries.call(type,name,x,args,self);
        if(type===buildType&&name==='ValidationReport')return validateBuild(x,a);
        if(type==='AI.NavMeshBuilder')return builder.call(name,args);
        if(type==='AI.NavMesh')return staticCall(name,args);
        if(type===pathType){
            if(name==='.ctor')return path();
            if(name==='get_corners')return N.linked(x).map(copy);
            if(name==='GetCornersNonAlloc'){
                const points=N.linked(x),n=Math.min(a.length,points.length);
                for(let i=0;i<n;i++)a[i]=copy(points[i]);
                return n;
            }
            if(name==='ClearCorners')return N.clear(x);
            if(name==='get_status')return x.status;
        }
        if(type===agent||type===obstacle)return agents.call(x,name,args,h);
        if(type===dataType){
            if(name==='.ctor')return {$type:dataType,$asset:true,$clone:true,name:'',position:v(),rotation:q(),
                agentTypeID:a??0,raw:{vertices:[],areas:[],indices:[],center:[0,0,0],size:[0,0,0]}};
            if(name==='get_sourceBounds'){
                const center=vec(x.raw.center),size=vec(x.raw.size),extents=scale(size,.5);
                return {center,size,extents,min:sub(center,extents),max:add(center,extents)};
            }
        }
        if(type===linkInstance||type===dataInstance){
            if(name==='get_valid')return +!!x.entry?.valid;
            if(name==='Remove')return remove(x.entry);
            if(name==='get_owner')return x.entry?.owner??null;
            if(name==='set_owner'){
                if(x.entry?.valid){
                    x.entry.owner=a;
                    if(type===dataInstance)for(const link of x.entry.generated||[])link.owner=a;
                }
                return;
            }
        }
        if(name==='get_activeSurfaces')return [...surfaces];
        if(x?.role==='surface'||x?.role==='link'||x?.role==='modifier')return partCall(x,name,a);
        if(name==='.ctor'){
            const z=zero(type);
            if(self?.$ref)S.write(self,z);
            return z;
        }
        if(type===filterType){
            if(name==='SetAreaCost'){
                if(!x.costs)x.costs=Array(32).fill(1);
                x.costs[area(a)]=price(b);return;
            }
            if(name==='GetAreaCost'){area(a);return x.costs?.[a]??1}
        }
        if(type==='AI.NavMeshTriangulation'&&name==='get_layers')return x.areas;
        if(name.startsWith('get_'))return copy(x[key]);
        if(name.startsWith('set_')){x[key]=copy(a);return}
        fail(type+'.'+name);
    }
    return {handles,zero,attach,hydrate,activate,prepare,dispose,detach,create,call,tick,asset};
}
