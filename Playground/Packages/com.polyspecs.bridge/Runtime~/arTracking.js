// XR Core Utils exposes a live, read-only List and a fixed range over an
// IReadOnlyList. Slices keep the original backing list and enumerate only
// their range. An enumerator copy owns its own index.
function polyXRLists(M,S){
    const root='Unity.XR.CoreUtils.Collections.ReadOnlyList',list=root+'`1',span=root+'Span`1';
    const error=name=>{throw S.exception('Invalid list or range','System.'+name+'Exception')};
    const unbox=x=>x?.$box?x.value:x;
    const cache=[];
    function readOnly(source){
        if(source==null)error('ArgumentNull');
        return {$type:list,$readOnly:true,source};
    }
    function view(src,start=0,length=null){
        if(src==null)error('ArgumentNull');
        const data=src.rangeSource||src.source||src;
        const count=src.rangeSource?src.size:data.length;
        if(length==null)length=count;
        if(!Number.isInteger(start)||!Number.isInteger(length)||start<0||length<0||length>count-start)
            error('ArgumentOutOfRange');
        return {$type:span,$struct:true,rangeSource:data,offset:(src.offset||0)+start,size:length};
    }
    function items(x){return x.rangeSource?x.rangeSource.slice(x.offset,x.offset+x.size):x.source}
    function same(a,b){
        a=unbox(a);b=unbox(b);
        if(a===b)return true;
        return !!a&&!!b&&a.$type===b.$type&&a.source===b.source&&a.rangeSource===b.rangeSource&&
            a.offset===b.offset&&a.size===b.size&&a.index===b.index;
    }
    const at=(x,i)=>{
        if(i<0||!Number.isInteger(i)||i>=(x.rangeSource?x.size:x.source.length))error('ArgumentOutOfRange');
        return M.copy((x.rangeSource||x.source)[(x.offset||0)+i]);
    };
    function call(type,name,target,args){
        const x=S.get(target),[a,b,c]=args;
        switch(name){
            case '.ctor':{
                const v=type===list?readOnly(a):view(a,b,c);
                if(target?.$ref)S.write(target,v);
                return v;
            }
            case 'Empty':return type===list?readOnly(cache):view(cache);
            case 'get_Count':return x.rangeSource?x.size:x.source.length;
            case 'get_Item':return at(x,a);
            case 'Slice':return view(x,a,b);
            case 'GetEnumerator':
                if(type===list)return S.collections.call('System.Collections.Generic.List`1','GetEnumerator',x.source,[]);
                return {...x,$type:span+'+Enumerator',index:-1};
            case 'get_start':return x.offset;
            case 'get_end':return x.offset+x.size;
            case 'Reset':x.index=-1;return;
            case 'MoveNext':return +(++x.index<x.size);
            case 'get_Current':return at(x,x.index);
            case 'Dispose':return;
            case 'Equals':return +same(x,a);
            case 'op_Equality':return +same(a,b);
            case 'op_Inequality':return +!same(a,b);
            case 'GetHashCode':return S.boxes.hash(x.rangeSource||x.source)^(x.offset||0)^(x.size||0)^(x.index||0);
            case 'ToString':return '{\n'+items(x).map(v=>'  '+(v==null?'null':S.call('System.Object','ToString',v,[]))+',\n').join('')+'}';
        }
        throw Error(type+'.'+name);
    }
    return {readOnly,view,items,same,call};
}

// Optional AR Foundation layer. A native environment supplies world
// observations, while the same scene graph owns components and callbacks.
function polyARTracking(M,S){
    const values=polyARValues(M,S);
    const {ar,sub,id,format,value}=values;
    const {copy,inv,product}=M;
    const host=S.adapter.environment||{};
    const managers=new Set(),sessions=new Set(),parents=new Map(),objects=new Set();
    let serial=1,current=0,reason=1,stateListeners=null,sessionId=null,closed=false,paused=false;
    const subsystemKind=k=>k==='TrackedImage'?'ImageTracking':k;
    const descriptor=kind=>{
        const planes=!!host.planes&&host.planes.available!==false,anchors=!!host.anchors&&!!S.adapter.store;
        const d={$type:sub+'XR'+subsystemKind(kind)+'SubsystemDescriptor',id:'PolySpecs-'+kind};
        if(kind==='Camera')camera?.describe(d);
        if(kind==='TrackedImage')images?.describe(d);
        if(kind==='PointCloud')points?.describe(d);
        if(kind==='Session')Object.assign(d,{supportsInstall:false,supportsMatchFrameRate:false});
        if(kind==='Plane')Object.assign(d,{supportsHorizontalPlaneDetection:planes,supportsVerticalPlaneDetection:planes,
            supportsArbitraryPlaneDetection:false,supportsPlaneSubsumption:false,supportsBoundaryVertices:planes,
            supportsClassification:planes&&!!host.classification});
        if(kind==='Raycast'){
            const kinds=(planes?15:0)|(points?.available()?16:0);
            Object.assign(d,{supportsWorldBasedRaycast:!!kinds,supportsViewportBasedRaycast:!!kinds,
                supportedTrackableTypes:kinds,supportsTrackedRaycasts:planes});
        }
        if(kind==='Anchor')Object.assign(d,{supportsSynchronousAdd:false,supportsTrackableAttachments:false,
            supportsSaveAnchor:anchors,supportsLoadAnchor:anchors,supportsEraseAnchor:anchors,
            supportsGetSavedAnchorIds:anchors,supportsAsyncCancellation:false});
        return d;
    };
    const live=c=>!!c&&!c.$dead&&!c.$node.dead&&!!c.$enabled&&S.active(c.$node);
    const available=()=>!closed&&!paused&&(!sessions.size||[...sessions].some(c=>live(c)&&!c.subsystem.stopped));
    const enabled=c=>available()&&live(c)&&!c.subsystem?.stopped;
    function manager(kind){
        for(const c of managers)if(c.kind===kind&&enabled(c))return c;
        return null;
    }
    function parent(node){
        const tracked=S.locomotion?.trackables(node);
        if(tracked)return tracked;
        let n=parents.get(node);
        if(!n||n.dead){
            n=S.makeNode({name:'Trackables',parent:node.id,generated:true});
            parents.set(node,n);
        }
        return n;
    }
    const scenePose=n=>{const w=S.unityWorld(n);return {position:copy(w.p),rotation:copy(w.q)}};
    function relative(n,pose){
        // The managed struct and a byte-for-byte NativeArray copy of it
        // must agree on every float, even for centimetre input from Lens.
        if(!n)return {position:M.single(pose.position),rotation:M.single(pose.rotation)};
        const w=S.unityWorld(n),r=inv(w.q);
        return {position:M.single(S.unityProject(n,pose.position,true)),rotation:M.single(product(r,pose.rotation))};
    }
    function setPose(c,pose){
        S.unityMove(c.$node,pose.position);S.unityTurn(c.$node,pose.rotation);
    }
    function add(n,type,raw={}){
        if(n.components[type])return n.components[type];
        const c=S.attach(n,type),key=type.slice(ar.length);
        c.$enabled=raw.enabled!==false;
        if(key==='ARSession'){
            sessions.add(c);
            c.attemptUpdate=raw.attemptUpdate??true;
            c.requestedTrackingMode=raw.requestedTrackingMode??2;
            c.matchFrameRateRequested=raw.matchFrameRateRequested??true;
            c.kind='Session';
        }else if(key.endsWith('Manager')){
            c.kind=key.slice(2,-7);
            c.rows=new Map();c.revision=0;
            c.changed={signals:{Invoke:[]},key:'Invoke',$type:'Events.UnityEvent`1'};
            c.added=new Set();c.updated=new Set();c.removed=[];
            c.requestedDetectionMode=raw.requestedDetectionMode??-1;c.currentDetectionMode=0;
            c.prefab=null;
            managers.add(c);
        }else{
            c.kind=key.slice(2);
            c.destroyOnRemoval=raw.destroyOnRemoval??true;
            c.vertexChangedThreshold=raw.vertexChangedThreshold??.01;
            c.trackableId=id();c.parentId=id();c.trackingState=0;c.pending=false;c.manager=null;
            objects.add(c);
        }
        if(c.rows||c.kind==='Session'){
            c.descriptor=descriptor(c.kind);
            c.subsystem={$type:sub+'XR'+subsystemKind(c.kind)+'Subsystem',manager:c,subsystemDescriptor:c.descriptor};
        }
        if(c.kind==='Camera')camera?.initialize(c,raw);
        if(c.kind==='TrackedImage')images?.initialize(c,raw);
        (n.ar||(n.ar=[])).push(c);
        return c;
    }
    function attach(n,raw){
        for(const spec of raw.ar)add(n,spec.type,spec);
    }
    function hydrate(n,remap){
        for(const item of n.raw.ar||[]){
            const c=n.components[item.type];
            if(item.prefab)c.prefab=S.decode(item.prefab,remap);
            if(item.changed)c.changed=S.decode(item.changed,remap);
            if(item.library&&c.kind==='TrackedImage')images.bind(c,S.decode(item.library,remap));
        }
    }
    const newId=n=>id(serial++,n.id);
    function register(m,c,key){
        if(c.manager===m)return;
        c.manager=m;c.trackableId=key||newId(m.$node);
        m.rows.set(format(c.trackableId),c);m.added.add(c);m.revision++;
    }
    function spawn(m,pose,configure,key){
        const holder=parent(m.$node);
        const init=n=>{
            const c=add(n,ar+'AR'+m.kind);
            register(m,c,key);
            if(n.parent!==holder.id)S.detach(n,holder,false);
            if(pose)setPose(c,pose);
            configure?.(c);
            return c;
        };
        if(m.prefab?.$node&&!m.prefab.$node.dead){
            let result;
            S.duplicate(m.prefab.$node,[],n=>{result=init(n)});
            return result;
        }
        return init(S.makeNode({name:'AR'+m.kind,parent:holder.id,generated:true}));
    }
    function update(c){
        if(c.manager?.subsystem.reader)c.changeRevision=(c.changeRevision||0)+1;
        if(c.manager&&!c.manager.added.has(c))c.manager.updated.add(c);
    }
    function remove(c,destroy=true){
        const m=c.manager;
        if(!m)return;
        if(c.kind==='Anchor')anchors?.detach(c);
        else if(c.kind==='TrackedImage')images?.detach(c);
        else planes?.detach(c);
        m.rows.delete(format(c.trackableId));m.revision++;
        m.added.delete(c);m.updated.delete(c);
        m.removed.push({c,id:c.trackableId,destroy:destroy&&c.destroyOnRemoval});
        c.manager=null;c.pending=false;c.trackingState=0;c.removed=true;
    }
    function flush(m){
        if(!m.added.size&&!m.updated.size&&!m.removed.length)return;
        const added=Array.from(m.added),updated=Array.from(m.updated),removed=m.removed;
        m.added.clear();m.updated.clear();m.removed=[];
        const pairs=removed.map(r=>({$type:'System.Collections.Generic.KeyValuePair`2',Key:copy(r.id),Value:r.c.$dead?null:r.c}));
        try{
            if(m.legacy)S.broadcast(m.legacy,[value(ar+'AR'+m.kind+(m.kind==='PointCloud'?'':'s')+'ChangedEventArgs',
                {added,updated,removed:pairs.map(r=>r.Value)})]);
            S.signal(m,'changed',[value(ar+'ARTrackablesChangedEventArgs`1',{
                added:readOnly(added),updated:readOnly(updated),removed:readOnly(pairs)})]);
        }finally{
            for(const {c,destroy} of removed)if(destroy&&!c.$node.dead&&!c.manager)S.dispose(c.$node);
        }
    }
    const lists=polyXRLists(M,S),{readOnly}=lists;
    const collection=ar+'TrackableCollection`1';
    function rows(x){return x.owner?Array.from(x.owner.rows.values()):S.collections.items(x.dictionary).map(row=>row.Value)}
    function find(x,key){
        if(x.owner)return x.owner.rows.get(format(key))||null;
        return S.collections.items(x.dictionary).find(row=>values.equal(row.Key,key))?.Value??null;
    }
    function enumerator(x){
        return value(collection+'+Enumerator',{source:x,version:x.owner?.revision??x.dictionary?.$version??0,
            snapshot:rows(x),index:-1});
    }
    function items(type,name,target,args){
        const x=S.get(target),[a,b]=args;
        switch(name){
            case '.ctor':{
                if(!a)throw S.exception('Trackable dictionary is null','System.ArgumentNullException');
                const v=value(collection,{dictionary:a});
                const out=type===collection?v:enumerator(v);
                if(target?.$ref)S.write(target,out);
                return out;
            }
            case 'GetEnumerator':return enumerator(x);
            case 'get_count':return x.owner?x.owner.rows.size:x.dictionary?.map?.size||0;
            case 'get_Item':{
                const c=find(x,a);
                if(!c)throw S.exception('Unknown trackable','System.Collections.Generic.KeyNotFoundException');
                return c;
            }
            case 'TryGetTrackable':{const c=find(x,a);S.write(b,c);return +!!c}
            case 'MoveNext':
                if(x.version!==(x.source.owner?.revision??x.source.dictionary?.$version??0))
                    throw S.exception('Trackables changed during enumeration','System.InvalidOperationException');
                return +(++x.index<x.snapshot.length);
            case 'get_Current':return x.snapshot[x.index]??null;
            case 'Dispose':return;
            case 'Equals':case 'op_Equality':case 'op_Inequality':{
                const left=x||a,right=(x?a:b)?.$box?(x?a:b).value:x?a:b;
                return +((left.$type===right?.$type&&left.owner===right.owner&&left.dictionary===right.dictionary)===(name!=='op_Inequality'));
            }
            case 'GetHashCode':return S.boxes.hash(x.owner||x.dictionary);
        }
        throw Error(type+'.'+name);
    }
    function sessionChange(next,why=0){
        reason=why;
        if(current===next)return;
        current=next;
        S.broadcast(stateListeners,[value(ar+'ARSessionStateChangedEventArgs',{state:next})]);
    }
    function reset(){
        for(const m of managers)for(const c of [...m.rows.values()])remove(c);
        anchors?.reset();
        planes?.reset();images?.reset();meshes?.reset();points?.reset();camera?.reset();
        sessionId=null;
        if(current>5)sessionChange(6,1);
    }
    // On SPECS, AR is supplied by the OS. No download or separate runtime
    // installation is available. Concurrent callers share one availability
    // transition, even when nobody has enabled an ARSession component yet.
    function iterator(advance){
        let finished=false;
        return {$type:'System.Collections.IEnumerator',$enumerator:true,$next:0,
            $hostNext(){
                if(finished)return false;
                finished=true;
                const more=advance();
                finished=!more;
                return more;
            },
            '<>2__current':null};
    }
    function check(install){
        return iterator(()=>{
            if(current===2||current===4)return true;
            if(install){
                if(current===0||current===1)throw S.exception(current===0?
                    'Check availability before installing AR.':'AR tracking is unavailable.','System.InvalidOperationException');
                return false;
            }
            if(current!==0)return false;
            if(!host.tracking){sessionChange(1,6);return false}
            sessionChange(2);
            return true;
        });
    }
    function resolved(result){
        return Object.assign(iterator(()=>false),{$type:sub+'Promise`1',result});
    }
    // These providers represent managers that exist in this scene. A
    // stopped manager remains discoverable. Destroyed managers disappear.
    function create(d){
        for(const set of [sessions,managers])for(const c of set){
            if(c.descriptor!==d)continue;
            if(c.subsystem.destroyed)
                c.subsystem={$type:sub+'XR'+subsystemKind(c.kind)+'Subsystem',manager:c,subsystemDescriptor:d,stopped:true};
            return c.subsystem;
        }
        return null;
    }
    function modules(type,out,descriptors,append=false){
        if(!out)throw S.exception('A subsystem list is required','System.ArgumentNullException');
        const list='System.Collections.Generic.List`1';
        if(!append)S.collections.call(list,'Clear',out,[]);
        for(const set of [sessions,managers])for(const c of set){
            const item=descriptors?c.descriptor:c.subsystem;
            if(!item.destroyed&&(!type||item.$type===type))S.collections.addList(out,item);
        }
    }
    function usable(c){
        if(!live(c)||closed)return false;
        if(c.kind==='Session')return !!host.tracking&&current!==1;
        if(c.kind==='Camera')return !!camera?.available(c);
        if(c.kind==='PointCloud')return !!points?.available();
        if(c.kind==='Raycast'&&points?.available())return true;
        if(c.kind==='Anchor')return !!host.anchors;
        if(c.kind==='TrackedImage')return !!(images?.available()&&c.imageLibrary);
        return !!host.planes&&host.planes.available!==false;
    }
    function service(x,name,args=[]){
        const c=x.manager;
        if(c.kind==='Camera'){
            if(name==='Destroy'||name==='Stop')camera?.release(c);
            if(name==='GetPermissionState')return camera.call(x.$type,name,x,args);
        }
        if(name==='Destroy'){x.stopped=x.destroyed=true;if(c.kind==='TrackedImage')images?.release(c);return}
        if(c.kind==='TrackedImage'&&name==='Start'&&!c.imageLibrary)
            throw S.exception('Cannot start image tracking without an image library.','System.InvalidOperationException');
        if(x.destroyed||c.$dead){
            if(name==='get_running')return 0;
            if(name==='Stop')return;
            throw S.exception('The subsystem is no longer available.','System.InvalidOperationException');
        }
        switch(name){
            case 'get_running':return +(!x.stopped&&usable(c)&&available()&&current!==1);
            case 'GetPermissionState':return 0; // XRPermissionState.Unknown
            case 'TryStartAsync':{
                const task=S.awaits.make(true),token=args[0];
                if(token?.owner?.canceled){
                    const error=S.exception('The operation was canceled.','System.OperationCanceledException');
                    error.token=token;S.awaits.finish(task,null,error);
                }else{
                    const code=!live(c)?-3:!usable(c)?-6:0;
                    if(!code)x.stopped=false;
                    S.awaits.finish(task,values.status(code),null);
                }
                return task;
            }
            case 'Start':x.stopped=false;return;
            case 'Stop':x.stopped=true;return;
            case 'get_subsystemDescriptor':return x.subsystemDescriptor;
        }
        throw Error(x.$type+'.'+name);
    }
    function sessionService(name,x,args){
        const m=x.manager;
        switch(name){
            case 'get_notTrackingReason':return reason;
            case 'get_sessionId':return identifier();
            case 'get_nativePtr':return 0;
            case 'get_trackingState':return !service(x,'get_running')?0:current===7?2:current===6?1:0;
            case 'get_currentTrackingMode':return current===7?8:0;
            case 'get_requestedFeatures':case 'get_requestedTrackingMode':return [0,4,8][m.requestedTrackingMode]||0;
            case 'set_requestedTrackingMode':
                m.requestedTrackingMode=args[0]&8?2:args[0]&4?1:0;return;
            case 'get_matchFrameRateRequested':return 0;
            case 'set_matchFrameRateRequested':
                if(args[0])throw S.exception('Matching the AR frame rate is unavailable.','System.NotSupportedException');
                return;
            case 'get_matchFrameRateEnabled':
            case 'Reset':return session(name,m,args);
            case 'get_requiresCommandBuffer':return 0;
            case 'get_frameRate':throw S.exception('This provider cannot match the AR display frame rate.','System.NotSupportedException');
            case 'GetAvailabilityAsync':return resolved(host.tracking&&host.tracking().state!==1?6:0);
            case 'InstallAsync':return resolved(4);
            case 'OnApplicationPause':return pause(true);
            case 'OnApplicationResume':return pause(false);
        }
        throw Error(sub+'XRSessionSubsystem.'+name);
    }
    function session(name,c,args){
        const [a]=args;
        switch(name){
            case 'Reset':return reset();
            case 'CheckAvailability':return check(false);
            case 'Install':return check(true);
            case 'get_state':return current;
            case 'get_notTrackingReason':return reason;
            case 'add_stateChanged':case 'remove_stateChanged':
                stateListeners=S.combine(stateListeners,a,name[0]==='r');return;
            case 'get_currentTrackingMode':return current===7?2:0;
            case 'get_matchFrameRateEnabled':return 0;
            case 'get_frameRate':return null;
            case 'get_attemptUpdate':case 'get_matchFrameRateRequested':case 'get_requestedTrackingMode':return c[name.slice(4)];
            case 'set_attemptUpdate':case 'set_matchFrameRateRequested':case 'set_requestedTrackingMode':c[name.slice(4)]=a;return;
        }
        throw Error(ar+'ARSession.'+name);
    }
    function tick(){
        if(closed)return;
        const on=available();
        if(current===2){
            if(!host.tracking||host.tracking().state===1)sessionChange(1,6);
            else sessionChange(5);
        }
        const state=on?host.tracking?.()||{state:1,reason:6}:current===1?{state:1,reason:6}:{state:5,reason:0};
        sessionChange(state.state,state.reason);
        if(on){
            for(const m of managers)if(m.kind!=='Camera'&&live(m))parent(m.$node);
        }
        if(meshes)meshes.tick(on);
        if(points)points.tick(on);
        if(planes)planes.tick(on);
        if(anchors)anchors.tick(on);
        if(images)images.tick(on);
        camera?.tick(on);
        for(const m of managers)if(m.kind!=='Camera'&&live(m))flush(m);
        planes?.events();points?.events();
    }
    function dispose(n,only=null){
        if(!only)parents.delete(n);
        for(const c of only?[only]:n.ar||[]){
            if(c.rows){
                for(const t of Array.from(c.rows.values()))remove(t);
                for(const row of c.removed)if(row.destroy&&!row.c.$node.dead)S.dispose(row.c.$node);
                if(c.kind==='TrackedImage')images?.release(c);
                if(c.kind==='Camera')camera?.release(c);
                managers.delete(c);
            }else if(c.kind==='Session')sessions.delete(c);
            else{
                if(c.manager)remove(c,false);
                else if(c.kind==='Anchor')anchors?.detach(c);
                if(c.kind==='PointCloud')points?.release(c);
                else if(c.kind!=='Anchor'&&c.kind!=='TrackedImage')planes?.destroy(c);
                objects.delete(c);
            }
            c.$dead=true;
            if(only){
                delete n.components[c.$type];
                n.ar=n.ar.filter(t=>t!==c);
            }
        }
    }
    function pause(on){paused=on;camera?.pause(on);if(on){sessionChange(5);images?.pause();meshes?.pause();points?.pause()}}
    function close(){
        if(closed)return;
        closed=true;
        planes?.close();anchors?.close();images?.close();meshes?.close();points?.close();camera?.close();
        managers.clear();objects.clear();sessions.clear();parents.clear();
    }
    function identifier(){
        if(!sessionId)sessionId=S.guids.call('NewGuid',null,[]);
        return copy(sessionId);
    }
    const context={host,values,lists,live,enabled,available,manager,managers,objects,parent,relative,scenePose,setPose,
        identifier,newId,register,spawn,update,remove,tracking:()=>current===7};
    const records=S.doc.ar.records?polyARRecords(M,S,context):null;
    context.records=records;
    const points=S.doc.ar.points?polyARPoints(M,S,context):null;
    context.points=points;
    const planes=S.doc.ar.planes?polyARPlanes(M,S,context):null;
    const anchors=S.doc.ar.anchors?polyARAnchors(M,S,context):null;
    const images=S.doc.ar.images?polyARImages(M,S,context):null;
    const meshes=S.doc.ar.meshes?polyARMeshes(M,S,context):null;
    const camera=S.doc.ar.camera?polyARCamera(M,S,context):null;
    function call(type,name,target,args,generic,param){
        const x=S.get(target),[a,b]=args;
        if(records){
            if(records.handles(type))return records.call(type,name,target,args,generic);
            if(type===sub+'ITrackable'&&records.owns(x?.$type))return records.call(x.$type,name,target,args,generic);
            if(x?.subsystemDescriptor&&x.manager?.subsystem===x){
                if(name==='GetChanges')return records.delta(x.manager,a);
                if(name==='GetBoundary')return records.boundary(x.manager,a,b,args[2]);
                if(type===sub+'XRRaycastSubsystem')return planes.provider(x.manager,name,args);
                if(type===sub+'XRAnchorSubsystem')return anchors.provider(x.manager,name,args);
            }
        }
        if(type===sub+'XREraseAnchorResult'){
            const row=value(type,{resultStatus:a?copy(a):values.status(-2),savedAnchorGuid:b?copy(b):values.guid()});
            if(target?.$ref)S.write(target,row);
            return row;
        }
        if(type===collection||type===collection+'+Enumerator')return items(type,name,target,args);
        if(type.startsWith('Unity.XR.CoreUtils.Collections.ReadOnlyList'))return lists.call(type,name,target,args);
        if(type==='Unity.XR.CoreUtils.XROrigin'&&name==='get_TrackablesParent')
            return S.component(parent(x.$node),'Transform');
        if(name==='get_subsystem')return x.subsystem?.destroyed?null:x.subsystem;
        if(name==='get_descriptor')return x.descriptor;
        if(name==='get_subsystemDescriptor')return x.subsystemDescriptor;
        if(type===ar+'ARSession')return session(name,x,args);
        if(type===sub+'XRSessionSubsystem')return sessionService(name,x,args);
        if(type===sub+'XRSubsystem`3')return service(x,name,args);
        if(type===sub+'Promise`1'){
            if(name==='CreateResolvedPromise')return resolved(copy(a));
            if(name==='get_result')return copy(x.result);
            if(name==='get_keepWaiting')return 0;
        }
        if(type===ar+'ARRaycastHit'||type===sub+'XRRaycastHit')return planes.call(type,name,target,args);
        if(type.endsWith('SubsystemDescriptor')&&name.startsWith('get_')){
            const key=name.slice(4);
            if(Object.prototype.hasOwnProperty.call(x,key))return x[key];
        }
        if(camera?.handles(type))return camera.call(type,name,target,args,generic,param);
        if(name==='get_trackables')return value(collection,{owner:x});
        if(name==='get_trackablesChanged')return x.changed;
        if(name==='SetTrackablesActive'){for(const c of x.rows.values())S.enable(c.$node,!!a);return}
        if(name==='get_nativePtr')return 0;
        if(name==='get_trackableId'||name==='get_parentId')return copy(x[name.slice(4)]);
        if(name==='get_trackingState'||name==='get_destroyOnRemoval'||name==='get_pending')return x[name.slice(4)];
        if(name==='set_destroyOnRemoval'){x.destroyOnRemoval=!!a;return}
        if(name==='get_pose'&&x.$node)return relative(x.manager?parent(x.manager.$node):null,scenePose(x.$node));
        if(name==='get_sessionId')return x.sessionId?copy(x.sessionId):identifier();
        if(name==='GetAnchor'||name==='GetPlane')return x.rows.get(format(a))||null;
        if(name.endsWith('Prefab')){
            if(name.startsWith('get_'))return x.prefab;
            x.prefab=a;return;
        }
        if(name==='add_pointCloudsChanged'||name==='remove_pointCloudsChanged'||
            name==='add_trackedImagesChanged'||name==='remove_trackedImagesChanged'||name==='add_planesChanged'||name==='remove_planesChanged'||name==='add_anchorsChanged'||name==='remove_anchorsChanged'){
            x.legacy=S.combine(x.legacy,a,name[0]==='r');return;
        }
        if(name==='get_added'||name==='get_updated'||name==='get_removed')return x[name.slice(4)];
        if(type===ar+'ARSessionStateChangedEventArgs'||type===ar+'ARTrackablesChangedEventArgs`1'||
            type===ar+'ARPointCloudChangedEventArgs'||type===ar+'ARTrackedImagesChangedEventArgs'||type===ar+'ARPlanesChangedEventArgs'||type===ar+'ARAnchorsChangedEventArgs'){
            const state=type===ar+'ARSessionStateChangedEventArgs',modern=type===ar+'ARTrackablesChangedEventArgs`1';
            function eq(l,r){
                if(r?.$box)r=r.value;
                if(l?.$type!==r?.$type)return false;
                if(state)return l.state===r.state;
                return ['added','updated','removed'].every(k=>l[k]===r[k]||modern&&lists.same(l[k],r[k]));
            }
            if(name==='Equals')return +eq(x,a);
            if(name==='op_Equality')return +eq(a,b);
            if(name==='op_Inequality')return +!eq(a,b);
            if(name==='GetHashCode'){
                if(state)return x.state;
                const hash=item=>S.boxes.hash(modern?item?.source:item);
                return (Math.imul(Math.imul(hash(x.added),486187739)+hash(x.updated),486187739)+hash(x.removed))|0;
            }
            if(name==='ToString'){
                if(state)return ['None','Unsupported','CheckingAvailability','NeedsInstall','Installing','Ready',
                    'SessionInitializing','SessionTracking'][x.state]??String(x.state);
                const count=y=>y?.source?.length??y?.length??0;
                return 'Added: '+count(x.added)+', Updated: '+count(x.updated)+', Removed: '+count(x.removed);
            }
            if(name==='get_state')return x.state;
            if(name==='.ctor'){
                const wrap=x=>modern?x??readOnly([]):x;
                const row=value(type,state?{state:a}:{added:wrap(a),updated:wrap(b),removed:wrap(args[2])});
                if(target?.$ref)S.write(target,row);
                return row;
            }
        }
        if(values.owns(type)||type===sub+'GuidUtil'||type===sub+'PlaneAlignmentExtensions')
            return values.call(type,name,target,args,generic,param);
        if(type===ar+'ARAnchor'||type===ar+'ARAnchorManager'||type===ar+'ARSaveOrLoadAnchorResult')
            return anchors.call(type,name,target,args,generic,param);
        if(type===ar+'ARPointCloud'||type===ar+'ARPointCloudManager'||type===sub+'XRPointCloudSubsystem')
            return points.call(type,name,x,args);
        if(images&&images.handles(type))return images.call(type,name,target,args,generic,param);
        if(planes)return planes.call(type,name,target,args,generic,param);
        throw Error(type+'.'+name);
    }
    function matches(x,type){
        if(meshes?.matches(x,type)||images?.matches(x,type))return true;
        if(type==='System.IDisposable'&&(x?.$type===sub+'XRCpuImage'||x?.$type===sub+'XRCpuImage+AsyncConversion'))return true;
        if(type===sub+'ITrackable'&&records?.owns(x?.$type))return true;
        if(type==='System.IDisposable'&&x?.$type===sub+'TrackableChanges`1')return true;
        if(x?.id&&x.$type?.startsWith(sub)&&x.$type.endsWith('SubsystemDescriptor'))
            return type==='ISubsystemDescriptor'||type==='SubsystemsImplementation.SubsystemDescriptorWithProvider'||
                type==='SubsystemsImplementation.SubsystemDescriptorWithProvider`2';
        if(x?.subsystemDescriptor&&x.manager)
            return type===sub+'TrackingSubsystem`4'&&x.manager.kind!=='Session'&&x.manager.kind!=='Camera'||type==='ISubsystem'||type==='SubsystemsImplementation.SubsystemWithProvider'||
                type==='SubsystemsImplementation.SubsystemWithProvider`3'||type===sub+'XRSubsystem`3';
        if(x?.$hostNext)return type==='System.Collections.IEnumerator'||type==='System.IDisposable'||
            type==='CustomYieldInstruction'&&x.$type===sub+'Promise`1';
        if(!x||!x.$node||!x.$node.ar?.includes(x))return false;
        if(x.kind==='Camera')return type===ar+'SubsystemLifecycleManager`3';
        if(x.rows)return type===ar+'ARTrackableManager`5'||type===ar+'SubsystemLifecycleManager`3';
        if(x.kind==='Session')return type===ar+'SubsystemLifecycleManager`3';
        return type===ar+'ARTrackable'||type===ar+'ARTrackable`2'||type===sub+'ITrackable';
    }
    return {values,lists,records,images,meshes,camera,located:anchors?.located,attach,hydrate,add,dispose,tick,call,pause,close,matches,modules,service,create};
}

// Convert Lens tracking information to ARSessionState and NotTrackingReason.
// Absence of a provider never supplies a fabricated pose.
function polyAREnvironment(M,ar,script,volume,child,log,image){
    const device=script.getSceneObject().getComponent('Component.DeviceTracking');
    function tracking(){
        if(device&&typeof device.getNativeARTrackingState==='function'&&typeof NativeARTrackingState!=='undefined'){
            const kinds=NativeARTrackingState;
            switch(device.getNativeARTrackingState()){
                case kinds.Normal:return {state:7,reason:0};
                case kinds.NotRunning:return {state:5,reason:0};
                case kinds.NotAvailable:return {state:6,reason:7};
                case kinds.Initializing:return {state:6,reason:1};
                case kinds.Limited:return {state:6,reason:0};
                case kinds.LimitedRelocalizing:return {state:6,reason:2};
                case kinds.LimitedInsufficientFeatures:return {state:6,reason:4};
                case kinds.LimitedExcessiveMotion:return {state:6,reason:5};
            }
        }
        return {state:1,reason:6};
    }
    const host={tracking};
    if(ar.camera==='local'&&typeof polyLensCamera==='function')host.camera=polyLensCamera(log);
    if(device&&(ar.planes||ar.anchors||ar.images||ar.meshes||ar.points)){
        const coords=polySpaceCoordinates(M,volume);
        if(ar.planes){
            host.planes=polyLensPlanes(M,coords,script,device,log);
            try{host.classification=device.worldOptions.enablePlaneClassification!==undefined}catch{}
        }
        if(ar.anchors)host.anchors=polyOpenLensAnchors(coords,child);
        if(ar.points)host.points=polyLensPoints(coords,script,device,log,
            ar.pointConfidence&&typeof polyPointConfidence==='function'?polyPointConfidence:null);
        if(ar.meshes)host.meshes=polyLensMeshes(M,coords,script,device,log);
        if(ar.images)host.images=polyLensImages(M,coords,script,child,image,log);
    }
    return host;
}
