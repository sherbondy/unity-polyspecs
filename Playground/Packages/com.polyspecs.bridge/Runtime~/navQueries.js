// A NavNode names a polygon on a specific registration. Keep exported
// triangles for projection, and remove internal edges from public queries.
// A graph revision invalidates active searches, not handles on unchanged tiles.
function polyNavQueries(M,S,state){
    const {N,query,meshes,links,costs,revision,struct}=state;
    const {copy,v,q,add,sub,scale,rotate,len,clamp}=M;
    const ai='Unity.AI.Navigation.LowLevel.',exp='Experimental.AI.';
    const handles=t=>t.startsWith(ai)||t.startsWith(exp);
    const shapes=[
        {node:ai+'NavNode',point:ai+'NavLocation',world:ai+'NavWorld',buffer:ai+'NavQueryBuffer'},
        {node:exp+'PolygonId',point:exp+'NavMeshLocation',world:exp+'NavMeshWorld',buffer:exp+'NavMeshQuery'}
    ];
    const success=0x40000000,progress=0x20000000,invalid=0x80000008|0,more=16,exhausted=32,partial=64;
    const fail=(msg,kind='InvalidOperationException')=>{throw S.exception('NavMesh: '+msg,'System.'+kind)};
    const shape=t=>shapes[+t.startsWith(exp)];
    const b=()=>S.buffers;
    const asNode=(T,record)=>struct(T.node,{id:record?.id||0});
    const where=(T,record,p)=>struct(T.point,{node:asNode(T,record),position:record?M.single(p):v()});
    function zero(t){
        const T=shape(t);
        if(t===T.point)return where(T,null);
        if(t===T.node)return asNode(T,null);
        if(t===T.world)return struct(t,{id:0});
        if(t===T.buffer)return struct(t,{state:null});
        return null;
    }
    let stamp=-1,serial=0;
    const lookup=new Map(),owners=new WeakMap(),cellGroup=new WeakMap();
    function register(owner,data){
        let id=owners.get(owner);
        if(!id)owners.set(owner,id=++serial);
        data.id=id;
        data.edges=[];
        data.adjacent=[];
        lookup.set(id,data);
        return data;
    }
    function border(g){
        const pending=[];
        for(const cell of g.triangles)for(const e of cell.edges){
            if(!e.open.some(s=>cellGroup.get(s.to)===g))pending.push(e);
        }
        let prev=null;
        while(pending.length){
            let index=prev?pending.findIndex(e=>N.sq(e.a,prev)<1e-9):0;
            if(index<0)index=0;
            const e=pending.splice(index,1)[0];
            prev=e.b;
            const left=N.toWorld(g.mesh,e.a);
            const edge=g.edges.length;
            g.edges.push(left);
            for(const s of e.open){
                const to=cellGroup.get(s.to);
                if(!to||g===to)continue;
                const a=N.toWorld(g.mesh,s.a),b=N.toWorld(g.mesh,s.b);
                g.adjacent.push({to,edge,left:a,right:b});
            }
        }
    }
    function portal(arc,start){
        const span=start?arc.entry:arc.exit;
        if(!span){
            const p=start?arc.startPos:arc.endPos;
            return {left:p,right:p};
        }
        // The span axis is defined by the authored link direction. The
        // portal's left and right are relative to the query's travel direction.
        const low=add(span.center,scale(span.axis,span.low)),high=add(span.center,scale(span.axis,span.high));
        return arc.reverse?{left:high,right:low}:{left:low,right:high};
    }
    function connect(from,to,edge,portal){
        if(!from.adjacent.some(a=>a.to===to&&a.edge===edge&&N.sq(a.left,portal.left)<1e-9&&N.sq(a.right,portal.right)<1e-9))
            from.adjacent.push({to,edge,...portal});
    }
    function graph(){
        query();
        if(stamp===revision())return;
        lookup.clear();
        for(const mesh of meshes)for(const triangles of mesh.fans){
            const first=triangles[0];
            const group=register(first,{mesh,triangles,area:first.area,type:mesh.agentTypeID,key:first.polygon});
            for(const t of triangles)cellGroup.set(t,group);
        }
        for(const g of lookup.values())border(g);
        for(const link of links){
            if(!link.active||!link.valid)continue;
            const group=register(link,{link,type:link.agentTypeID,area:link.area});
            group.edges=[link.startPoint,link.endPoint];
        }
        for(const mesh of meshes)for(const t of mesh.cells)for(const arc of t.arcs){
            const id=owners.get(arc.link),group=lookup.get(id);
            if(!group)continue;
            const a=cellGroup.get(t),d=cellGroup.get(arc.to);
            const entrance=portal(arc,true),exit=portal(arc,false);
            const closer=!arc.reverse;
            connect(a,group,255,entrance);
            connect(group,d,closer?1:0,exit);
        }
        stamp=revision();
    }
    function record(value){
        const id=(value?.node||value)?.id;
        return id?lookup.get(id):undefined;
    }
    function pointAt(g,p){
        if(!g||!N.finite(p))return null;
        if(g.link){
            if(!g.adjacent.length)return null;
            const [a,d]=g.edges,ab=sub(d,a),den=M.dot(ab,ab);
            const point=add(a,scale(ab,den?clamp(M.dot(sub(p,a),ab)/den):0));
            return {point,distance:len(sub(p,point))};
        }
        const x=N.toLocal(g.mesh,p);
        let result=null,min=Infinity;
        for(const t of g.triangles){
            const local=N.closest(t,x),s=N.sq(local,x);
            if(s>=min)continue;
            result={local,cell:t,point:N.toWorld(g.mesh,local),distance:Math.sqrt(s)};
            min=s;
        }
        return result;
    }
    function map(T,p,extents,agentTypeID,areaMask){
        if(!N.finite(p)||!N.finite(extents)||Math.min(extents.x,extents.y,extents.z)<0)
            fail('Expected finite coordinates and nonnegative query extents','ArgumentException');
        const hit=N.closestPoint(meshes,p,{agentTypeID,areaMask,extents});
        return hit?where(T,cellGroup.get(hit.cell),hit.point):where(T,null);
    }
    function filter(areaMask,entries){
        if(!b().count(entries))return {areaMask,costs};
        if(b().count(entries)!==32)fail('Provide exactly 32 area costs','ArgumentException');
        const values=Array.from({length:32},(_,i)=>b().get(entries,i));
        if(!values.every(x=>Number.isFinite(x)&&x>=1))fail('Area costs must be finite and at least 1','ArgumentException');
        return {areaMask,costs:values};
    }
    function move(T,origin,p,mask){
        const g=record(origin);
        if(!g||g.link||!N.finite(p)||!(mask&(1<<g.area)))return where(T,null);
        const start=pointAt(g,origin.position);
        if(!start)return where(T,null);
        const step=N.advance(start,p,{areaMask:mask});
        if(step)return where(T,cellGroup.get(step.cell),step.point);
        // A blocked move can slide around a corner on the same connected
        // surface. Never take a link or jump vertically to a nearby floor.
        const center=N.between(origin.position,p,.5),radius=len(sub(origin.position,p))*.5+.001;
        const seen=new Set([g]),queue=[g];
        let best=null,owner;
        for(let i=0;i<queue.length;i++){
            const current=queue[i],sample=pointAt(current,p);
            if(!best||sample.distance<best.distance){best=sample;owner=current}
            if(best.distance<1e-6)break;
            for(const a of current.adjacent){
                if(a.to.link||seen.has(a.to)||!(mask&(1<<a.to.area)))continue;
                const ab=sub(a.right,a.left),den=M.dot(ab,ab);
                const t=den?clamp(M.dot(sub(center,a.left),ab)/den):0;
                if(N.sq(center,add(a.left,scale(ab,t)))>radius*radius)continue;
                seen.add(a.to);queue.push(a.to);
            }
        }
        return where(T,owner,best.point);
    }
    // Searches own their frontier, so two jobs may step different paths
    // through the same world. Use the same heap and cost convention as
    // NavMesh.CalculatePath. Node capacity counts distinct visits, not calls.
    function create(T,world,allocator,capacity){
        if(!world?.id)fail('Expected a valid navigation world','ArgumentException');
        if(![2,3,4].includes(allocator))fail('Invalid query allocator','ArgumentException');
        const old=T===shapes[1];
        if(old&&(!Number.isInteger(capacity)||capacity<0||capacity>65535))
            fail('Invalid path node pool size','ArgumentOutOfRangeException');
        const max=old?capacity:clamp(capacity??1024,1,65535);
        const state={$type:'$navBuffer',id:++serial,max,live:true,allocator,frame:S.time.frameCount,process:null};
        return struct(T.buffer,{state});
    }
    function validBuffer(x){
        const data=x?.state;
        if(!data?.live)return false;
        if(data.allocator===2&&data.frame!==S.time.frameCount){
            data.process=null;data.live=false;return false;
        }
        return true;
    }
    function begin(x,start,end,mask,entries){
        if(!validBuffer(x))return invalid;
        const obj=x.state;
        if(!obj.max)fail('Allocate a node pool before finding a path');
        obj.process=null;
        const origin=record(start),goal=record(end),f=filter(mask,entries);
        if(!origin||!goal||goal.type!==origin.type||origin.link||goal.link||!(mask&(1<<origin.area)))return invalid;
        const heap=[],best=new Map();
        const a=start.position,d=end.position;
        const root={group:origin,p:a,rank:0,g:0,prev:null};
        N.push(heap,root);
        best.set(origin,root);
        obj.process={stamp,heap,best,goal,f,d,nearest:root,remaining:N.sq(a,d),detail:0,finished:false,path:null};
        if(origin===goal){
            obj.process.finished=true;
            return success;
        }
        return progress;
    }
    function current(x){
        const search=validBuffer(x)?x.state.process:null;
        if(search&&search.stamp===stamp)return search;
        if(x?.state)x.state.process=null;
        return null;
    }
    function step(x,limit,performed){
        const s=current(x);
        S.write(performed,0);
        if(!s||s.path)return invalid;
        if(!Number.isInteger(limit)||limit<0)fail('Expected a nonnegative iteration count','ArgumentOutOfRangeException');
        let i=0;
        const {heap,best,goal,d,f}=s;
        while(!s.finished&&heap.length&&i<limit){
            const item=N.pop(heap),group=item.group;
            if(best.get(group)!==item||item.closed)continue;
            item.closed=true;i++;
            if(group===goal){s.finished=true;s.nearest=item;break}
            const cost=group.link?.costModifier>0?group.link.costModifier:f.costs[group.area];
            for(const arc of group.adjacent){
                const next=arc.to;
                if(!(f.areaMask&(1<<next.area))||next===item.prev?.group)continue;
                const old=best.get(next);
                if(old?.closed)continue;
                if(!old&&best.size>=x.state.max){s.detail|=exhausted;continue}
                // Wide links can land on several disjoint polygons. Keep
                // the lateral position of the approach where the entry or
                // exit span allows it. A fixed midpoint creates a spurious
                // detour before the search has even chosen a side.
                let p=next.link&&old?.p;
                if(!p){
                    let t=.5;
                    if(next.link||group.link){
                        const edge=sub(arc.right,arc.left),sq=M.dot(edge,edge);
                        if(sq)t=clamp(M.dot(sub(item.p,arc.left),edge)/sq);
                    }
                    p=N.between(arc.left,arc.right,t);
                }
                const gap=N.sq(p,d);
                let g=item.g+len(sub(item.p,p))*cost;
                if(next===goal)g+=Math.sqrt(gap)*f.costs[next.area];
                if(old&&old.g<=g+1e-7)continue;
                // Bound the remaining distance by the landing polygon,
                // without charging the approach to the waypoint twice.
                // Keep the actual portal distance for partial-path results.
                const remaining=next===goal?0:group.link&&!next.link?pointAt(next,d).distance:Math.sqrt(gap);
                const record={group:next,p,g,prev:item,rank:g+.999*remaining};
                best.set(next,record);
                N.push(heap,record);
                if(gap<s.remaining||next===goal){
                    s.remaining=next===goal?0:gap;s.nearest=record;
                }
            }
        }
        S.write(performed,i);
        if(!heap.length)s.finished=true;
        return (s.finished?success:progress)|s.detail;
    }
    function finish(x,count){
        const s=current(x);
        if(!s){S.write(count,0);return invalid}
        if(!s.path){
            s.path=[];
            for(let t=s.nearest;t;t=t.prev)s.path.push(t.group);
            s.path.reverse();
            s.best.clear();s.heap.length=0;
        }
        S.write(count,s.path.length);
        return success|s.detail|(s.nearest.group===s.goal?0:partial);
    }
    function result(T,x,target){
        const path=current(x)?.path;
        if(!path)return 0;
        const n=Math.min(b().count(target),path.length);
        for(let i=0;i<n;i++)b().put(target,i,asNode(T,path[i]));
        return n;
    }
    function neighbors(T,g,args){
        const [,vertices,others,indices,nv,ne]=args;
        S.write(nv,0);S.write(ne,0);
        if(!g)return invalid;
        S.write(nv,g.edges.length);S.write(ne,g.adjacent.length);
        let status=success;
        function fill(target,count,fn){
            const size=b().count(target);
            if(!size)return;
            if(count>size)status|=more;
            for(let i=0;i<count&&i<size;i++)b().put(target,i,fn(i));
        }
        fill(vertices,g.edges.length,i=>M.single(g.edges[i]));
        fill(others,g.adjacent.length,i=>asNode(T,g.adjacent[i].to));
        fill(indices,g.adjacent.length,i=>g.adjacent[i].edge);
        return status;
    }
    function cast(T,args){
        const many=args.length===7;
        const [out,path,count]=args;
        const [start,end,mask,cost]=args.slice(many?3:1);
        if(many)S.write(count,0);
        const f=filter(mask,cost),g=record(start);
        function reject(){S.write(out,struct('AI.NavMeshHit',N.miss()));return invalid}
        if(!g||g.link||!((1<<g.area)&mask)||!N.finite(end))return reject();
        const initial=pointAt(g,start.position);
        if(!initial)return reject();
        const info={trace:[]},hit=N.cast(initial,end,f,start.position,info);
        if(!N.finite(hit.position))return reject();
        const corridor=[];
        let along=0,distance=0;
        const delta=sub(end,start.position),length2=M.dot(delta,delta);
        const limit=length2?clamp(M.dot(delta,sub(hit.position,start.position))/length2):1;
        info.trace.sort((a,b)=>a.low-b.low||b.high-a.high);
        for(const {t,low,high} of info.trace){
            const upper=Math.min(high,limit);
            if(upper<along+1e-8||low>along+1e-5)continue;
            const group=cellGroup.get(t);
            if(corridor[corridor.length-1]!==group)corridor.push(group);
            distance+=(upper-along)*f.costs[t.area];
            along=upper;
            if(along>=limit-1e-8)break;
        }
        if(!corridor.length)corridor.push(g);
        if(along>0)hit.distance*=distance/along;
        S.write(out,struct('AI.NavMeshHit',hit));
        if(!many)return success;
        const n=Math.min(corridor.length,b().count(path));
        for(let i=0;i<n;i++)b().put(path,i,asNode(T,corridor[i]));
        S.write(count,n);
        return success|(n<corridor.length?more:0);
    }
    function equal(T,a,d){
        if(a==null||d==null||a.$type!==d.$type)return false;
        if(a.$type===T.point)
            return a.node.id===d.node.id&&N.sq(a.position,d.position)===0;
        if(a.$type===T.buffer)return a.state===d.state;
        return a.id===d.id;
    }
    function call(type,name,x,args,self){
        const T=shape(type),legacy=T===shapes[1];
        const [a,d,c,h,e]=args;
        if(name==='op_Equality'||name==='op_Inequality')return +(equal(T,a,d)===(name==='op_Equality'));
        if(name==='Equals')return +equal(T,x,S.get(a));
        if(name==='GetHashCode')return (x.node?.id??x.state?.id??x.id??0)|0;
        if(name==='GetDefaultWorld')return struct(T.world,{id:1});
        if(name==='IsNull')return +!x.id;
        if(name==='get_node'||name==='get_polygon')return copy(x.node);
        if(name==='get_position')return copy(x.position);
        if(name==='.ctor'){
            const object=create(T,a,d,c);
            if(self?.$ref)S.write(self,object);
            return object;
        }
        if(name==='Dispose'){
            if(type===T.world){x.id=0;return}
            if(x.state){x.state.process=null;x.state.live=false;x.state=null}
            return;
        }
        if(name==='IsValid'&&!args.length)return +!!x.id;
        if(type===T.world&&!x.id||type===T.buffer&&!validBuffer(x))fail('The world or query was disposed');
        if(name==='AddDependency'){S.jobs.handle('Complete',copy(S.get(a)),[]);return}
        graph();
        const buffer=legacy?x:a;
        const node=record(a);
        switch(name){
            case 'IsValid':return +!!node;
            case 'GetAgentTypeIdForPolygon':
            case 'GetAgentTypeIdForNode':return node?.type??-1;
            case 'GetAreaIndexForNode':return node?.area??-1;
            case 'GetNodeType':
            case 'GetPolygonType':return node?+!!node.link:-1;
            case 'GetLinkNode':return asNode(T,lookup.get(owners.get(a?.entry)));
            case 'MapLocation':return map(T,a,d,c,h);
            case 'CreateLocation':{
                const g=record(d),hit=pointAt(g,a);
                return where(T,hit?g:null,hit?.point);
            }
            case 'MoveLocation':return move(T,a,d,c);
            case 'MoveLocations':
            case 'MoveLocationsInSameAreas':{
                const count=b().count(a);
                if(b().count(d)!==count||typeof c!=='number'&&b().count(c)!==count)
                    fail('Movement slices must have matching lengths','ArgumentException');
                for(let i=0;i<count;i++){
                    const mask=typeof c==='number'?c:b().get(c,i);
                    b().put(a,i,move(T,b().get(a,i),b().get(d,i),mask));
                }
                return;
            }
            case 'GetEdgesAndNeighbors':return neighbors(T,node,args);
            case 'GetPortalPoints':{
                const other=record(d),portal=node?.adjacent.find(p=>p.to===other);
                S.write(c,portal?M.single(portal.left):v());
                S.write(h,portal?M.single(portal.right):v());
                return +!!portal;
            }
            case 'GetInstanceTransform':
                S.write(d,copy(node?.mesh?.position||v()));
                S.write(c,copy(node?.mesh?.rotation||q()));
                return;
            case 'PolygonLocalToWorldMatrix':
            case 'PolygonWorldToLocalMatrix':{
                const p=node?.mesh?.position||v(),r=node?.mesh?.rotation||q();
                const matrix=S.values.call('Matrix4x4','TRS',null,[p,r,v(1,1,1)]);
                return name==='PolygonLocalToWorldMatrix'?matrix:S.values.call('Matrix4x4','get_inverse',matrix,[]);
            }
            case 'GetGeneratedLinksCount':
            case 'GetGeneratedLinkNodes':{
                const links=a?.entry?.valid?a.entry.generated||[]:[];
                if(name==='GetGeneratedLinksCount')return links.length;
                if(c<0||h<0)fail('Link range must be nonnegative','ArgumentOutOfRangeException');
                const count=Math.max(0,Math.min(b().count(d),h,links.length-c));
                for(let i=0;i<count;i++)b().put(d,i,asNode(T,lookup.get(owners.get(links[c+i]))));
                return count;
            }
            case 'BeginFindPath':return legacy?begin(x,a,d,c,h):begin(a,d,c,h,e);
            case 'ContinueFindPath':
            case 'UpdateFindPath':return legacy?step(x,a,d):step(a,d,c);
            case 'EndFindPath':return finish(buffer,legacy?a:d);
            case 'GetPathResult':
            case 'GetResultFromFindPath':return result(T,buffer,legacy?a:d);
            case 'Raycast':return cast(T,args);
        }
        fail('Unsupported query '+type+'.'+name);
    }
    return {handles,zero,call};
}
