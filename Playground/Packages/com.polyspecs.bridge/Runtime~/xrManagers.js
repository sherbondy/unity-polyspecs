// The C# manager owns registrations, collider lookup, parent relationships
// and waitlists. A cached membership set keeps the per-hit check constant
// time. Only XRI's own registration callbacks update this view.
function polyXRManagers(S,live,release){
    const flags=S.doc.xr?.registration||{},api=S.doc.types?.$xrRegistry;
    const managers=new Set(),members=new Set();
    let lifecycle=null;
    const kinds=['pointer','target','snapVolume','interactionGroup'];
    const valid=m=>m&&!m.$dead&&!m.$node.dead&&!m.$retiring&&!m.$node.retiring;
    const run=(name,...args)=>S.run(api[name],args);
    const priority=S.doc.types?.$xrPriority,graph=S.doc.types?.$xrGroup;
    const groups=new Set();
    function prepare(g){
        if(!graph||!g||groups.has(g))return;
        groups.add(g);
        S.run(graph.init,[g]);
        g.m_GroupName=g.config.groupName||'';
        g.m_StartingGroupMembers=g.items.slice();
        for(const member of g.items)if(member.group===g)member.group=null;
        if(g.overrides.length){
            const find=n=>g.items.find(c=>c.$node===n);
            for(const [a,b] of g.overrides){
                const from=find(a),to=find(b);
                if(from&&to)S.run(graph.AddStartingInteractionOverride,[g,from,to]);
            }
        }
    }
    function sync(g){
        S.run(graph.flush,[g.m_GroupMembers]);
        S.run(graph.GetGroupMembers,[g,g.items]);
        g.overrides.length=0;
        for(const {Key,Value} of g.m_InteractionOverridesMap.map.values())
            for(const {Key:other} of Value.map.values())
                g.overrides.push([Key.$node,other.$node]);
    }
    function awake(g){
        if(!graph||g.$groupStarted)return;
        g.$groupStarted=true;
        S.run(graph.Awake,[g]);
        sync(g);
    }
    function groupCall(g,name,args){
        return S.run(graph[name],[g,...args]);
    }
    function choose(p,items){
        if(!priority||!p.config.priority||!p.$registered)return false;
        if(items.length)S.run(priority.InteractorSelectValidTargets,[p.$registered,p,items]);
        return true;
    }
    let primary=null;
    function add(n,enabled){
        const m=n.manager=S.attach(n,'XR.Interaction.Toolkit.XRInteractionManager');
        m.$enabled=enabled;
        managers.add(m);
    }
    function init(m){
        if(!api||m.$registry)return;
        m.$registry=new Set();
        run('init',m);
    }
    function hydrate(n,remap){
        if(n.manager)init(n.manager);
        const node=id=>S.map[remap?.[id]||id];
        for(const k of kinds){
            const c=n[k];
            if(!c)continue;
            c.boundManager=node(c.config?.manager)?.manager||null;
            c.$role=k;
            if(k==='pointer')c.targetsForSelection=c.config.inputInteractor?[]:null;
            if(k==='target'&&api){
                c.m_Colliders=c.colliders;
                c.m_PreviousColliders=[];
                if(api.colliderEvent!=null)
                    c.m_CollidersChangedEventArgs=S.collections.pool('Pool.LinkedPool`1','.ctor',null,[
                        {$nativeDelegate:()=>S.make('XR.Interaction.Toolkit.CollidersChangedEventArgs',
                            api.colliderEvent,[],-1)},null,null,null,false
                    ]);
            }
            c.parentInteractable=node(c.config?.parent)?.target||null;
            c.autoFindParentInteractableInHierarchy=!!c.config?.autoParent;
            members.add(c);
        }
    }
    function current(){
        if(!live(primary))primary=Array.from(managers).find(live)||null;
        return primary;
    }
    function resolve(x,create=true){
        if(valid(x?.boundManager))return x.boundManager;
        if(!live(x)||flags.manual||api&&x.$participant)return null;
        let m=current();
        if(!m&&create&&flags.create!==false){
            const n=S.makeNode({name:'XRInteractionManager',manager:true});
            S.scenes?.keep(n);primary=m=n.manager;
            if(api)activate(n);
        }
        if(m)x.boundManager=m;
        return m;
    }
    function enrolled(c,m){
        return !!(c&&m&&(api?m.$registry?.has(c):members.has(c)&&resolve(c,false)===m));
    }
    function registered(c,m){
        return !!(live(c)&&live(m)&&enrolled(c,m)&&(!flags.single||m===current()));
    }
    function ready(c){return registered(c,resolve(c))}
    function paired(p,x){
        const m=resolve(p);
        return !!m&&registered(p,m)&&registered(x,m);
    }
    function register(c){
        if(!live(c)||c.$participant)return;
        // A group owner is required even if its children appear first in
        // hierarchy order. Hydration has already resolved the whole graph.
        if(c.group&&live(c.group))register(c.group);
        const m=resolve(c);
        c.$participant=true;
        const methods=api[c.$role];
        if(m){
            init(m);
            if(!m.$registry.has(c))S.run(methods.Register,[m,c]);
        }else S.run(methods.RegisterWait,[c]);
    }
    function unregister(c){
        c.$participant=false;
        const m=c.$registered;
        const methods=api[c.$role];
        if(m?.$registry?.has(c))S.run(methods.Unregister,[m,c]);
        else S.run(methods.UnregisterWait,[c]);
    }
    function activate(n){
        if(n.interactionGroup)awake(n.interactionGroup);
        const m=n.manager;
        if(m&&flags.single&&current()===m&&!n.parent)S.scenes?.keep(n);
        if(m&&api){
            init(m);
            if(!m.$listed){
                m.$listed=true;
                run('get_activeInteractionManagers').push(m);
                S.broadcast(lifecycle,[m,0]);
            }
            if(live(m)&&!m.$processing){
                m.$processing=true;
                if(current()===m&&!flags.manual)run('RegisterWaitlistItems',m);
                S.broadcast(lifecycle,[m,1]);
            }
        }
        for(const k of kinds)if(n[k]&&live(n[k])){
            if(api)register(n[k]);else resolve(n[k]);
        }
    }
    function pause(n,only){
        if(!api)return;
        for(const k of kinds){
            const c=n[k];
            if(c&&c.$participant&&(!only||c===only)&&!live(c))unregister(c);
        }
    }
    function reassign(c,m){
        if(c.boundManager===m)return;
        if(api){
            if(c.$participant||c.$registered)unregister(c);
            c.boundManager=m||null;
            if(live(c))register(c);
        }else{
            if(valid(c.boundManager)&&live(c))release(c.$node,c);
            c.boundManager=m||null;
        }
    }
    function disabled(m,dead=false){
        if(primary===m)primary=null;
        if(api){
            if(m.$processing){m.$processing=false;S.broadcast(lifecycle,[m,2])}
            if(!dead||!m.$registry||m.m_Destroyed)return;
            m.m_Destroyed=1;
            managers.delete(m);
            const list=run('get_activeInteractionManagers'),index=list.indexOf(m);
            if(index>=0)list.splice(index,1);
            S.broadcast(lifecycle,[m,3]);
            run('FlushRegistration',m);
            const previous=Array.from(m.$registry);
            for(const k of kinds)for(const x of previous)
                if(x.$role===k&&m.$registry.has(x))S.run(api[k].Unregister,[m,x]);
            const next=current();
            if(next&&!flags.manual){init(next);run('RegisterWaitlistItems',next)}
            return;
        }
        for(const x of Array.from(members))if(x.boundManager===m){
            release(x.$node,x);
            if(dead&&x.boundManager===m)x.boundManager=null;
        }
        if(dead)managers.delete(m);
    }
    function dispose(n){
        pause(n);
        if(n.manager)disabled(n.manager,true);
        if(n.interactionGroup)groups.delete(n.interactionGroup);
        for(const k of kinds)if(n[k])members.delete(n[k]);
    }
    function detach(x){
        if(x.$node.manager===x){
            disabled(x,true);
            x.$node.manager=null;
        }
        if(api&&x.$role&&(x.$participant||x.$registered))unregister(x);
        groups.delete(x);
        members.delete(x);
    }
    function group(g,enter){
        const m=g.$registered;
        if(!m)return;
        if(graph)sync(g);
        for(const c of g.items.slice()){
            if(!g.items.includes(c)||!c.$role||enter&&c.group||!enter&&c.group!==g)continue;
            c.group=enter?g:null;
            if(m.$registry.has(c)){
                S.run(api[c.$role].Unregister,[m,c]);
                if(!m.m_Destroyed&&live(c)&&!c.$registered)S.run(api[c.$role].Register,[m,c]);
            }
        }
    }
    function transition(c,enter,args){
        const m=run('manager',args);
        if(enter){
            m.$registry.add(c);
            c.boundManager=c.$registered=c.m_RegisteredInteractionManager=m;
            if(c.$role==='interactionGroup')group(c,true);
        }else{
            m.$registry.delete(c);
            c.$registered=c.m_RegisteredInteractionManager=null;
            if(m.m_Destroyed&&c.boundManager===m){
                c.boundManager=null;
                if(live(c))S.run(api[c.$role].RegisterWait,[c]);
            }
        }
        S.broadcast(enter?c.registered:c.unregistered,[args]);
    }
    // A changed snap collider is a new registration, even when both
    // colliders are attached to the same GameObject.
    function changeSnap(c,apply){
        const enabled=api&&c.$participant;
        if(enabled)unregister(c);
        apply();
        if(enabled&&live(c)&&!c.$participant)register(c);
    }
    function select(p,x,enter){
        if(!api||!p.$registered)return;
        run(enter?'RegisterInheritedParentRelationships':'UnregisterInheritedParentRelationships',p.$registered,p,x);
    }
    function flush(){
        if(!api)return;
        for(const g of groups)if(g.$registered&&live(g))sync(g);
        for(const m of managers)if(m.$processing&&live(m)){
            if(priority&&m.m_HighestPriorityTargetMap.map.size)S.run(priority.ClearPriorityForSelectionMap,[m]);
            run('FlushRegistration',m);
            run('SortInteractableProcessing',m);
            if(m.m_RecentlyUnregisteredInteractors.length||m.m_RecentlyUnregisteredInteractables.length)
                run('PruneRelationships',m);
        }
    }
    const lists={GetRegisteredInteractionGroups:'interactionGroup',GetRegisteredInteractors:'pointer',
        GetRegisteredInteractables:'target',GetRegisteredSnapVolumes:'snapVolume'};
    function supports(name){return name==='add_activeInteractionManagersChanged'||
        name==='remove_activeInteractionManagersChanged'||!!lists[name]||name==='IsRegistered'||name==='TryGetInteractableForCollider'}
    function call(name,m,args){
        if(name.endsWith('_activeInteractionManagersChanged')){
            lifecycle=S.combine(lifecycle,args[0],name.startsWith('remove_'));return;
        }
        const [a,b,c]=args;
        if(name==='IsRegistered')return +(api?enrolled(a,m):registered(a,m));
        if(name==='TryGetInteractableForCollider'){
            let volume=registered(a?.snapVolume,m)?a.snapVolume:null;
            let item=null;
            if(a)for(const t of members)if(t.colliders?.includes(a)&&registered(t,m)){item=t;break}
            if(volume&&item&&volume.interactable!==item)volume=null;
            if(c)S.write(c,volume);
            item=item||volume?.interactable||null;
            S.write(b,item);return +!!item;
        }
        if(!a)throw S.exception('Missing results list','System.ArgumentNullException');
        a.length=0;
        const kind=lists[name];
        for(const t of members)if(t.$node[kind]===t&&registered(t,m))a.push(t);
    }
    return {add,prepare,graph,groupCall,choose,activate,hydrate,resolve,registered,enrolled,ready,paired,reassign,disabled,dispose,detach,
        supports,call,transition,group,pause,select,flush,changeSnap};
}
