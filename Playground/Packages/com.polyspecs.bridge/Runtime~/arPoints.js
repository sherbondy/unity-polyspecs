// AR Foundation exposes one changing point trackable per device cloud.
// The manager owns slices valid until the next sample. Direct subsystem
// calls allocate independent NativeArrays using the caller's allocator.
function polyARPoints(M,S,C){
    const {v,q,copy,len,sub:minus,dot,unit}=M;
    const {ar,sub,value,format,array}=C.values;
    const api=C.host.points,owners=new Set();
    const native='Unity.Collections.NativeArray`1',slice='Unity.Collections.NativeSlice`1';
    const empty=()=>S.zero(native);
    const available=()=>!!api&&api.available!==false;
    let active=false;
    function describe(d){
        d.supportsFeaturePoints=!!available();
        d.supportsUniqueIds=!!(available()&&api.identifiers!==false);
        d.supportsConfidence=!!(available()&&api.confidence);
    }
    function dispose(data){
        if(!data)return;
        for(const a of [data.m_Positions,data.m_Identifiers,data.m_ConfidenceValues])
            if(a?.block?.live)S.buffers.dispose(a);
    }
    function payload(row,how){
        if(![2,3,4].includes(how))throw S.exception('Expected a valid allocator','System.ArgumentException');
        const result=value(sub+'XRPointCloudData',{m_Positions:empty(),m_Identifiers:empty(),m_ConfidenceValues:empty()});
        if(!row)return result;
        try{
            result.m_Positions=array(row.positions,how,v(),12);
            if(row.ids)result.m_Identifiers=array(row.ids,how,0,8);
            if(row.confidence)result.m_ConfidenceValues=array(row.confidence,how,0,4);
            return result;
        }catch(e){dispose(result);throw e}
    }
    function release(c){
        owners.delete(c);
        dispose(c.data);c.data=c.snapshot=null;c.revised=false;
    }
    function pause(){
        if(active)api.configure(false);
        active=false;
    }
    function reset(){
        pause();api?.reset?.();
    }
    function close(){
        pause();
        for(const c of owners)release(c);
        api?.close?.();
    }
    function row(raw,holder){
        const src=raw.positions,n=src?.length;
        if(!Number.isSafeInteger(n)||n>262144)return null;
        const positions=new Array(n);
        for(let i=0;i<n;i++){
            const p=src[i];
            if(!p||!Number.isFinite(p.x+p.y+p.z))return null;
            const relative=M.single(S.unityProject(holder,p,true));
            if(!Number.isFinite(relative.x+relative.y+relative.z))return null;
            positions[i]=relative;
        }
        // IDs are not particle indices. Omit a channel if the device has
        // rounded an identifier, duplicated it or sent an incomplete list.
        let ids=null,confidence=null;
        if(api.identifiers!==false&&raw.ids?.length===n&&raw.ids.every(Number.isSafeInteger)&&
            new Set(raw.ids).size===n)ids=raw.ids;
        if(api.confidence&&raw.confidence?.length===n&&raw.confidence.every(x=>x>=0&&x<=1))
            confidence=raw.confidence.map(Math.fround);
        return {positions,ids,confidence};
    }
    function lost(c){
        if(c&&c.trackingState===2){c.trackingState=1;C.update(c)}
    }
    function tick(on){
        const m=on&&C.manager('PointCloud');
        if(!m||!available()){
            pause();
            if(m)for(const c of m.rows.values())lost(c);
            return;
        }
        if(!active)active=api.configure(true)!==false;
        let c=m.rows.values().next().value;
        if(!active||!C.tracking()){lost(c);return}
        const raw=api.scan();
        if(raw===undefined)return;
        if(raw===null){if(c)C.remove(c);return}
        if(!c&&!raw.positions?.length)return;
        const holder=C.parent(m.$node),snapshot=row(raw,holder);
        if(!snapshot){lost(c);return}
        const data=payload(snapshot,4);
        const apply=t=>{
            dispose(t.data);
            t.snapshot=snapshot;t.data=data;
            t.trackingState=2;t.revised=true;owners.add(t);
        };
        if(!c)C.spawn(m,C.scenePose(holder),apply);
        else{C.setPose(c,C.scenePose(holder));apply(c);C.update(c)}
    }
    function events(){
        for(const c of owners)if(c.revised&&c.listeners&&C.live(c)&&c.manager){
            c.revised=false;
            S.broadcast(c.listeners,[value(ar+'ARPointCloudUpdatedEventArgs',{})]);
        }
    }
    // AR Foundation uses a five-degree aperture (2.5 degrees to each
    // side) around the session ray. A trackable pose has no scale. The
    // prefab can scale its visual independently of the measured positions.
    const fp=Math.fround,threshold=fp(Math.cos(fp(fp(Math.PI/180)*5)*.5));
    function hits(request,ray,mask,source,raw){
        const m=raw?request:C.manager('PointCloud');
        if(!(mask&16)||!m||!C.enabled(m)||!C.tracking())return [];
        const out=[],holder=C.parent(request.$node);
        const transform=S.component(holder,'Transform');
        const start=raw?ray.origin:S.unityProject(holder,ray.origin,true);
        const direction=raw?ray.direction:M.rotate(M.inv(S.unityWorld(holder).q),ray.direction);
        for(const c of m.rows.values()){
            if(c.trackingState!==2||!c.data)continue;
            const local=S.unityLocal(c.$node),inverse=M.inv(local.q);
            const origin=M.rotate(inverse,minus(start,local.p));
            const dir=unit(M.rotate(inverse,direction));
            const positions=c.data.m_Positions;
            for(let i=0,end=S.buffers.count(positions);i<end;i++){
                const p=S.buffers.get(positions,i),delta=minus(p,origin),distance=fp(len(delta));
                if(!(distance>0&&fp(fp(dot(delta,dir))/distance)>=threshold))continue;
                const pose={position:M.single(M.add(local.p,M.rotate(local.q,p))),rotation:q()};
                const hit=value(sub+'XRRaycastHit',{trackableId:copy(c.trackableId),pose,
                    distance:Math.fround(distance),hitType:16});
                // ARRaycastManager resolves trackable references for planes,
                // boxes and markers. Feature points retain just the cloud ID.
                out.push(raw?hit:value(ar+'ARRaycastHit',{hit,transform,trackable:null,
                    distance:fp(len(minus(S.unityProject(holder,pose.position),source)))}));
            }
        }
        return out;
    }
    function view(a){
        return a?.block?S.buffers.call(slice,'op_Implicit',null,[a],null,a.block.stride):null;
    }
    function call(type,name,x,args){
        const [a,b,d]=args;
        switch(name){
            case 'get_positions':return view(x.data?.m_Positions);
            case 'get_identifiers':return view(x.data?.m_Identifiers);
            case 'get_confidenceValues':{
                const values=x.data?.m_ConfidenceValues;
                return values?.block?copy(values):null;
            }
            case 'add_updated':case 'remove_updated':x.listeners=S.combine(x.listeners,a,name[0]==='r');return;
            case 'GetPointCloudData':{
                if(!C.enabled(x.manager))
                    throw S.exception('Point tracking is not running','System.InvalidOperationException');
                return payload(x.manager.rows.get(format(a))?.snapshot,b);
            }
            case 'Raycast':{
                return array(hits(x,a,b,a.origin,true),d,C.values.zero(sub+'XRRaycastHit'),56);
            }
        }
        throw Error(type+'.'+name);
    }
    return {tick,events,available,describe,hits,release,pause,reset,close,call};
}
