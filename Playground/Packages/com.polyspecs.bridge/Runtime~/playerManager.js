// A scene-local manager owns the join action. The player services own
// control schemes, action copies, pairing and input user lifetimes.
function polyPlayerManager(S,h,makeEvent){
    const type='InputSystem.PlayerInputManager';
    let current=null;
    const blank=()=>({type:'property',reference:null,action:null});
    const players=()=>h.users.player(null,'get_all',[]);
    function attach(n,row={}){
        if(n.playerManager)throw S.exception('A PlayerInputManager already exists on this GameObject.');
        const m=n.playerManager=S.attach(n,type);
        m.$enabled=row.enabled!==false;
        m.playerPrefab=null;m.joinAction=blank();
        m.joinBehavior=row.behavior??0;m.notificationBehavior=row.mode??0;
        m.joiningEnabled=row.joining!==false;m.maxPlayerCount=row.limit??-1;
        m.splitScreen=!!row.split;m.maintainAspectRatioInSplitScreen=!!row.maintain;
        m.fixedNumberOfSplitScreens=row.screens??-1;
        const [x,y,width,height]=row.area||[0,0,1,1];
        m.splitScreenArea={x,y,width,height};
        return m;
    }
    function hydrate(n,remap){
        const m=n.playerManager,row=n.raw.playerManager||{};
        m.playerPrefab=row.prefab?S.decode(row.prefab,remap):null;
        if(row.action)m.joinAction=S.decode(row.action,remap)||blank();
        m.playerJoinedEvent=makeEvent(type+'+PlayerJoinedEvent',null,null,S.listeners(row.joined||[],remap));
        m.playerLeftEvent=makeEvent(type+'+PlayerLeftEvent',null,null,S.listeners(row.left||[],remap));
    }
    function layout(m,reset=false){
        if(!reset&&!m.splitScreen)return;
        const list=players();
        if(!list.length)return;
        const area=m.splitScreenArea;
        let count=m.fixedNumberOfSplitScreens;
        if(count<=0)count=1+Math.max(...list.map(p=>p.playerIndex));
        const columns=Math.ceil(Math.sqrt(count));
        const rows=m.maintainAspectRatioInSplitScreen?columns:Math.ceil(count/columns);
        const width=area.width/columns,height=area.height/rows;
        for(const p of list){
            if(!p.camera||p.camera.$node.dead)continue;
            if(p.splitScreenIndex>=columns*rows)p.splitScreenIndex=p.playerIndex;
            const x=area.x+width*(p.splitScreenIndex%columns);
            const y=area.y+area.height-height*(1+Math.floor(p.splitScreenIndex/columns));
            const rect=reset?{x:0,y:0,width:1,height:1}:{x,y,width,height};
            S.cameras.call('set_rect',p.camera.$node,[rect]);
        }
    }
    function notify(p,joined){
        const m=current;
        if(!m)return;
        layout(m);
        const event=joined?'PlayerJoined':'PlayerLeft';
        if(m.notificationBehavior===3){
            if(m[event])S.broadcast(m[event],[p]);
        }else if(m.notificationBehavior===2){
            S.listen(joined?m.playerJoinedEvent:m.playerLeftEvent,'Invoke',[p]);
        }else{
            S.send(m.$node,m.notificationBehavior?'BroadcastMessage':'SendMessage','On'+event,p,false,'$input');
        }
    }
    function join(m,index=-1,screen=-1,scheme=null,pairing=null){
        if(!m.playerPrefab?.$node||m.playerPrefab.$node.dead)return null;
        const list=players();
        if(m.maxPlayerCount>=0&&list.length>=m.maxPlayerCount||
            index!==-1&&list.some(p=>p.playerIndex===index))return null;
        return h.users.spawn([m.playerPrefab,index,scheme,screen,pairing],true);
    }
    function fromAction(m,ctx,unique){
        const control=ctx?.control;
        if(!control)return;
        const device=control.sourceDevice||h.call('InputSystem.InputControl','get_device',control,[]);
        if(!device||unique&&h.users.player(null,'FindFirstPairedToDevice',[device]))return;
        join(m,-1,-1,null,device);
    }
    function hook(m,enable){
        if(enable===!!m.subscription)return;
        if(!enable){
            const sub=m.subscription;
            m.subscription=null;
            if(sub.action){
                sub.action.performed=S.combine(sub.action.performed,sub.listener,true);
                h.enable(sub.action,false);
            }else h.users.watch(sub.listener,false);
            return;
        }
        if(m.joinBehavior===0){
            const listener={$managerButton:true,$nativeDelegate:(control,ptr,device,button)=>{
                if(!button||current!==m||!m.joiningEnabled)return;
                const root=m.playerPrefab?.$node;
                if(!root)return;
                const player=S.call('GameObject','GetComponentInChildren',m.playerPrefab,[],'InputSystem.PlayerInput');
                if(!player?.asset||h.users.usable(player.asset,device))join(m,-1,-1,null,device);
            }};
            m.subscription={listener};
            h.users.watch(listener,true);
        }else if(m.joinBehavior===1&&m.joinAction.action){
            const action=m.joinAction.action;
            const listener={$nativeDelegate:ctx=>fromAction(m,ctx,true)};
            m.subscription={action,listener};
            action.performed=S.combine(action.performed,listener);
            h.enable(action,true);
        }
    }
    function active(m,on){
        if(on===!!m.live)return;
        m.live=on;
        if(!on){
            if(current!==m)return;
            current=null;
            hook(m,false);m.joiningEnabled=false;
        }else if(!current){
            current=m;
            const prop=m.joinAction;
            if(prop.reference&&prop.action?.map?.asset){
                // A joined player can filter the source asset to one device.
                // Keep the manager's action independent of that device list.
                const asset=h.users.duplicate(prop.action.map.asset);
                const action=asset.maps.flatMap(map=>map.actions).find(a=>a.guid===prop.action.guid);
                const reference={$type:'InputSystem.InputActionReference',$asset:true,type:'reference',action};
                m.joinAction={type:'property',action,reference};
            }
            for(const p of players())if(current===m)notify(p,true);
            if(current===m&&m.joiningEnabled)hook(m,true);
        }
    }
    function call(m,name,args){
        const a=args[0];
        switch(name){
            case 'get_instance':return current;
            case 'get_playerCount':return players().length;
            case 'get_splitScreenArea':return {...m.splitScreenArea};
            case 'get_joinAction':return {...m.joinAction};
            case 'set_splitScreen':
                if(m.splitScreen===!!a)return;
                m.splitScreen=!!a;return layout(m,!a);
            case 'set_joinAction':case 'set_joinBehavior':{
                const key=name.slice(4);
                if(m[key]===a||key==='joinAction'&&m[key].reference===a?.reference&&m[key].action===a?.action)return;
                const reconnect=current===m&&m.joiningEnabled&&(key==='joinBehavior'||m.joinBehavior===1);
                if(reconnect)hook(m,false);
                m[key]=key==='joinAction'?a?{...a}:blank():a;
                if(reconnect)hook(m,true);
                return;
            }
            case 'EnableJoining':case 'DisableJoining':
                m.joiningEnabled=name==='EnableJoining';
                if(current===m)hook(m,m.joiningEnabled);
                return;
            case 'JoinPlayer':return join(m,...args);
            case 'JoinPlayerFromAction':case 'JoinPlayerFromActionIfNotAlreadyJoined':
                return fromAction(m,a,name!=='JoinPlayerFromAction');
            case 'add_onPlayerJoined':case 'remove_onPlayerJoined':
            case 'add_onPlayerLeft':case 'remove_onPlayerLeft':{
                if(!a)throw S.exception('Missing player listener','System.ArgumentNullException');
                const key=name.split('_on')[1];
                m[key]=S.combine(m[key],a,name.startsWith('remove_'));return;
            }
        }
        const key=name.slice(4);
        if(name.startsWith('set_')){m[key]=a;return}
        if(name.startsWith('get_'))return typeof m[key]==='boolean'?+m[key]:m[key];
        throw S.exception('Unsupported manager operation '+name);
    }
    return {attach,hydrate,active,notify,call,joining:()=>!!current?.joiningEnabled};
}
