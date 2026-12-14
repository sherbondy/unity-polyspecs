// Single-user PlayerInput dispatch. The compiler roots concrete listeners on
// the player and its broadcast subtree. The runtime never resolves C# by name.
function polyPlayers(M,S,h){
    function hydrate(n,remap){
        const p=n.player;
        if(!p)return;
        const record=n.raw.player;
        p.notifications=record.notifications??0;
        if(!p.$enabled)p.current=null;
        p.messages=record.messages||null;
        p.events=new Map();
        if(record.events)for(const [id,rows] of Object.entries(record.events))
            p.events.set(id,{chain:S.listeners(rows,remap)});
    }
    function active(p,on){
        if(!!p.connected===on)return;
        if(!on){
            // Deactivation keeps the selected map. Disabling the component
            // unpairs devices and clears the selection after cancellation.
            h.enable(p.current,false);
            p.current=null;p.connected=p.inputIsActive=false;
            p.asset.players?.delete(p);
            return;
        }
        p.connected=true;
        if(!p.asset.players)p.asset.players=new Set();
        p.asset.players.add(p);
        p.inputIsActive=true;
        if(!p.current&&p.defaultActionMap)p.current=h.findMap(p.asset,p.defaultActionMap);
        h.enable(p.current,true);
    }
    function dispatch(a,context){
        const players=a.map?.asset?.players;
        if(!players?.size)return;
        for(const player of Array.from(players)){
            if(!player.connected||!player.inputIsActive||!S.active(player.$node))continue;
            if(player.notifications===3){
                if(player.triggered)S.broadcast(player.triggered,[context]);
            }else if(player.notifications===2){
                const event=player.events.get(a.guid);
                if(event)S.broadcast(event,[context]);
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
            case 'get_currentActionMap':return p.current;
            case 'set_currentActionMap':change(p,a);return;
            case 'get_defaultActionMap':return p.defaultActionMap;
            case 'set_defaultActionMap':p.defaultActionMap=a;return;
            case 'get_currentControlScheme':return p.currentControlScheme;
            case 'get_defaultControlScheme':return p.defaultControlScheme;
            case 'set_defaultControlScheme':p.defaultControlScheme=a;return;
            case 'get_inputIsActive':return +!!(p.connected&&p.inputIsActive);
            case 'get_notificationBehavior':return p.notifications;
            case 'SwitchCurrentActionMap':change(p,h.findMap(p.asset,a,true));return;
            case 'add_onActionTriggered':case 'remove_onActionTriggered':
                p.triggered=S.combine(p.triggered,a,name[0]==='r');return;
            case 'ActivateInput':
                if(!p.connected)return;
                p.inputIsActive=true;
                if(!p.current&&p.defaultActionMap)p.current=h.findMap(p.asset,p.defaultActionMap);
                h.enable(p.current,true);return;
            case 'DeactivateInput':
                h.enable(p.current,false);p.inputIsActive=false;return;
            case 'get_devices':return p.connected?h.call('InputSystem.InputSystem','get_devices',null,[]):[];
            case 'GetDevice':return p.connected?h.call('InputSystem.InputSystem','GetDevice',null,[],generic):null;
        }
        throw S.exception('Unsupported PlayerInput operation '+name);
    }
    return {active,hydrate,dispatch,call};
}
