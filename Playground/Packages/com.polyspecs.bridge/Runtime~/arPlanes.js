// AR planes are observations in Unity world coordinates. Their trackable
// identities are independent of prefab lifetime and native wrapper objects.
function polyARPlanes(M,S,C){
    const {host,values:V,manager,parent,relative,spawn,update,remove,enabled,live,setPose}=C;
    const {ar,sub,value}=V;
    const {v,v2,q,unit,copy,add,sub:delta,rotate,product,inv,dot,len,scale}=M;
    const driver=host.planes,observations=new Map(),rays=new Set();
    const xrHit=sub+'XRRaycastHit',hit=ar+'ARRaycastHit';
    const planeBoundary=ar+'ARPlaneBoundaryChangedEventArgs',rayUpdate=ar+'ARRaycastUpdatedEventArgs';
    const list='System.Collections.Generic.List`1',array='Unity.Collections.NativeArray`1';
    const up=v(0,1,0);
    const fail=name=>{throw S.exception('Invalid AR raycast argument','System.'+name+'Exception')};
    const world=(n,p)=>({position:S.unityProject(n,p.position),rotation:product(S.unityWorld(n).q,p.rotation)});
    const worldPose=x=>world(x.transform?.$node||fail('NullReference'),x.hit.pose);
    const fields=(trackableId,pose,distance,hitType)=>value(xrHit,{trackableId,pose,distance:Math.fround(distance),hitType});
    const managed=(raw,distance,transform,trackable)=>value(hit,{hit:raw,distance:Math.fround(distance),transform,trackable:trackable||null});
    const valid=p=>p&&Number.isFinite(p.x+p.y+(p.z??0));
    function clearBoundary(c){
        if(c.boundary?.block)S.buffers.dispose(c.boundary);
        c.boundary=null;
    }
    function geometry(c,row){
        const points=row.boundary.map(M.single),prior=c.sentBoundary||[];
        c.alignment=row.alignment;c.classifications=row.classifications;
        c.centerInPlaneSpace=M.single(row.center);c.size=M.single(row.size);
        if(!c.boundary||c.boundary.size!==points.length){
            clearBoundary(c);
            c.boundary=V.array(points,4,v2(),8);
        }else for(let i=0;i<points.length;i++)S.buffers.put(c.boundary,i,points[i]);
        if(c.listeners&&(points.length!==prior.length||!c.vertexChangedThreshold||
            points.some((p,i)=>Math.hypot(p.x-prior[i].x,p.y-prior[i].y)>c.vertexChangedThreshold))){
            c.sentBoundary=points.map(copy);
            c.dirtyBoundary=true;
        }
    }
    function detach(c){
        if(c.kind==='Raycast')rays.delete(c);
        if(c.kind==='Plane'){
            if(c.observation?.plane===c)c.observation.plane=null;
            c.observation=null;
        }
    }
    function destroy(c){detach(c);clearBoundary(c)}
    function moved(a,b){
        if(!a)return true;
        const x=a.rotation,y=b.rotation;
        return len(delta(a.position,b.position))>1e-6||
            Math.abs(x.x-y.x)+Math.abs(x.y-y.y)+Math.abs(x.z-y.z)+Math.abs(x.w-y.w)>1e-6;
    }
    function apply(record,m,row){
        // Raycasts may keep receiving observations while the plane
        // manager is disabled. Compare against the last pose committed
        // to that manager, even after many frames of independent queries.
        const before=record.applied;
        record.row=row;
        if(!m)return;
        record.applied=row;
        let c=record.plane;
        if(c&&c.manager!==m){remove(c);c=null}
        if(!c){
            const created=spawn(m,row.pose,created=>{
                created.observation=record;record.plane=created;
                created.trackingState=2;
                created.alignment=row.alignment;
                created.classifications=row.classifications;
                created.size=M.single(row.size);
                created.centerInPlaneSpace=M.single(row.center);
            },record.trackableId);
            // Unity activates the prefab before dispatching the new boundary.
            // Subscribers in OnEnable must see the first shape, too.
            if(created.manager===m)geometry(created,row);
            return;
        }
        const shape=before?.revision!==row.revision||before.size.x!==row.size.x||before.size.y!==row.size.y;
        const pose=moved(before?.pose,row.pose);
        if(pose)setPose(c,row.pose);
        if(shape)geometry(c,row);
        if(pose||shape||c.trackingState!==2)update(c);
        c.trackingState=2;
    }
    function lost(c){
        if(c?.manager&&c.trackingState!==1){
            c.trackingState=1;update(c);
            if(c.kind==='Raycast')c.dirtyPose=true;
        }
    }
    function collect(on){
        const m=on&&manager('Plane'),r=on&&manager('Raycast');
        const mask=m?m.requestedDetectionMode:r?3:0;
        const mode=driver?.configure(mask&3)||0;
        for(const p of C.managers)if(p.kind==='Plane')p.currentDetectionMode=p===m?mode:0;
        if(!on||!C.tracking()){
            for(const item of observations.values())lost(item.plane);
            return;
        }
        if(!m&&!r)return;
        for(const item of observations.values())item.seen=false;
        if(mode)for(const row of driver.scan()){
            if(!(mode&(row.alignment===200?2:1))||!valid(row.pose?.position)||!valid(row.size)||
                !(row.size.x>0&&row.size.y>0))continue;
            let record=observations.get(row.id);
            if(!record){
                record={trackableId:C.newId((m||r).$node),seen:true};
                observations.set(row.id,record);
            }
            record.seen=true;
            apply(record,m,row);
        }
        for(const [key,record] of observations)if(!record.seen){
            if(!m&&record.plane)continue;
            if(record.plane)remove(record.plane);
            observations.delete(key);
        }
    }
    function inside(x,z,boundary){
        let winding=0;
        for(let i=0,j=boundary.length-1;i<boundary.length;j=i++){
            const a=boundary[j],b=boundary[i];
            const side=(b.x-a.x)*(z-a.y)-(x-a.x)*(b.y-a.y);
            if(a.y<=z){
                if(b.y>z&&side>0)winding++;
            }else if(b.y<=z&&side<0)winding--;
        }
        return winding!==0;
    }
    function intersections(m,ray,mask,source,raw=false){
        if(!enabled(m)||!C.tracking()||!valid(ray?.origin)||!valid(ray.direction)||!len(ray.direction))return [];
        const hits=!raw&&(mask&16)&&C.points?C.points.hits(m,ray,mask,source,false):[];
        const holder=parent(m.$node),direction=unit(ray.direction);
        const transform=S.component(holder,'Transform');
        let native;
        if(mask&15)for(const item of observations.values()){
            if(!item.seen)continue;
            const {row,plane,trackableId}=item;
            if(raw&&plane?.manager!==m)continue;
            const {position,rotation}=row.pose,normal=rotate(rotation,up);
            const denominator=dot(normal,direction);
            if(Math.abs(denominator)<1e-8)continue;
            const t=dot(delta(position,ray.origin),normal)/denominator;
            if(!(t>0)||!Number.isFinite(t))continue;
            const point=add(ray.origin,scale(direction,t));
            const {x,z}=rotate(inv(rotation),delta(point,position));
            let flags=mask&4;
            if(mask&10&&Math.abs(x-row.center.x)<=row.size.x/2&&Math.abs(z-row.center.y)<=row.size.y/2)
                flags|=mask&10;
            if(mask&1){
                if(native===undefined)native=driver?.cast?.(ray)??null;
                if(native?native.has(row.id):inside(x,z,row.boundary))flags|=1;
            }
            if(!flags)continue;
            const pose=relative(holder,{position:point,rotation});
            const distance=raw?t:len(delta(pose.position,S.unityProject(holder,ray.origin,true)));
            const data=fields(copy(trackableId),pose,distance,flags);
            hits.push(raw?data:managed(data,len(delta(point,source)),transform,plane));
        }
        if(!raw)hits.sort((a,b)=>a.hit.distance-b.hit.distance);
        return hits;
    }
    function screen(p){
        const camera=S.doc.xr?.head?S.component(S.map[S.doc.xr.head],'Camera'):S.call('Camera','get_main',null,[]);
        if(!camera)return null;
        return {ray:S.call('Camera','ScreenPointToRay',camera,[v(p.x,p.y)]),source:S.unityWorld(camera.$node).p};
    }
    function raycast(m,a,b,mask){
        if(!b)fail('ArgumentNull');
        S.collections.call(list,'Clear',b,[]);
        const request=a.origin?{ray:a,source:a.origin}:screen(a);
        if(!request)return 0;
        const hits=intersections(m,request.ray,mask??-1,request.source);
        for(const h of hits)S.collections.addList(b,h);
        return +!!hits.length;
    }
    function planeCast(m,a,mask,allocator){
        const n=parent(m.$node);
        const ray={origin:S.unityProject(n,a.origin),direction:rotate(S.unityWorld(n).q,a.direction)};
        const hits=intersections(m,ray,mask,ray.origin,true);
        return V.array(hits,allocator,V.zero(xrHit),56);
    }
    // A continuing ray stays fixed in world space after placement. Refine
    // its estimate as surface geometry becomes available or is corrected.
    function refresh(c){
        const {ray,source}=c.request;
        const first=intersections(c.manager,ray,3,source)[0];
        if(!first){lost(c);return}
        const pose=worldPose(first);
        if(c.trackingState!==2||moved(c.previous,pose)||c.plane!==first.trackable||
            !V.equal(c.hitTrackableId,first.hit.trackableId)||Math.abs(c.distance-first.hit.distance)>1e-6){
            setPose(c,pose);
            c.previous=pose;c.hitTrackableId=copy(first.hit.trackableId);c.distance=first.hit.distance;c.plane=first.trackable;
            c.trackingState=2;c.dirtyPose=true;update(c);
        }
    }
    function sessionRay(m,input){
        if(!input||!enabled(m))return null;
        if(!input.origin){
            if(!valid(input))return null;
            return screen(v2(input.x*S.call('Screen','get_width',null,[]),input.y*S.call('Screen','get_height',null,[])));
        }
        if(!valid(input.origin)||!valid(input.direction)||!len(input.direction))return null;
        const holder=parent(m.$node);
        const source=S.unityProject(holder,input.origin);
        return {source,ray:{origin:source,direction:rotate(S.unityWorld(holder).q,input.direction)}};
    }
    function provider(m,name,args){
        const [a,b,c,d]=args;
        if(name==='RemoveRaycast'){
            const item=m.rows.get(V.format(a));
            if(item)remove(item);
            return;
        }
        const request=sessionRay(m,a);
        if(name==='TryAddRaycast'){
            const r=request?addRay(m,null,b,request):null;
            S.write(c,r?C.records.capture(r):V.zero(sub+'XRRaycast'));
            return +!!r;
        }
        if(name==='Raycast'){
            const hits=request?intersections(m,request.ray,b,request.source):[];
            return V.array(hits.map(h=>h.hit).filter(h=>d===undefined||h.distance<=d),c,V.zero(xrHit),56);
        }
        throw Error('XRRaycastSubsystem.'+name);
    }
    function addRay(m,point,estimate,request=null){
        if(!enabled(m)||!driver||!C.tracking()||!Number.isFinite(estimate)||estimate<=0)return null;
        if(!request)request=screen(point);
        if(!request)return null;
        const {ray,source}=request;
        const holder=parent(m.$node);
        const unitDistance=len(delta(S.unityProject(holder,add(source,unit(ray.direction)),true),
            S.unityProject(holder,source,true)));
        if(!Number.isFinite(unitDistance)||unitDistance<=0)return null;
        const position=add(source,scale(unit(ray.direction),estimate/unitDistance));
        return spawn(m,{position,rotation:q()},c=>{
            c.request={ray:copy(ray),source:copy(source)};
            c.distance=Math.fround(estimate);c.plane=null;c.trackingState=1;
            rays.add(c);refresh(c);
        });
    }
    function tick(on){
        collect(on);
        for(const ray of rays){
            if(!enabled(ray.manager)||!live(ray)||!C.tracking())lost(ray);
            else refresh(ray);
        }
    }
    function events(){
        for(const record of observations.values()){
            const plane=record.plane;
            if(plane?.dirtyBoundary&&enabled(plane.manager)&&live(plane)&&plane.listeners){
                plane.dirtyBoundary=false;
                S.broadcast(plane.listeners,[value(planeBoundary,{plane})]);
            }
        }
        for(const raycast of rays){
            if(raycast.dirtyPose&&live(raycast)){
                raycast.dirtyPose=false;
                S.broadcast(raycast.listeners,[value(rayUpdate,{raycast})]);
            }
        }
    }
    function reset(){observations.clear();rays.clear()}
    function close(){
        for(const c of C.objects)if(c.kind==='Plane')clearBoundary(c);
        reset();driver?.close();
    }
    function eq(a,b){
        if(b?.$box)b=b.value;
        if(!a||a.$type!==b?.$type)return false;
        if(a.$type===xrHit)return V.equal(a.trackableId,b.trackableId)&&a.distance===b.distance&&a.hitType===b.hitType&&
            arSame(a.pose.position,b.pose.position)&&arSame(a.pose.rotation,b.pose.rotation);
        if(a.$type===hit)return eq(a.hit,b.hit)&&a.distance===b.distance&&a.transform===b.transform&&a.trackable===b.trackable;
        if(a.$type===planeBoundary)return a.plane===b.plane;
        return a.raycast===b.raycast;
    }
    const arSame=(a,b)=>a.x===b.x&&a.y===b.y&&a.z===b.z&&a.w===b.w;
    const combine=(a,b)=>Math.imul(a,486187739)+b|0;
    function hash(x){
        if(x.$type===xrHit){
            const p=S.boxes.hash(x.pose.position)^S.boxes.hash(x.pose.rotation)<<2;
            return combine(combine(combine(V.hash(x.trackableId),p),M.floatHash(x.distance)),x.hitType);
        }
        if(x.$type===hit)return combine(combine(combine(hash(x.hit),M.floatHash(x.distance)),S.boxes.hash(x.transform)),S.boxes.hash(x.trackable));
        return S.boxes.hash(x.plane||x.raycast);
    }
    function call(type,name,target,args){
        const x=S.get(target),[a,b,c,d]=args;
        function write(v){if(target?.$ref)S.write(target,v);return v}
        if(type===sub+'TrackableTypeExtensions')return name==='get_allPlaneTypes'?15:+!!(a&15);
        if(type===sub+'PlaneClassificationExtensions'){
            if(name==='ConvertToPlaneClassifications')return [0,16,4,1,256,128,2,32][a]??2147483648;
            // The legacy conversion receives its enum by value in ARF 6.7.
            return;
        }
        if(type===hit||type===xrHit||type===planeBoundary||type===rayUpdate){
            if(name==='Equals')return +eq(x,a);
            if(name==='GetHashCode')return hash(x);
            if(name==='op_Equality')return +eq(a,b);
            if(name==='op_Inequality')return +!eq(a,b);
            if(type===hit)switch(name){
                case '.ctor':return write(managed(copy(a),b,c||fail('ArgumentNull'),d));
                case 'get_distance':return x.distance;
                case 'get_pose':return worldPose(x);
                case 'get_trackableId':return copy(x.hit.trackableId);
                case 'get_hitType':return x.hit.hitType;
                case 'get_sessionRelativePose':return copy(x.hit.pose);
                case 'get_sessionRelativeDistance':return x.hit.distance;
                case 'get_trackable':return x.trackable;
                case 'CompareTo':return Math.sign(x.hit.distance-a.hit.distance);
            }
            if(type===xrHit){
                if(name==='.ctor')return write(fields(copy(a),copy(b),c,d));
                if(name==='get_defaultValue')return fields(V.id(),{position:v(),rotation:q()},0,0);
                if(name.startsWith('get_'))return copy(x[name.slice(4)]);
                if(name.startsWith('set_')){x[name.slice(4)]=copy(a);return}
            }
            if(type===planeBoundary){
                if(name==='.ctor')return write(value(type,{plane:a||fail('ArgumentNull')}));
                if(name==='ToString')return 'ARPlane '+(x.plane?V.format(x.plane.trackableId):'(null)')+' boundary updated';
                if(name==='get_plane')return x.plane;
            }
            if(type===rayUpdate&&name==='get_raycast')return x.raycast;
        }
        const m=x?.subsystemDescriptor?x.manager:x;
        switch(name){
            case 'Raycast':return m.kind==='Plane'?planeCast(m,a,b,c):raycast(m,a,b,c);
            case 'AddRaycast':return addRay(m,a,b);
            case 'RemoveRaycast':
                if(!a)fail('ArgumentNull');
                if(a.manager===m)remove(a);
                return;
            case 'get_requestedPlaneDetectionMode':case 'get_requestedDetectionMode':return m.requestedDetectionMode;
            case 'set_requestedPlaneDetectionMode':case 'set_requestedDetectionMode':m.requestedDetectionMode=a;return;
            case 'get_currentPlaneDetectionMode':case 'get_currentDetectionMode':return m.currentDetectionMode;
            case 'get_distance':return x.distance??0;
            case 'get_plane':return x.plane||null;
            case 'get_vertexChangedThreshold':return x.vertexChangedThreshold;
            case 'set_vertexChangedThreshold':x.vertexChangedThreshold=Math.max(a,0);return;
            case 'add_boundaryChanged':case 'add_updated':case 'remove_boundaryChanged':case 'remove_updated':
                x.listeners=S.combine(x.listeners,a,name[0]==='r');return;
            case 'get_subsumedBy':return null;
            case 'get_normal':return rotate(S.unityWorld(x.$node).q,up);
            case 'get_infinitePlane':{
                const w=S.unityWorld(x.$node),normal=rotate(w.q,up);
                return {$type:'Plane',normal,distance:-dot(normal,w.p)};
            }
            case 'get_alignment':return x.alignment??0;
            case 'get_classification':return 0;
            case 'get_classifications':return x.classifications??0;
            case 'get_centerInPlaneSpace':return copy(x.centerInPlaneSpace||v2());
            case 'get_center':{
                const p=x.centerInPlaneSpace||v2();
                return S.unityProject(x.$node,v(p.x,0,p.y));
            }
            case 'get_extents':return x.size?v2(x.size.x/2,x.size.y/2):v2();
            case 'get_size':return copy(x.size||v2());
            case 'get_boundary':return x.boundary?{...x.boundary,owns:false,readOnly:true}:S.zero(array);
        }
        throw Error(type+'.'+name);
    }
    return {call,provider,detach,destroy,tick,events,close,reset};
}
