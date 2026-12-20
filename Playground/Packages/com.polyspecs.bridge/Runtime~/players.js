// Per-player action dispatch. The compiler roots concrete listeners on
// the player and its broadcast subtree. The runtime never resolves C# by name.
function polyPlayers(M,S,h){
    function makeEvent(type,id=null,name=null,handlers=[]){
        return {$type:type,actionId:id,actionName:name,key:'Invoke',signals:{Invoke:handlers}};
    }
    const manager=S.doc.playerManager?polyPlayerManager(S,h,makeEvent):null;
    function setEvents(p,events){
        p.events=new Map();
        p.actionEvents=events.slice();
        for(const event of p.actionEvents){
            if(!event?.actionId)continue;
            if(!p.events.has(event.actionId))p.events.set(event.actionId,[]);
            p.events.get(event.actionId).push(event);
        }
    }
    function eventCall(type,name,x,args){
        const [a,b]=args;
        if(name==='get_actionId'||name==='get_actionName')return x[name.slice(4)];
        if(!args.length)return makeEvent(type);
        if(a==null)throw S.exception('Missing action','System.ArgumentNullException');
        if(a.$type==='System.Guid')return makeEvent(type,a.id,b??null);
        if(!a.map?.asset)throw S.exception('Action must belong to an asset','System.ArgumentException');
        return makeEvent(type,a.guid,a.map.name+'/'+a.name);
    }
    function hydrate(n,remap){
        const p=n.player;
        if(!p)return;
        const record=n.raw.player||{};
        p.camera=record.camera?S.decode(record.camera,remap):null;
        p.uiInputModule=record.uiInputModule?S.decode(record.uiInputModule,remap):null;
        p.notifications=record.notifications??0;
        if(!p.$enabled)p.current=null;
        p.messages=record.messages||null;
        for(const k of ['deviceLostEvent','deviceRegainedEvent','controlsChangedEvent']){
            const type='InputSystem.PlayerInput+'+k.charAt(0).toUpperCase()+k.slice(1);
            p[k]=makeEvent(type,null,null,S.listeners(record[k]||[],remap));
        }
        const rows=Array.isArray(record.events)?record.events:
            Object.entries(record.events||{}).map(([id,calls])=>({id,calls}));
        setEvents(p,rows.map(row=>makeEvent('InputSystem.PlayerInput+ActionEvent',row.id,row.name,
            S.listeners(row.calls,remap))));
    }
    function active(p,on){
        if(!!p.connected===on)return;
        if(!on){
            // Deactivation keeps the selected map. Disabling the component
            // unpairs devices and clears the selection after cancellation.
            h.enable(p.current,false);
            p.current=null;p.connected=p.inputIsActive=false;
            p.asset?.players?.delete(p);
            h.users?.disconnect(p);
            return;
        }
        h.users?.connect(p);
        // InputUser may have made a private copy for this player. Use the
        // copy's filtered controls and binding overrides for UI as well.
        link(p);
        if(p.asset){
            if(!p.asset.players)p.asset.players=new Set();
            p.asset.players.add(p);
        }
        p.inputIsActive=true;
        if(p.asset&&!p.current&&p.defaultActionMap)p.current=h.findMap(p.asset,p.defaultActionMap);
        h.enable(p.current,true);
        // Initial binding resolution is part of activation. Notify once after
        // the devices, current map and notification mode are all visible.
        p.connected=true;
        changed(p,'controlsChanged');
        if(p.connected)manager?.notify(p,true);
    }
    function changed(p,key){
        if(p.notifications===3){
            if(p[key])S.broadcast(p[key],[p]);
        }else if(p.notifications===2){
            const event=p[key+'Event'];
            if(event)S.listen(event,'Invoke',[p]);
        }else if(p.notifications===0||p.notifications===1){
            S.send(p.$node,p.notifications?'BroadcastMessage':'SendMessage',
                'On'+key.charAt(0).toUpperCase()+key.slice(1),p,false,'$input');
        }
    }
    function dispatch(a,context){
        const players=a.map?.asset?.players;
        if(!players?.size)return;
        for(const player of Array.from(players)){
            if(!player.connected||!player.inputIsActive||!S.active(player.$node))continue;
            if(player.notifications===3){
                if(player.triggered)S.broadcast(player.triggered,[context]);
            }else if(player.notifications===2){
                const events=player.events.get(a.guid);
                if(events)for(const event of events)S.listen(event,'Invoke',[context]);
            }else if(context.phase===3||context.phase===4&&a.kind===0){
                const name=player.messages?.[a.guid];
                if(!name)continue;
                const data={$type:'InputSystem.InputValue',context};
                try{
                    const route=player.notifications===1?'BroadcastMessage':'SendMessage';
                    S.send(player.$node,route,name,data,false,'$input');
                }finally{data.context=null}
            }
        }
    }
    function link(p){
        if(p.uiInputModule&&p.asset)S.ui.navigation.modules.assign(p.uiInputModule,p.asset);
    }
    function change(p,next){
        const prior=p.current;
        p.current=null;
        h.enable(prior,false);
        p.current=next;
        if(p.connected&&p.inputIsActive)h.enable(next,true);
    }
    function call(p,name,args,generic){
        const a=args[0];
        switch(name){
            case 'get_actions':return p.asset;
            case 'get_deviceLostEvent':case 'get_deviceRegainedEvent':case 'get_controlsChangedEvent':
                return p[name.slice(4)];
            case 'get_actionEvents':return p.actionEvents.slice();
            case 'set_actionEvents':
                if(p.connected)p.current=null;
                return setEvents(p,Array.isArray(a)?a:S.collections.items(a));
            case 'get_currentActionMap':return p.current;
            case 'set_currentActionMap':change(p,a);return;
            case 'get_defaultActionMap':return p.defaultActionMap;
            case 'set_defaultActionMap':p.defaultActionMap=a;return;
            case 'get_currentControlScheme':return p.currentControlScheme;
            case 'get_defaultControlScheme':return p.defaultControlScheme;
            case 'set_defaultControlScheme':p.defaultControlScheme=a;return;
            case 'get_inputIsActive':return +!!(p.connected&&p.inputIsActive);
            case 'get_notificationBehavior':return p.notifications;
            case 'set_notificationBehavior':
                if(a!==p.notifications){
                    if(p.connected)p.current=null;
                    p.notifications=a;
                }
                return;
            case 'get_uiInputModule':return p.uiInputModule||null;
            case 'set_uiInputModule':
                if(a===p.uiInputModule)return;
                if(p.uiInputModule&&p.uiInputModule.actionsAsset===p.asset)
                    S.ui.navigation.modules.assign(p.uiInputModule,null);
                p.uiInputModule=a;
                link(p);
                return;
            case 'get_camera':return p.camera||null;
            case 'set_camera':p.camera=a;return;
            case 'SwitchCurrentActionMap':change(p,h.findMap(p.asset,a,true));return;
            case 'add_onActionTriggered':case 'remove_onActionTriggered':
                p.triggered=S.combine(p.triggered,a,name[0]==='r');return;
            case 'ActivateInput':
                if(!p.connected)return;
                p.inputIsActive=true;
                if(p.asset&&!p.current&&p.defaultActionMap)p.current=h.findMap(p.asset,p.defaultActionMap);
                h.enable(p.current,true);return;
            case 'DeactivateInput':
                h.enable(p.current,false);p.inputIsActive=false;return;
            case 'get_devices':return p.connected?h.call('InputSystem.InputSystem','get_devices',null,[]):[];
            case 'GetDevice':return p.connected?h.call('InputSystem.InputSystem','GetDevice',null,[],generic):null;
        }
        throw S.exception('Unsupported PlayerInput operation '+name);
    }
    return {active,hydrate,dispatch,changed,eventCall,call,link,manager};
}
