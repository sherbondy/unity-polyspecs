// Local catalog entries are compiled to ordinary scene assets. Leases keep
// resolved assets shared while loaded. The underlying Lens bundle is immutable.
function polyAddressables(S){
    const basic='ResourceManagement.AsyncOperations.AsyncOperationHandle',typed=basic+'`1';
    const keys=new Map(),cache=new Map(),pending=new Set(),delayed=new Set();
    const tracked=new Map(),pins=new Map(),active=new Set(),resolved=new Map();
    // Several rows may share a label. The ordered entries are independent
    // of the order in which the script compiler discovered the keys.
    const place='ResourceManagement.ResourceLocations.IResourceLocation';
    const catalog='AddressableAssets.ResourceLocators.IResourceLocator';
    const listType='System.Collections.Generic.IList`1';
    const download='ResourceManagement.AsyncOperations.DownloadStatus';
    const locator={$type:catalog},locations=new Map(),identities=new Map();
    const list=items=>S.collections.create('List',items,true);
    const keysOf=keys=>typeof keys==='string'?[keys]:S.collections.items(keys);
    const catalogRows=S.doc.addresses.slice().sort((a,b)=>(a.order??0)-(b.order??0));
    for(const row of catalogRows){
        identities.set(row,identities.size);
        for(const key of row.keys){
            let rows=keys.get(key);
            if(!rows)keys.set(key,rows=[]);
            if(!rows.includes(row))rows.push(row);
        }
    }
    function location(row){
        if(!locations.has(row))locations.set(row,{$type:place,row});
        return locations.get(row);
    }
    const evaluator='AddressableAssets.IKeyEvaluator',baseRef='AddressableAssets.AssetReference';
    const typedRef=baseRef+'T`1',atlasType='U2D.SpriteAtlas';
    function runtimeKey(x){
        if(x.$address==null)x.$address='';
        return x.part?x.$address+'['+x.part+']':x.$address;
    }
    function validKey(x){
        const main=runtimeKey(x).split('[',1)[0];
        return +(S.guids?!!S.guids.parse(main):/^[0-9a-f]{32}$/i.test(main));
    }
    function evaluate(key,method='get_RuntimeKey'){
        const id=S.serviceMethod(evaluator,key,method);
        if(id!=null)return S.run(id,[key]);
        if(key&&typeof key==='object'&&'$address' in key)
            return method==='get_RuntimeKey'?runtimeKey(key):validKey(key);
        return method==='get_RuntimeKey'?key:0;
    }
    function reference(value){
        const kind=value.kind;
        let assetType=value.assetType;
        if(!assetType&&kind!==baseRef&&kind!==typedRef&&kind.startsWith(baseRef))
            assetType=kind===baseRef+'AtlasedSprite'?'Sprite':kind.slice(baseRef.length);
        return {$type:kind,$address:value.$address,part:value.part??null,assetType,operation:null};
    }
    function referenceMatches(x,type){
        return x?.$address!==undefined&&(type===evaluator||type===baseRef||type===typedRef&&!!x.assetType);
    }
    function matches(row,type){
        return row&&(!type||type==='System.Object'||row.types.includes(type));
    }
    // Intern only the authored representations. An unbounded stream of
    // invalid user keys cannot grow the catalog or the handle cache.
    const families=new Map();
    function memberRows(root){
        let group=families.get(root);
        if(group)return group;
        const parts=[];
        function add(part){
            const child={...part,primary:root.primary+'['+part.name+']',dependencies:root.dependencies};
            identities.set(child,identities.size);
            parts.push(child);
        }
        if(root.asset?.$spriteAtlas!=null){
            const sheet=S.decode(root.asset);
            for(const id of sheet.ids)
                add({name:S.visual.sprites[id].name,types:['Sprite','Object'],atlas:root});
        }else for(const part of root.parts||[])add(part);
        group={parts,collections:new Map()};
        families.set(root,group);
        return group;
    }
    function element(type){
        if(type?.endsWith('[]'))return type.slice(0,-2);
        if(type?.startsWith(listType+'<')&&type.endsWith('>'))return type.slice(listType.length+1,-1);
    }
    function lookup(row,type,name){
        if(name==null&&matches(row,type))return row;
        if(row.scene!=null||row.collection||row.atlas)return null;
        const item=element(type);
        if(name==null&&row.types[0]===atlasType&&!item)return null;
        if(!row.parts&&row.asset?.$spriteAtlas==null&&!item)return null;
        const {parts,collections}=memberRows(row);
        if(name!=null)return parts.find(p=>p.name===name&&matches(p,type));
        if(!item)return parts.find(p=>matches(p,type));
        if(!collections.has(type)){
            const entries=[row,...parts].filter(r=>matches(r,item)&&!r.atlas);
            if(!entries.length)return null;
            const group={collection:entries,list:type.startsWith(listType),types:[type],primary:row.primary,dependencies:row.dependencies};
            identities.set(group,identities.size);
            collections.set(type,group);
        }
        return collections.get(type);
    }
    function select(key,type){
        if(key?.$type===place){
            if(locations.get(key.row)!==key)return [];
            const row=lookup(key.row,type,null);
            return row?[row]:[];
        }
        const value=evaluate(key);
        if(!type&&key?.part)type=key.assetType;
        let rows=keys.get(value),name=null;
        if(!rows&&typeof value==='string'){
            const start=value.indexOf('['),end=value.lastIndexOf(']');
            if(start>0&&end>start){
                rows=keys.get(value.slice(0,start));
                name=value.slice(start+1,end);
            }
        }
        const result=[];
        for(const entry of rows||[]){
            const row=lookup(entry,type,name);
            if(row)result.push(row);
        }
        return result;
    }
    function materialize(row){
        if(row.collection){
            const assets=row.collection.map(entry=>S.decode(entry.asset));
            return row.list?list(assets):assets;
        }
        if(row.atlas)return S.spriteAssets.atlasCall('GetSprite',S.decode(row.atlas.asset),[row.name]);
        return S.decode(row.asset);
    }
    // UseFirst selects the first key with matches. Intersection fails for
    // a missing key, while Union retains the keys which resolved.
    function merge(values,mode,type){
        const rows=new Set();
        let first=true;
        for(const key of values){
            const found=select(key,type);
            if(!mode&&found.length)return found;
            if(mode===2&&!first){
                const set=new Set(found);
                for(const row of rows)if(!set.has(row))rows.delete(row);
            }else for(const row of found)rows.add(row);
            if(mode===2&&!rows.size)return [];
            first=false;
        }
        return Array.from(rows);
    }
    function local(type,name,x,args){
        const [a,b,c]=args;
        if(type===download&&name==='get_Percent')return x.TotalBytes?x.DownloadedBytes/x.TotalBytes:+x.IsDone;
        if(type===catalog){
            if(name==='get_LocatorId')return 'PolySpecs.Local';
            if(name==='get_Keys')return list(Array.from(keys.keys()));
            if(name==='get_AllLocations')return list(catalogRows.map(location));
            if(name==='Locate'){
                const items=select(a,b);
                S.write(c,items.length?list(items.map(location)):null);
                return +!!items.length;
            }
        }
        if(type===place){
            const row=x?.row;
            if(!row||locations.get(row)!==x)throw S.exception('Invalid local resource location');
            // The archive stores a flat graph. Dependency pins on the lease
            // represent embedded assets, not independently downloadable bundles.
            switch(name){
                case 'get_PrimaryKey':return row.primary??row.keys[0];
                case 'get_InternalId':return 'polyspecs://local/'+identities.get(row);
                case 'get_ProviderId':return 'PolySpecs.Local';
                case 'get_ResourceType':return row.types[0];
                case 'get_Dependencies':return row.atlas?list([location(row.atlas)]):null;
                case 'get_DependencyHashCode':return row.atlas?identities.get(row.atlas)+1:0;
                case 'get_HasDependencies':return +!!row.atlas;
                case 'get_Data':return null;
                case 'Hash':{
                    let value=identities.get(row)+1;
                    for(let i=0;i<(a?.length||0);i++)value=(Math.imul(value,31)+a.charCodeAt(i))|0;
                    return value;
                }
            }
        }
        throw Error('Unknown Addressables catalog member '+type+'.'+name);
    }
    // The operation and the loaded scene have separate lifetimes. Unity
    // can expose a SceneInstance as soon as a held load reaches 90%, and
    // a Single transition can evict a scene without releasing its handle.
    const instanceType='ResourceManagement.ResourceProviders.SceneInstance';
    const openScenes=new Map();
    function sceneCall(name,value,arg){
        if(name==='get_Scene')return value?.scene??empty(instanceType).scene;
        if(name==='GetHashCode')return value?.scene?.handle||0;
        if(name==='Equals'){
            if(arg?.$box)arg=arg.value;
            return +(arg?.$type===instanceType&&(arg.scene?.handle||0)===(value?.scene?.handle||0));
        }
        if(name==='ActivateAsync'){
            if(!value?.job)throw S.exception('Uninitialized scene instance','System.NullReferenceException');
            value.job.allowSceneActivation=1;
            return value.job;
        }
        throw Error('Unknown scene instance member '+name);
    }
    function loadLevel(key,args,third){
        const row=select(key,instanceType)[0];
        const op=operation('level',instanceType,row);
        const explicit=third==='SceneReleaseMode';
        const [mode,activate=1,priority=100,releaseMode=0]=explicit?
            [args[0],args[2],args[3],args[1]]:args;
        op.manual=releaseMode===1;
        if(row?.scene!=null){
            try{
                op.job=S.scenes?.loadAddress(row.scene,mode,activate,priority);
                if(op.job){
                    op.instance={$struct:true,$type:instanceType,scene:op.job.scene,job:op.job};
                    openScenes.set(op.job.scene,op);
                }
            }catch(error){op.failed=error}
        }
        if(!op.job&&!op.failed)op.failed=S.exception('No local level for this Addressables key');
        return handle(op);
    }
    function unloadLevel(key,auto){
        const load=key?.$addressOp||openScenes.get(key?.scene);
        const op=operation('leave',instanceType,null);
        if(!load?.valid||load.kind!=='level'||load.closing)
            op.failed=S.exception('Expected a live scene load');
        else{
            op.owner=load;
            load.closing=true;
        }
        if(auto)releaseAfter(op);
        return handle(op);
    }
    function sceneUnloaded(scene){
        const op=openScenes.get(scene);
        if(!op)return;
        openScenes.delete(scene);
        if(!op.manual&&!op.closing)drop(op);
    }
    function detach(op){
        if(!op.job)return;
        const scene=op.job.scene;
        openScenes.delete(scene);
        if(!scene.loaded)S.scenes.abandon(op.job);
        else if(!op.closing)S.scenes.unloadAddress(scene);
    }
    function ready(op){
        if(op.failed)return true;
        if(op.kind==='level'){
            const job=op.job;
            return job.isDone||!job.allowSceneActivation&&job.progress===.9;
        }
        if(op.kind!=='leave')return true;
        const load=op.owner;
        if(!load.done)return false;
        if(!load.valid||load.failed){
            op.failed=load.failed||S.exception('Scene handle was already released');
            return true;
        }
        if(!op.job){
            const scene=load.instance.scene;
            if(!scene.loaded){
                S.scenes.abandon(load.job);
                return true;
            }
            try{op.job=S.scenes.unloadAddress(scene)}
            catch(error){op.failed=error;return true}
        }
        return !op.job||op.job.isDone;
    }
    const handles=type=>type===typed||type===basic;
    const handle=(op,type=typed)=>({$struct:true,$type:type,$addressOp:op});
    // Result is default(T) before completion and on failure. A scene
    // result is a value type, so default still exposes an invalid Scene.
    const empty=type=>type===instanceType?{$struct:true,$type:type,job:null,
        scene:{$type:'SceneManagement.Scene',handle:0,name:'',path:'',buildIndex:-1,loaded:false}}:handle(null,type);
    const waiting=h=>!!h?.$addressOp?.valid&&!h.$addressOp.done;
    const invalid=()=>{throw S.exception('Attempting to use an invalid operation handle')};
    let initializing=true,generation=0;
    function operation(kind,type,row){
        const op={kind,type,row,serial:++generation,valid:true,refs:1,done:false,failed:null,result:null,child:null,
            handlers:[],destroyed:null};
        if(kind==='level'||kind==='leave')op.result=empty(instanceType);
        pending.add(op);active.add(op);
        return op;
    }
    function track(op){
        const found=tracked.get(op.result);
        if(found)found.add(op);
        else tracked.set(op.result,new Set([op]));
    }
    function forget(op){
        const found=tracked.get(op.result);
        if(found){
            found.delete(op);
            if(!found.size)tracked.delete(op.result);
        }
    }
    function retire(op){
        // UnloadSceneAsync owns the transition until it resolves. Dropping
        // the caller's handle earlier must not orphan the loaded scene.
        if(!op.valid||op.retiring||op.refs>0||op.closing||!op.done||op.busy||delayed.has(op))return;
        op.retiring=true;
        // A destroyed callback may acquire the same key again. That load
        // must create a new generation instead of returning the dying handle.
        active.delete(op);
        forget(op);
        if(op.kind==='load'&&cache.get(op.key)===op)cache.delete(op.key);
        try{
            if(op.destroyed)invoke(op.destroyed,handle(op,basic),'Destroyed');
        }finally{
            op.valid=false;
            if(op.registrations){
                for(const reg of op.registrations)S.scheduling.unreg(reg);
                op.registrations=null;
            }
            if(op.kind==='level')detach(op);
            op.job=op.instance=op.owner=null;
            if(op.kind==='instance'&&op.result&&!op.result.$node.dead)
                S.destroyObject(op.result,false);
            if(op.leased){
                for(const id of op.row.dependencies){
                    const n=pins.get(id)-1;
                    if(n)pins.set(id,n);else pins.delete(id);
                }
                const lease=resolved.get(op.row);
                if(!--lease.refs){
                    resolved.delete(op.row);
                    if(op.row.atlas)S.spriteAssets.dispose(lease.result);
                }
            }
            if(op.child)drop(op.child);
            if(op.children)for(const child of op.children)drop(child);
            op.child=op.result=op.args=op.handlers=op.destroyed=op.failed=null;
            op.children=op.rows=op.typedTask=op.basicTask=op.callback=null;
        }
    }
    function drop(op){
        if(!op?.valid||op.refs<=0)return false;
        op.refs--;
        retire(op);
        return true;
    }
    function release(value,instance){
        let op=value?.$addressOp||openScenes.get(value?.scene);
        if(!op){
            const list=tracked.get(value);
            if(list)for(const item of list)if(item.refs){op=item;break}
        }
        if(!op||instance&&op.kind!=='instance')return 0;
        return +drop(op);
    }
    function invoke(fn,value,phase){
        try{S.broadcast(fn,[value])}
        catch(error){S.reportCallback(error,'Addressables.'+phase)}
    }
    function notify(op){
        const handlers=op.handlers;
        if(!handlers.length&&!op.typedTask&&!op.basicTask){retire(op);return}
        op.handlers=[];
        op.busy=true;
        try{
            for(const {fn,type} of handlers)invoke(fn,handle(op,type),'Completed');
        }finally{
            op.typedTask?.resolve(op.result);
            op.basicTask?.resolve(op.result);
            op.busy=false;retire(op);
        }
    }
    function complete(op){
        if(!op?.valid||op.done||op.busy||!ready(op))return;
        op.busy=true;pending.delete(op);
        let fault;
        try{resolve(op)}
        catch(error){fault=op.failed=error}
        op.done=true;op.busy=false;
        if(op.result&&op.track)track(op);
        notify(op);
        if(fault)throw fault;
    }
    function resolve(op){
        if(op.kind==='level'){
            if(op.job?.failed)op.failed=op.job.failed;
            if(!op.failed)op.result=op.instance;
        }else if(op.kind==='leave'){
            const load=op.owner;
            op.owner=null;
            if(load){
                load.closing=false;
                if(!op.failed){
                    op.result=load.instance;
                    if(load.refs)drop(load);
                }
                retire(load);
            }
        }else if(op.kind==='locations')op.result=list(op.rows.map(location));
        else if(op.kind==='group')completeGroup(op);
        else if(op.kind==='init')op.result=locator;
        else if(op.kind==='size')op.result=0;
        else if(op.kind==='download')op.result=null;
        else if(!op.row)op.failed=S.exception('No local entry for this Addressables key and type');
        else if(op.kind==='load'){
            let lease=resolved.get(op.row);
            if(!lease){
                lease={result:materialize(op.row),refs:0};
                if(lease.result)resolved.set(op.row,lease);
            }
            if(!lease.result)op.failed=S.exception('Addressable asset is unavailable');
            else{
                op.leased=true;op.result=lease.result;lease.refs++;
                for(const id of op.row.dependencies)pins.set(id,(pins.get(id)||0)+1);
            }
        }else{
            complete(op.child);
            op.failed=op.child.failed;
            if(!op.failed){
                const template=op.child.result;
                op.result=op.kind==='instance'?S.duplicate(template.$node,op.args,null,template):template;
            }
        }
    }
    function tick(){
        if(!pending.size&&!delayed.size)return;
        initializing=false;
        const queued=Array.from(delayed),work=Array.from(pending);
        for(const op of queued){delayed.delete(op);notify(op)}
        // A completion callback can schedule more work, including another
        // callback on this handle. Process additions on the next frame.
        for(const op of work)complete(op);
    }
    function acquire(row,type){
        if(row?.scene!=null||!matches(row,type))return operation('load',type,null);
        const key=identities.get(row)+'\u0000'+type;
        let op=cache.get(key);
        if(op){op.refs++;return op}
        op=operation('load',type,row);
        op.key=key;cache.set(key,op);
        return op;
    }
    function load(key,type){
        const row=select(key,type)[0];
        let op=acquire(row,type);
        if(initializing&&op.row){
            const outer=operation('startup',type,row);
            outer.child=op;
            op=outer;
        }
        op.track=true;
        if(op.done&&op.result)track(op);
        return handle(op);
    }
    function spawn(key,args,trackHandle){
        const entry=select(key,'GameObject')[0];
        const row=entry?.types.includes('GameObject')?entry:null;
        const child=row&&acquire(row,'GameObject');
        const op=operation('instance','GameObject',row);
        op.args=args;op.track=!!trackHandle;
        op.child=child;
        // ResourceManager can execute an instance operation inline when
        // its prefab handle already completed. The child lease outlives the
        // caller. Handlers added to this finished handle still run later.
        if(child?.done&&!initializing)complete(op);
        return handle(op);
    }
    function start(kind,type,rows,auto=false){
        const op=operation(kind,type,null);
        op.rows=rows;
        op.track=kind==='group'||kind==='locations';
        if(auto)releaseAfter(op);
        return op;
    }
    function group(type,args,parameter,second){
        const [a,b,c,d]=args;
        const many=parameter==='System.Collections.IEnumerable';
        const byLocation=parameter===listType;
        const boolSecond=second==='System.Boolean';
        const rows=byLocation?keysOf(a).map(loc=>select(loc,type)[0]):
            many?merge(keysOf(a),c,type):select(a,type);
        const op=start('group',listType,rows);
        op.callback=boolSecond?c:b;
        op.releaseOnError=boolSecond?!!b:many?args.length<4||!!d:args.length<3||!!c;
        // Location lists preserve order and repeated entries, while key
        // unions return each resource once. Each acquired child owns a ref.
        op.children=rows.map(row=>acquire(row,type));
        op.explicit=byLocation;
        return handle(op);
    }
    function completeGroup(op){
        if(!op.children.length&&!op.explicit){
            op.failed=S.exception('No matching local entries for this Addressables request');
            return;
        }
        const values=[];
        for(const child of op.children){
            complete(child);
            if(child.failed)op.failed=op.failed||child.failed;
            else if(op.callback)invoke(op.callback,child.result,'LoadAssetsAsync');
            values.push(child.result);
        }
        if(!op.failed||!op.releaseOnError)op.result=list(values);
        else{
            for(const child of op.children)drop(child);
            op.children=null;
        }
        op.callback=null;
    }
    function catalogCall(name,args,generic,parameter,second){
        const [a,b,c]=args;
        const many=parameter==='System.Collections.IEnumerable',byLocation=parameter===listType;
        if(name==='get_ResourceLocators')return list([locator]);
        if(name==='InitializeAsync')return handle(start('init',catalog,[],!args.length||!!a));
        if(name==='LoadAssetsAsync')return group(generic,args,parameter,second);
        if(name==='LoadResourceLocationsAsync'){
            const rows=many?merge(keysOf(a),b,c):select(a,b);
            return handle(start('locations',listType,rows));
        }
        if(name==='DownloadDependenciesAsync'||name==='GetDownloadSizeAsync'){
            const size=name==='GetDownloadSizeAsync';
            const request=many||byLocation?keysOf(a):[a];
            const rows=many&&!size?merge(request,b):request.flatMap(k=>select(k));
            const op=start(size?'size':'download',size?'System.Int64':'System.Object',rows,
                !size&&!!(many?c:b));
            if(size?request.some(key=>!select(key).length):!byLocation&&!rows.length)
                op.failed=S.exception('No local entry for this Addressables key');
            return handle(op,size?typed:basic);
        }
        throw Error('Unknown Addressables request '+name);
    }
    // Completed callbacks run before Task continuations. A Task resolves
    // to the result (including a null on failure). The package's awaiter
    // has separate failure ownership and cancellation semantics.
    function taskFor(op,type){
        const key=type===typed?'typedTask':'basicTask';
        if(!op[key]){
            op[key]=S.tasks.completion(true);
            if(op.done&&!op.busy&&!op.handlers.length)op[key].resolve(op.result);
        }
        return op[key].task;
    }
    function schedule(op,fn){
        op.handlers.push({type:basic,fn:{$nativeDelegate:fn}});
        if(op.done)delayed.add(op);
    }
    function releaseAfter(op){
        op.auto=true;
        schedule(op,()=>drop(op));
    }
    const asyncFailure='ResourceManagement.Exceptions.AsyncOperationHandleException';
    function asAwaitable(op,type,a,param){
        const typedResult=type===typed,source=S.awaits.make(typedResult);
        const token=param==='MonoBehaviour'?S.scheduling.call('MonoBehaviour','get_destroyCancellationToken',a,[]):a;
        let resolved=false,holding=false,released=false;
        const releaseCaller=()=>{
            if(released)return;
            released=true;
            if(op.valid&&!op.auto)drop(op);
        };
        const releaseWait=()=>{if(holding){holding=false;drop(op)}};
        function cancel(){
            if(!resolved){
                resolved=true;
                const error=S.exception('The operation was canceled','System.OperationCanceledException');
                error.token=token;
                try{S.awaits.finish(source,null,error,true)}
                finally{releaseWait();releaseCaller()}
            }else releaseCaller();
        }
        function finish(){
            if(resolved)return;
            resolved=true;
            try{
                if(op.failed){
                    const error=S.exception(op.failed.message,asyncFailure+(typedResult?'`1':''),op.failed);
                    op.refs++;
                    error.handle=handle(op,type);
                    try{S.awaits.finish(source,null,error,true)}finally{releaseCaller()}
                }else S.awaits.finish(source,typedResult?op.result:null,null,true);
            }finally{releaseWait()}
        }
        if(token?.owner?.canceled)cancel();
        else{
            if(op.done&&!op.handlers.length)finish();
            else{op.refs++;holding=true;schedule(op,finish)}
            if(token?.owner&&op.valid){
                if(!op.registrations)op.registrations=[];
                op.registrations.push(S.scheduling.register(token.owner,cancel));
            }
        }
        return source;
    }
    function handleCall(type,name,target,x,a,generic,param){
        const op=x?.$addressOp;
        if(name==='op_Implicit')return handle(a?.$addressOp,basic);
        if(name==='IsValid')return +!!op?.valid;
        if(name==='get_IsDone')return +(!op?.valid||op.done);
        if(name==='Equals')return +((op??null)===(a?.$addressOp??null));
        if(name==='GetHashCode')return op?.serial??0;
        if(name==='WaitForCompletion'){
            if(!op?.valid)return null;
            if(op.busy&&!op.done)throw S.exception('Reentrant asset load');
            initializing=false;complete(op);
            // Unity cannot finish scene activation on this stack.
            return op.valid?(!op.done&&op.kind==='level'&&op.instance?op.instance:op.result):null;
        }
        if(name==='get_ReferenceCount')return op?.valid?op.refs:0;
        if(name==='get_DebugName')return !op?.valid?'InvalidHandle':'Local '+op.kind+' ('+(op.row?.primary??op.row?.keys[0]??op.type)+')';
        if(!op?.valid)invalid();
        if(name==='GetDownloadStatus')return {$type:download,$struct:true,DownloadedBytes:0,TotalBytes:0,IsDone:+op.done};
        if(name==='GetDependencies'){
            if(op.child)S.collections.addList(a,handle(op.child,basic));
            if(op.children)for(const child of op.children)S.collections.addList(a,handle(child,basic));
            return;
        }
        if(name==='ReleaseHandleOnCompletion'){releaseAfter(op);return}
        if(name==='get_Task')return taskFor(op,type);
        if(name==='ToAwaitable'||name==='GetAwaiter'){
            const awaitable=asAwaitable(op,type,a,param);
            return name==='GetAwaiter'?S.awaits.call(awaitable.$type,'GetAwaiter',awaitable,[]):awaitable;
        }
        if(name==='Convert'){
            if(op.type!==generic)throw S.exception('Mismatched Addressables handle type');
            return handle(op);
        }
        if(name==='Release'){
            drop(op);
            if(target?.$ref)S.write(target,empty(type));
            else x.$addressOp=null;
            return;
        }
        if(name==='get_Status')return op.failed?2:op.done?1:0;
        if(name==='get_Result')return op.result;
        if(name==='get_PercentComplete')return op.done?1:op.kind==='level'&&op.job?
            .9+.1*op.job.progress:op.job?.progress||0;
        if(name==='get_OperationException')return op.failed;
        if(name.startsWith('add_')||name.startsWith('remove_')){
            const remove=name.startsWith('remove_');
            if(name.endsWith('_Destroyed')){
                op.destroyed=S.combine(op.destroyed,a,remove);
                return;
            }
            const kind=type===basic||name.endsWith('Typeless')?basic:typed;
            if(!remove)op.handlers.push({fn:a,type:kind});
            // In the 2.7.6 player the typeless event uses a distinct delegate
            // wrapper for each subscription. Only the typed removal matches it.
            else if(kind!==basic||S.doc.addressablesVersion!=='2.7.6'){
                for(let i=op.handlers.length-1;i>=0;i--){
                    const item=op.handlers[i];
                    if(item.type!==kind)continue;
                    const rest=S.combine(item.fn,a,true);
                    if(!rest){op.handlers.splice(i,1);break}
                    if(rest!==item.fn&&(!rest.chain||rest.chain.length<(item.fn.chain?.length||1))){
                        item.fn=rest;break;
                    }
                }
            }
            if(op.done&&op.handlers.length)delayed.add(op);
            return;
        }
        throw Error('Unknown Addressables handle call '+name);
    }
    function call(type,name,target,args,generic,param,second){
        const x=S.get(target),a=args[0];
        if(handles(type))return handleCall(type,name,target,x,a,generic,param);
        if(type===instanceType)return sceneCall(name,x,a);
        if(type===evaluator)return evaluate(x,name);
        if(type===place||type===catalog||type===download)return local(type,name,x,args);
        if(name==='get_Handle'&&type.startsWith(asyncFailure)){
            if(!x?.handle)throw S.exception('Missing operation exception');
            return handle(x.handle.$addressOp,type===asyncFailure?basic:typed);
        }
        if(type==='AddressableAssets.Addressables'){
            if(name==='LoadSceneAsync')return loadLevel(a,args.slice(1),second);
            if(name==='UnloadSceneAsync')return unloadLevel(a,args.length===1||!!args[args.length-1]);
            if(name==='LoadAssetAsync')return load(a,generic);
            if(name==='InstantiateAsync')return spawn(a,args.slice(1,-1),args[args.length-1]);
            if(name==='ReleaseInstance')return release(a,true);
            if(name==='Release')return release(a,false);
            return catalogCall(name,args,generic,param,second);
        }
        if(name==='.ctor'&&type.startsWith(baseRef))
            return reference({kind:type,$address:args.length?a:'',assetType:type===typedRef?generic:null});
        if(!x)throw S.exception('Missing Addressables reference');
        const op=x.operation;
        switch(name){
            case 'get_AssetGUID':return x.$address;
            case 'get_RuntimeKey':return runtimeKey(x);
            case 'get_SubObjectName':return x.part;
            case 'set_SubObjectName':x.part=a;return;
            case 'ToString':return '['+(x.$address??'')+']';
            case 'ValidateAsset':{
                const bound=x.assetType||(type===typedRef?generic:null);
                if(!bound)return 1;
                if(param==='System.String'||typeof a==='string')return 0;
                if(x.$type===baseRef+'AtlasedSprite')return +(a?.$type===atlasType);
                if(a==null)throw S.exception('Asset is null','System.NullReferenceException');
                return +(S.matches(a,bound)||bound==='Object'||
                    bound==='Texture'&&['Texture2D','Texture3D','Texture2DArray','RenderTexture','Cubemap'].includes(a.$type));
            }
            case 'get_OperationHandle':return handle(op,basic);
            // AssetReference.Asset is a UnityEngine.Object. Lists and
            // arrays are valid results only through the operation handle.
            case 'get_Asset':return op?.valid&&op.kind!=='level'&&!op.row?.collection?op.result:null;
            case 'get_IsDone':return +(!op?.valid||op.done);
            case 'IsValid':return +!!op?.valid;
            case 'RuntimeKeyIsValid':return validKey(x);
            case 'ReleaseAsset':drop(op);x.operation=null;return;
            case 'ReleaseInstance':release(a,true);return;
            case 'InstantiateAsync':return spawn(x,args,true);
            case 'UnLoadScene':return unloadLevel(handle(op),true);
            case 'LoadSceneAsync':{
                if(op?.valid)return empty(typed);
                const h=loadLevel(x,args);
                x.operation=h.$addressOp;
                return h;
            }
            case 'LoadAssetAsync':{
                if(op?.valid)return empty(typed);
                const h=load(x,generic||x.assetType);
                x.operation=h.$addressOp;
                return h;
            }
        }
        throw Error('Unknown Addressables call '+name);
    }
    return {tick,call,reference,referenceMatches,handles:type=>type===instanceType||handles(type),waiting,empty,sceneUnloaded,
        count:()=>active.size+resolved.size+tracked.size+pins.size+cache.size+pending.size+delayed.size+openScenes.size};
}
