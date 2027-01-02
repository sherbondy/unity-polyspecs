// All scene records use one compiled method table and asset catalogue. Keep
// only loaded scene instances in the runtime so unloading releases renderers,
// callbacks and colliders while DontDestroyOnLoad roots retain object identity.
function polyScenes(M,S){
    const doc=S.doc,catalog=doc.scenes,loaded=[],queue=[],events=Object.create(null);
    const groups=new Map(catalog.map(entry=>[entry.index,[]]));
    const first=catalog[0],templates=[];
    // A local Addressable has no public build index. A held activation
    // exposes a valid Scene, but does not create objects or make it active.
    const build=catalog.filter(e=>!e.addressOnly),preparing=[];
    const visible=()=>preparing.length?loaded.concat(preparing):loaded;
    for(const raw of doc.nodes){
        if(raw.prefab)templates.push(raw);
        else groups.get(raw.scene??first.index).push(raw);
    }
    const sceneType='SceneManagement.Scene',idType='Unity.Loading.LoadableSceneId';
    // A loadable asset ID belongs to built content. An ordinary player
    // scene, a runtime scene and the persistent scene can all lack one.
    const sceneId=entry=>({$type:idType,$struct:true,key:entry&&!entry.runtime&&entry.loadableId||0});
    function idCall(name,x,a,b){
        const value=x||a,other=x?a:b,id=value?.key||0,t=other?.$box?other.value:other;
        switch(name){
            case 'get_IsValid':return +!!id;
            case 'ToString':return id||'00000000000000000000000000000000';
            case 'GetHashCode':return (id&&catalog.find(e=>e.loadableId===id)?.loadableHash)||0;
            case 'Equals':case 'op_Equality':case 'op_Inequality':
                return +((t?.$type===idType&&id===(t.key||0))===(name!=='op_Inequality'));
        }
        throw Error('Unsupported scene identifier operation '+name);
    }
    let handle=0,active=null,creating=null,entryOrder=0,replacing=false;
    const pendingRemoval=new Set();
    // Registration and activation are separate. A scene and its roots
    // are discoverable while Awake runs and during sceneUnloaded.
    const ready=scene=>!!scene?.loaded&&!scene.opening&&!scene.unloading;
    function enter(n){
        const previous=n.destination;
        if(n.entered&&previous?.rootRank)previous.rootRank.delete(n.id);
        n.entered=++entryOrder;
    }
    const invalid=()=>({$type:sceneType,handle:0,name:'',path:'',buildIndex:-1,loaded:false});
    const persistent={...invalid(),handle:-1,name:'DontDestroyOnLoad',loaded:true};
    function prepare(entry){
        return {$type:sceneType,name:entry.name,path:entry.path,buildIndex:entry.addressOnly?-1:entry.index,
            handle:++handle,loaded:false,entry,camera:entry.camera};
    }
    function unstash(scene){
        const index=preparing.indexOf(scene);
        if(index>=0)preparing.splice(index,1);
    }
    function make(entry,mode=0,scene=prepare(entry),shared=null){
        unstash(scene);
        scene.loaded=true;
        if(mode||shared)S.scenePhysics.open(scene,mode,shared);
        loaded.push(scene);
        S.lightmaps?.append(scene);
        S.lightProbes?.load(scene);
        return scene;
    }
    function arrange(scene,remap){
        const ids=scene.entry.rootOrder;
        if(ids?.length)scene.rootRank=new Map(ids.map((id,k)=>[remap?.[id]||id,k]));
    }
    active=make(first);
    active.opening=true;
    const initial=active;
    arrange(active);
    S.harmonics?.use(active);
    function resolve(target){
        if(target?.$type===idType)return target.key?catalog.find(e=>e.loadableId===target.key):null;
        if(typeof target==='number')return build.find(e=>e.index===target);
        if(target?.$type===sceneType)return target.entry;
        if(typeof target!=='string')return null;
        const path=target.toLowerCase();
        return path?build.find(e=>matches(e,path,false)):null;
    }
    // The build catalogue accepts either the whole asset path with the
    // extension, or a short name / Assets-relative path without it.
    // GetSceneByName also accepts Assets/ but never appends an extension.
    function matches(e,path,byName){
        if(e.name?.toLowerCase()===path)return true;
        const full=e.path?.toLowerCase();
        if(!full)return false;
        const stem=full.replace(/\.unity$/,'');
        if((byName?stem:full)===path)return true;
        return stem.startsWith('assets/')&&stem.slice(7)===path;
    }
    const exact=(entries,a)=>a&&typeof a==='string'?entries.find(s=>s.path?.toLowerCase()===a.toLowerCase()):null;
    function lookup(target){
        if(target?.$type===sceneType)return loaded.find(item=>item.handle===target.handle)||invalid();
        if(typeof target==='string'){
            const named=loaded.find(item=>item.name===target||item.path&&item.path===target);
            if(named)return named;
        }
        const entry=resolve(target);
        return loaded.find(scene=>scene.entry===entry)||invalid();
    }
    function create(name,options){
        if(!name||loaded.some(item=>item.name===name))throw S.exception('A runtime scene needs a unique nonempty name','System.ArgumentException');
        const scene=make({...active.entry,camera:active.camera,index:-1,name,path:'',runtime:true},options?.localPhysicsMode);
        // CreateScene registers an empty runtime scene immediately. Only
        // loading a scene asset invokes sceneLoaded. Active and unload
        // notifications are still delivered for a created scene.
        return scene;
    }
    function root(n){while(n?.parent)n=S.map[n.parent];return n}
    function of(n){const r=root(n);return !r||r.prefab||r.dead?invalid():r.destination||active}
    function keep(n){
        if(!n||n.parent||n.prefab||n.dead){
            S.adapter.log?.('DontDestroyOnLoad requires a live root GameObject');return;
        }
        assign(n,persistent);
    }
    function assign(n,scene){
        if(!n||n.dead||n.parent||n.prefab||!scene?.loaded)throw S.exception('MoveGameObjectToScene needs a root and a loaded destination');
        if(of(n)!==scene)enter(n);
        n.destination=scene;
    }
    function roots(scene){
        const objects=S.nodes.filter(n=>!n.dead&&!n.parent&&!n.prefab&&of(n)===scene&&!n.generated);
        // Scene.GetRootGameObjects uses the player's root transform table.
        // Camera and renderer order, child lists and script scheduling each
        // have independent rules. Do not reorder the node array here.
        const ranks=scene.rootRank;
        if(ranks||doc.mathVersion>=67)objects.sort((a,b)=>
            (ranks?.get(a.id)??Infinity)-(ranks?.get(b.id)??Infinity)||a.entered-b.entered);
        return objects;
    }
    function use(scene,announce=true){
        if(!scene||scene.unloading||pendingRemoval.has(scene)||!loaded.includes(scene))return 0;
        if(active===scene)return 1;
        const previous=active;active=scene;
        S.harmonics?.use(scene);
        for(const k of ['name','scale','offset','origin','rotation','followCamera','followViewer','camera','fov','aspect','ortho','display','screenDistance','screenWidth','screenPoke','transparentScreen','pointerOnly','dt'])
            doc[k]=k==='camera'?scene.camera:scene.entry[k];
        // fixedDeltaTime is player state. Keep explicit overrides across
        // scene transitions, including activation of runtime scenes.
        if(!S.time.fixedStepAssigned&&doc.dt>0)S.time.fixedDeltaTime=doc.dt;
        S.adapter.placement?.(doc);
        if(S.toolkit)for(const panel of S.toolkit.panels)panel.dirty=true;
        if(announce)S.broadcast(events.activeSceneChanged,[previous,scene]);
        return 1;
    }
    function unload(scene){
        if(!scene||!scene.loaded||scene===persistent)return;
        scene.unloading=true;
        for(const n of roots(scene))if(!n.dead&&of(n)===scene)S.dispose(n);
        S.lightmaps?.remove(scene);
        S.lightProbes?.unload(scene);
        S.scenePhysics?.release(scene);
        S.physics?.prune();
        try{
            S.broadcast(events.sceneUnloaded,[scene]);
        }finally{
            loaded.splice(loaded.indexOf(scene),1);
            scene.loaded=false;
            S.addresses?.sceneUnloaded(scene);
        }
    }
    function beginRemoval(scene){
        if(!ready(scene)||pendingRemoval.has(scene)||scene===persistent)return false;
        const next=loaded.find(item=>item!==scene&&ready(item)&&!pendingRemoval.has(item));
        if(!next)return false;
        // Switching away from a scene is observable before UnloadSceneAsync
        // returns. Do not let a reentrant listener schedule it twice.
        pendingRemoval.add(scene);
        try{
            if(scene===active)use(next);
            scene.unloading=true;
        }finally{pendingRemoval.delete(scene)}
        return true;
    }
    function request(target,mode,async,remove=false,entryByAddress=null){
        const destination=remove?lookup(target):null;
        const entry=remove?destination.entry:entryByAddress||resolve(target);
        if(!entry){
            const msg='Scene '+String(target)+' is not in this Lens. Include the destination in the standalone build.';
            S.adapter.log?.(msg);S.adapter.send?.('polyspecs.scene.missing',String(target));
            return null;
        }
        const additive=(mode?.loadSceneMode??mode)===1;
        if(queue.length>=64)throw Error('Too many pending scene operations');
        if(remove&&!beginRemoval(destination))return null;
        const op={$type:'AsyncOperation',progress:0,isDone:0,priority:0,allowSceneActivation:1,entry,additive,async,remove,destination,physics:mode?.localPhysicsMode||0};
        if(!remove){
            op.sharedWorld=S.scenePhysics?.capture(op.physics);
            op.scene=prepare(entry);
            preparing.push(op.scene);
        }
        queue.push(op);
        return op;
    }
    function loadAddress(index,mode,activate,priority){
        const entry=catalog.find(e=>e.index===index);
        if(!entry)return null;
        const op=request(null,mode,true,false,entry);
        op.address=true;
        op.priority=priority;
        op.allowSceneActivation=+activate;
        return op;
    }
    function abandon(op){
        // A held activation blocks later loads. Dropping its last owner
        // must unblock the queue without entering or unloading a level.
        const index=queue.indexOf(op);
        if(index<0||!op.scene)return false;
        queue.splice(index,1);
        S.scenePhysics?.drop(op.sharedWorld);op.sharedWorld=null;
        unstash(op.scene);
        op.isDone=1;op.progress=1;
        S.broadcast(op.completed,[op]);
        return true;
    }
    function tick(){
        const op=queue[0];if(!op)return;
        if(op.async&&!op.remove&&op.progress===0){op.progress=.9;return}
        if(!op.allowSceneActivation)return;
        queue.shift();
        const work=activate(op);
        if(S.adapter.sceneSliceMs>0&&!op.remove)return work;
        while(!work.next().done){}
    }
    function* activate(op){
        // A single replacement holds the loading flag through completion.
        // Additive and unload callbacks see only later queued requests.
        replacing=!op.remove&&!op.additive;
        try{yield* transition(op)}finally{replacing=false}
    }
    function* transition(op){
        if(op.remove){
            const scene=op.destination;
            if(scene.loaded&&loaded.length>1){
                if(scene===active)use(loaded.find(item=>item!==scene&&!item.unloading)||loaded.find(item=>item!==scene));
                unload(scene);
            }else scene.unloading=false;
        }else{
            const incoming=groups.get(op.entry.index);
            // A rejected request must leave the current scene, input and UI
            // intact. Include complete persistent hierarchies, not just roots.
            S.prune();
            const resident=op.additive?S.nodes.length:S.nodes.reduce((n,node)=>
                n+Number(node.prefab||root(node)?.destination===persistent),0);
            try{S.requireCapacity(incoming.length,resident)}
            catch(error){
                S.scenePhysics?.drop(op.sharedWorld);op.sharedWorld=null;
                unstash(op.scene);
                if(!op.address)throw error;
                op.failed=error;op.progress=op.isDone=1;
                S.broadcast(op.completed,[op]);
                return;
            }
            if(!op.additive){
                S.time.loadedAt=S.time.time;
                S.ui?.reset();
                S.input.held=S.input.down=S.input.up=false;S.input.target=0;
                if(S.spatial)for(const slot of S.spatial.slots)S.spatial.update({slot:slot.Source,cancel:true},true);
                for(const scene of loaded.slice())unload(scene);
                S.prune();
                S.physics.replaceScene();
            }
            const scene=make(op.entry,op.physics,op.scene,op.sharedWorld);
            op.sharedWorld=null;
            scene.opening=true;
            creating=scene;
            try{
                yield* S.loadNodes(incoming,remap=>{
                    if(remap)scene.camera=remap[scene.camera]||scene.camera;
                    arrange(scene,remap);
                    if(!op.additive)use(scene,false);
                });
            }finally{creating=null;scene.opening=false}
            if(!op.additive)S.broadcast(events.activeSceneChanged,[invalid(),scene]);
            S.broadcast(events.sceneLoaded,[scene,+op.additive]);
        }
        op.isDone=1;op.progress=1;
        S.broadcast(op.completed,[op]);
    }
    function call(type,name,target,args,identity){
        const x=S.get(target),[a,b]=args,key=name.slice(4);
        if(type===idType)return idCall(name,x,a,b);
        // ScriptableObject assets (including runtime settings) already live
        // independently of scene roots, until explicit unload or destruction.
        if(type==='Object'&&a?.$asset===true&&!a.$dead)return;
        if(type==='Object')return keep(a?.$node);
        if(type==='GameObject')return of(x.$node);
        if(type==='AsyncOperation'){
            if(name==='.ctor')return {$type:type,progress:0,isDone:0,priority:0,allowSceneActivation:1};
            if(name==='add_completed'){
                if(x.isDone)S.broadcast(a,[x]);else x.completed=S.combine(x.completed,a);
            }else if(name==='remove_completed')x.completed=S.combine(x.completed,a,true);
            else if(name.startsWith('set_'))x[key]=a;
            else return x[key];
            return;
        }
        if(type==='SceneManagement.LoadSceneParameters'||type==='SceneManagement.CreateSceneParameters'){
            if(name==='.ctor'){
                const load=type==='SceneManagement.LoadSceneParameters';
                const arg={$type:type,$struct:true,loadSceneMode:load?a:0,localPhysicsMode:(load?b:a)||0};
                if(target?.$ref)S.write(target,arg);
                return arg;
            }
            if(name.startsWith('set_'))x[key]=a;else return x[key]||0;
            return;
        }
        if(type===sceneType){
            const z=x||a;
            if(name==='op_Inequality'||name==='op_Equality'||name==='Equals'){
                const other=x?a:b,value=other?.$box?other.value:other;
                const same=value?.$type===sceneType&&(z?.handle||0)===(value.handle||0);
                return +(same===(name!=='op_Inequality'));
            }
            if(name==='IsValid')return +(!!z?.loaded||preparing.includes(z));
            if(name==='get_isLoaded')return +ready(z);
            if(name==='get_loadableSceneId')return sceneId(z?.entry);
            if(name==='get_isDirty')return 0;
            if(name==='get_isSubScene')return +!!z?.isSubScene;
            if(name==='set_isSubScene'){z.isSubScene=!!a;return}
            if(name==='GetHashCode')return z?.handle||0;
            if(name==='set_name'){z.name=a;return}
            if(name==='get_rootCount')return roots(z).length;
            if(name==='GetRootGameObjects'){
                const values=roots(z).map(n=>S.component(n,'GameObject'));
                if(a){a.length=0;for(const go of values)a.push(go);return}
                return values;
            }
            return z?.[key]??invalid()[key];
        }
        if(name.startsWith('add_')||name.startsWith('remove_')){
            const event=name.slice(name.indexOf('_')+1);
            events[event]=S.combine(events[event],a,name.startsWith('remove_'));return;
        }
        switch(name){
            case 'LoadScene':case 'LoadSceneInPlayMode':{
                const op=request(a,b,false);
                if(b?.$type==='SceneManagement.LoadSceneParameters'||name==='LoadSceneInPlayMode')return op?.scene||invalid();
                return;
            }
            case 'UnloadScene':{
                const scene=lookup(a);
                if(!beginRemoval(scene))return 0;
                unload(scene);return 1;
            }
            case 'LoadSceneAsync':return request(a,b,true);
            case 'UnloadSceneAsync':return request(a,b,true,true);
            case 'GetActiveScene':return active;
            case 'CreateScene':return create(a,b);
            case 'MoveGameObjectsToScene':{
                // Use the caller's order, including for roots from different
                // scenes. Looking up a handle never assigns IDs to strangers.
                const moving=[];
                for(const id of S.buffers.toArray(a)){
                    const game=S.resources.call('EntityIdToObject',id);
                    if(game?.$type==='GameObject'&&!game.$node.prefab)moving.push(game.$node);
                }
                if(moving.some(n=>n.parent)||!b?.loaded)throw S.exception('Move root GameObjects into a loaded scene','System.ArgumentException');
                for(const n of moving)assign(n,b);
                return;
            }
            case 'MergeScenes':
                if(!loaded.includes(a)||!loaded.includes(b)||a===b)throw S.exception('MergeScenes needs two distinct loaded scenes','System.ArgumentException');
                for(const n of roots(a))assign(n,b);
                if(a===active)use(b);
                unload(a);return;
            case 'GetSceneByName':return a&&visible().find(item=>matches(item,a.toLowerCase(),true))||invalid();
            case 'GetSceneByPath':return exact(visible(),a)||invalid();
            case 'GetSceneByLoadableSceneId':
                return a?.key&&loaded.find(s=>s.entry.loadableId===a.key&&!s.entry.runtime)||invalid();
            case 'GetSceneByBuildIndex':return lookup(a);
            case 'GetAllScenes':return visible().slice();
            case 'get_isLoadingLevel':return +(replacing||queue.length>0);
            case 'CanStreamedLevelBeLoaded':return +!!resolve(a);
            case 'GetSceneAt':return S.at(visible(),a);
            case 'SetActiveScene':return use(a);
            case 'MoveGameObjectToScene':return assign(a.$node,b);
            case 'get_sceneCount':return loaded.length+preparing.length;
            case 'get_loadedSceneCount':return loaded.reduce((n,s)=>n+ready(s),0);
            case 'get_sceneCountInBuildSettings':return build.length;
            case 'GetBuildIndexByScenePath':return resolve(a)?.index??-1;
            case 'GetScenePathByBuildIndex':return resolve(a)?.path??'';
        }
        throw Error('Unsupported scene operation '+name);
    }
    return {call,tick,of,invalid,enter,loaded,queue,keep,assign,loadAddress,abandon,unloadAddress:scene=>request(scene,0,true,true),initial:groups.get(first.index).concat(templates),
        start:()=>{
            initial.opening=false;
            S.broadcast(events.activeSceneChanged,[invalid(),initial]);
            S.broadcast(events.sceneLoaded,[initial,0]);
        },destination:()=>creating||active};
}
