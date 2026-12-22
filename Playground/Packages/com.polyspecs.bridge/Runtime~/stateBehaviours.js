// Controller templates are immutable. Ordinary state behaviours belong to
// the bound animator, including when an animated prefab is instantiated.
// Only explicitly shared behaviours use the ScriptableObject in the catalog.
function polyStateBehaviours(S,hash,high){
    const templates=S.doc.stateBehaviours;
    function release(c){
        const owner=c.listeners;
        if(!owner)return;
        c.listeners=null;
        for(const item of owner.owned)S.freeAsset(item);
        if(owner.playable)S.playables.unbindController(owner.playable);
    }
    function prepare(c,keep){
        if(keep&&c.listeners)return;
        release(c);
        if(!c.$node||c.$node.prefab)return;
        let owner=null;
        function collect(d){
            if(!d.handlers)return [];
            const items=[];
            for(const id of d.handlers){
                const source=templates[id];
                if(!owner)c.listeners=owner={all:[],owned:[],layers:[]};
                let item;
                if(source.shared)item=S.decode(source.shared);
                else {
                    item=Object.assign(Object.create(null),{$asset:true,$type:source.type,name:source.name,$clone:true});
                    owner.owned.push(item);
                    S.invoke(item,'$init');
                    S.assignFields(item,source.fields,c.remap);
                    S.afterFields(item);
                    S.invoke(item,'Awake');
                    if(!item.$dead)S.invoke(item,'OnEnable');
                }
                items.push(item);
                owner.all.push(item);
            }
            return items;
        }
        for(const l of c.layers){
            const layer=l.layer,branches=layer.branches||[];
            if(!branches.some(b=>b.handlers)&&!layer.states.some(s=>s.handlers))continue;
            // GetBehaviours<T> enumerates machines before states. State
            // lookup includes inherited listeners in outside-in order.
            const machines=branches.map(collect),inherited=[],byHash=Object.create(null);
            for(let i=0;i<branches.length;i++){
                const b=branches[i];
                byHash[hash(b.name)]=machines[i];
                inherited[i]=(inherited[b.parent]||[]).concat(machines[i]);
            }
            const states=layer.states.map(state=>{
                const chain=(inherited[state.branch]||[]).concat(collect(state));
                byHash[hash(state.full)]=chain;
                return chain;
            });
            if(owner)owner.layers[l.index]={byHash,machines,states};
        }
    }
    function lookup(c,name,args,generic){
        const owner=c.listeners;
        if(!generic)return (owner?.layers[args[1]]?.byHash[args[0]]||[]).slice();
        const matches=item=>!item.$dead&&(generic==='StateMachineBehaviour'||S.matches(item,generic));
        if(name==='GetBehaviour')return owner?.all.find(matches)||null;
        return owner?.all.filter(matches)||[];
    }
    function notify(c,items,name,info,index){
        const owner=c.listeners;
        const animator=c.$node?.animator;
        if(!owner||!animator||!items?.length)return;
        for(const item of items){
            if(owner!==c.listeners||animator.$dead)return;
            if(item.$dead)continue;
            const playable=S.doc.types[item.$type]?.$state?.[name];
            if(playable===undefined)continue;
            const args=index==null?[animator,info]:[animator,info,index];
            if(playable){
                if(!owner.playable)owner.playable=S.playables.bindController(c);
                args.push(owner.playable);
            }
            // '$' distinguishes these slots from user methods. They still
            // enter managed code at a Unity callback boundary.
            try{S.invoke(item,'$'+name,args)}
            catch(error){S.reportCallback(error,name)}
        }
    }
    function frame(c,l,source,target,route,dt,interrupted){
        const layer=c.listeners?.layers[l.index];
        if(!layer||(!l.evaluated&&!dt&&!target&&!source.requested))return;
        l.evaluated=true;
        const queue=l.messages=[];
        if(route)for(const [branch,enter] of route)
            queue.push({items:layer.machines[branch],name:enter?'OnStateMachineEnter':'OnStateMachineExit',
                info:hash(l.layer.branches[branch].name)});
        function visit(state,exit){
            const items=layer.states[state.id];
            if(items?.length)queue.push({items,index:l.index,info:high(c,state),
                name:exit?'OnStateExit':state.entered?'OnStateUpdate':'OnStateEnter'});
            state.entered=true;
        }
        visit(source,source!==l.current);
        if(interrupted&&interrupted!==source)visit(interrupted,true);
        if(target&&target!==source)visit(target,false);
    }
    function flush(c,phase,index){
        if(!c.listeners)return;
        const layers=c.layers;
        for(const l of layers){
            if(!l.messages||index!=null&&l.index!==index)continue;
            for(const msg of l.messages){
                if(layers!==c.layers)return;
                if(!phase||msg.index!=null)notify(c,msg.items,phase||msg.name,msg.info,msg.index);
            }
            if(phase==='OnStateIK')l.messages=null;
        }
    }
    return {prepare,release,lookup,frame,flush};
}
