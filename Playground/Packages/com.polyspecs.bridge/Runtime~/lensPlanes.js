// TrackedPlane exposes a coarse mesh, not an AR Foundation polygon.
// Project the mesh onto the local XZ plane, validating units and bounds
// before exposing a convex boundary. Leave missing geometry unavailable.
function polyPlaneShape(plane) {
    const width=plane.size.x,depth=plane.size.z;
    const p=plane.pivot;
    const empty={x:p?.x||0,z:p?.z||0,width,depth,vertices:[]};
    if(!(width>0&&depth>0))return empty;
    let xyz;
    try{xyz=plane.mesh?.getVertexDataForAttribute('position')}catch{return empty}
    if(!xyz||xyz.length<9||xyz.length%3||xyz.length>3*65536)return empty;
    const inverse=plane.transform.inverse();
    const tolerance=Math.max(.5,.025*Math.max(width,depth));
    const world=p?inverse.multiplyPoint(p):null;
    function project(asWorld){
        let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity,maxY=0;
        const vertices=[];
        for(let i=0;i<xyz.length;i+=3){
            const v=new vec3(xyz[i],xyz[i+1],xyz[i+2]);
            const {x,y,z}=asWorld?inverse.multiplyPoint(v):v;
            if(!Number.isFinite(x+y+z)||Math.abs(y)>tolerance)return;
            maxY=Math.max(maxY,Math.abs(y));
            x0=Math.min(x0,x);x1=Math.max(x1,x);z0=Math.min(z0,z);z1=Math.max(z1,z);
            vertices.push([x,z]);
        }
        const x=(x0+x1)*.5,z=(z0+z1)*.5;
        const bounds=Math.max(Math.abs(x1-x0-width),Math.abs(z1-z0-depth));
        if(bounds>tolerance)return;
        const center=world?Math.min(Math.hypot(x-p.x,z-p.z),Math.hypot(x-world.x,z-world.z,world.y)):0;
        return {x,z,width,depth,vertices,error:maxY+bounds+center};
    }
    const local=project(false),global=project(true);
    const shape=local&&(!global||local.error<=global.error)?local:global;
    if(!shape)return empty;
    const sorted=shape.vertices.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    function half(points){
        const hull=[];
        for(const c of points){
            while(hull.length>1){
                const a=hull[hull.length-2],b=hull[hull.length-1];
                if((b[0]-a[0])*(c[1]-a[1])>(c[0]-a[0])*(b[1]-a[1]))break;
                hull.pop();
            }
            hull.push(c);
        }
        hull.pop();return hull;
    }
    // Counterclockwise in Lens XZ becomes clockwise in Unity XZ.
    const vertices=half(sorted).concat(half(sorted.reverse()));
    shape.vertices=vertices.length>=3?vertices:[];
    return shape;
}

// Collect tracked surfaces by native identity. Different script wrappers
// can refer to the same plane. Event order and array indices are unstable.
function polyLensPlanes(M,coords,script,tracking,log) {
    const planes=new Set(),hooks=[];
    let previous=null,selected=null,revision=0,sequence=0,configured=-1,unavailable=false,closed=false;
    const same=(a,b)=>a===b||a.isSame(b);
    const find=p=>{for(const entry of planes)if(same(entry.source,p))return entry};
    function changed(event,remove){
        if(closed||configured===0)return;
        for(const p of event.getPlanes()){
            const row=find(p);
            if(remove||!p.isValid){if(row)planes.delete(row);continue}
            const entry=row||{id:++sequence};
            entry.source=p;entry.revision=++revision;entry.data=null;
            planes.add(entry);
        }
    }
    function listen(kind,fn){
        const hook=script.createEvent(kind);
        hooks.push(hook);hook.bind(fn);
    }
    function release(){
        for(const hook of hooks)try{script.removeEvent(hook)}catch{}
        hooks.length=0;planes.clear();
        if(previous){
            try{
                const opts=tracking.worldOptions;
                if(opts.nativePlaneTrackingType===selected){
                    opts.nativePlaneTrackingType=previous.mode;
                    if(previous.semantic!==undefined&&opts.enablePlaneClassification===true)
                        opts.enablePlaneClassification=previous.semantic;
                }
            }catch{}
            previous=null;
        }
        selected=null;
    }
    function configure(mode){
        if(closed||unavailable)return 0;
        mode=mode&3;
        if(mode===configured)return mode;
        configured=mode;
        if(!mode){release();return 0}
        try{
            if(!tracking||tracking.worldTrackingCapabilities?.planesTrackingSupported===false)return disable();
            if(!hooks.length){
                listen('WorldTrackingPlanesAddedEvent',e=>changed(e,false));
                listen('WorldTrackingPlanesUpdatedEvent',e=>changed(e,false));
                listen('WorldTrackingPlanesRemovedEvent',e=>changed(e,true));
                listen('WorldTrackingResetEvent',()=>planes.clear());
            }
            const opts=tracking.worldOptions;
            // DeviceTracking returns a live object. Its fields are mutable,
            // but replacing worldOptions throws on Snap OS.
            if(!previous){
                previous={mode:opts.nativePlaneTrackingType};
                try{previous.semantic=opts.enablePlaneClassification}catch{}
            }
            const kinds=NativePlaneTrackingType;
            selected=[kinds.None,kinds.Horizontal,kinds.Vertical,kinds.Both][mode];
            opts.nativePlaneTrackingType=selected;
            if(previous.semantic!==undefined&&!previous.semantic){
                try{opts.enablePlaneClassification=true}catch{previous.semantic=undefined}
            }
            return mode;
        }catch{return disable()}
    }
    function disable(){
        unavailable=true;release();
        log('Plane detection unavailable on this host');
        return 0;
    }
    function semantic(p){
        // UnityEngine.XR.ARSubsystems.PlaneClassifications flags.
        if(typeof TrackedPlaneClassification==='undefined')return 0;
        const c=TrackedPlaneClassification;
        switch(p.classification){
            case c.Floor:return 4;
            case c.Ceiling:return 1;
            case c.Wall:return 16;
            case c.Seat:return 128;
            case c.Table:return 256;
            case c.Door:return 2;
            case c.Window:return 32;
            default:return 0;
        }
    }
    function measure(entry,factor) {
        const p=entry.source,shape=polyPlaneShape(p);
        const {v2}=M,vertical=p.orientation===TrackedPlaneOrientation.Vertical;
        const normal=p.transform.multiplyDirection(new vec3(0,1,0));
        return {id:entry.id,revision:entry.revision,alignment:vertical?200:normal.y>=0?100:101,
            classifications:semantic(p),center:v2(shape.x*factor,-shape.z*factor),size:v2(shape.width*factor,shape.depth*factor),
            boundary:shape.vertices.map(([x,z])=>v2(x*factor,-z*factor))};
    }
    function scan(){
        const rows=[];
        if(planes.size){
            const k=coords.units();
            if(!Number.isFinite(k)||k<=0)return rows;
            for(const entry of planes){
                const p=entry.source;
                if(!p.isValid){planes.delete(entry);continue}
                if(!(configured&(p.orientation===TrackedPlaneOrientation.Vertical?2:1)))continue;
                if(!entry.data||entry.scale!==k){entry.data=measure(entry,k);entry.scale=k}
                if(entry.data.size.x>0&&entry.data.size.y>0)rows.push({...entry.data,pose:coords.pose(p.transform)});
            }
        }
        return rows;
    }
    function cast(ray){
        if(!planes.size||typeof WorldRaycast==='undefined'||typeof WorldRaycast.raycastPlanes!=='function')return null;
        const {add,scale,unit}=M;
        const end=add(ray.origin,scale(unit(ray.direction),10000*coords.units()));
        const hits=new Map();
        for(const result of WorldRaycast.raycastPlanes(coords.to(ray.origin),coords.to(end))){
            const entry=find(result.plane);
            if(entry&&!hits.has(entry.id))hits.set(entry.id,coords.from(result.position));
        }
        return hits;
    }
    function close(){
        closed=true;release();
    }
    return {configure,scan,cast,close,get available(){
        return !unavailable&&!closed&&!!tracking&&tracking.worldTrackingCapabilities?.planesTrackingSupported!==false;
    }};
}
