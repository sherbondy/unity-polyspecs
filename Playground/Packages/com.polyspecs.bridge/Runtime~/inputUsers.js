function polyControlLists(M,S){
    const type='InputSystem.InputControlList`1';
    const range=()=>{throw S.exception('Invalid control list range.','System.ArgumentOutOfRangeException')};
    const checkSize=n=>{if(n<0||n>1048576)range();return n};
    function create(items=[],capacity=items.length){
        return {$type:type,$struct:true,$controls:items.slice(),capacity:checkSize(capacity)};
    }
    const values=x=>Array.isArray(x)?x:x?.$controls||S.collections.items(x);
    function call(op,x,args){
        const [a,b,c,d]=args;
        if(op==='.ctor'){
            if(typeof a==='number')return create([],b||0);
            if(!a)throw S.exception('Provide input controls.','System.ArgumentNullException');
            return create(Array.from(values(a)));
        }
        const list=x.$controls||(x.$controls=[]);
        const valid=i=>{if(i<0||i>=list.length)range();return i};
        function grow(n){
            checkSize(n);
            if(n>(x.capacity||0))x.capacity=Math.max(n,10);
        }
        function dispose(){x.$controls=[];x.capacity=0}
        switch(op){
            case 'get_Count':return list.length;
            case 'get_IsReadOnly':return 0;
            case 'get_Capacity':return x.capacity||0;
            case 'set_Capacity':
                if(a<0)throw S.exception('Capacity cannot be negative.','System.ArgumentException');
                x.capacity=checkSize(a);if(a<list.length)list.length=a;return;
            case 'get_Item':return list[valid(a)];
            case 'set_Item':list[valid(a)]=b;return;
            case 'Add':grow(list.length+1);list.push(a);return;
            case 'AddSlice':case 'AddRange':{
                if(a==null)throw S.exception('Provide input controls.','System.ArgumentNullException');
                const src=Array.from(values(a)),start=d??0,count=b==null||b<0?src.length:b;
                const i=c==null||c<0?list.length:c;
                if(start<0||start+count>src.length||i>list.length)range();
                grow(list.length+count);
                for(let n=list.length-1;n>=i;n--)list[n+count]=list[n];
                for(let n=0;n<count;n++)list[i+n]=src[start+n];
                return;
            }
            case 'Resize':
                grow(a);if(list.length>a)list.length=a;
                while(list.length<a)list.push(null);
                return;
            case 'IndexOf':case 'Contains':{
                const start=b??0,count=c==null||c<0?Math.max(list.length-start,0):c;
                if(start<0||start+count>list.length&&count)range();
                let i=list.indexOf(a,start);if(i>=start+count)i=-1;
                return op==='IndexOf'?i:+(i!==-1);
            }
            case 'Remove':{
                const i=list.indexOf(a);
                if(i<0)return 0;
                list.splice(i,1);return 1;
            }
            case 'RemoveAt':list.splice(valid(a),1);return;
            case 'SwapElements':{
                const tmp=list[valid(a)];list[a]=list[valid(b)];list[b]=tmp;return;
            }
            case 'Clear':list.length=0;return;
            case 'Dispose':dispose();return;
            case 'ToArray':{const result=list.slice();if(a)dispose();return result}
            case 'GetEnumerator':return {$enumerator:true,values:list.slice(),index:-1,version:0};
            case 'Insert':case 'CopyTo':throw S.exception('InputControlList.'+op,'System.NotImplementedException');
        }
        throw S.exception('Unsupported control list operation '+op,'System.NotSupportedException');
    }
    return {create,call};
}
// Device requirements are matched against the same live control objects
// that actions read. One control can satisfy at most one requirement.
function polyControlSchemes(M,S,h,B){
    const name='InputSystem.InputControlScheme',reqType=name+'+DeviceRequirement',resultType=name+'+MatchResult';
    const lower=x=>String(x||'').toLowerCase();
    const fail=(msg,kind='System.ArgumentException')=>{throw S.exception(msg,kind)};
    const nil=msg=>fail(msg,'System.ArgumentNullException');
    const values=x=>Array.isArray(x)?x:x?.$controls||S.collections.items(x);
    const req=r=>({$type:reqType,$struct:true,isOptional:!!r?.isOptional,isOR:!!r?.isOR,controlPath:r?.controlPath??null});
    const identical=(a,b)=>a?.controlPath===b?.controlPath&&!!a?.isOptional===!!b?.isOptional&&!!a?.isOR===!!b?.isOR;
    function equal(a,b){
        if(!a||!b)return a===b;
        const ra=a.requirements||[],rb=b.requirements||[];
        return lower(a.name)===lower(b.name)&&lower(a.bindingGroup)===lower(b.bindingGroup)&&
            ra.length===rb.length&&ra.every(r=>rb.some(s=>identical(r,s)));
    }
    function match(scheme,devices,favor){
        const requirements=scheme?.requirements||[],available=Array.from(values(devices));
        if(favor&&available.includes(favor)){
            const i=available.indexOf(favor);
            available[i]=available[0];available[0]=favor;
        }
        let required=false,optional=false,score=requirements.length?0:(scheme?.name ? .5 : 0);
        const entries=[],selected=[],used=new Set();
        for(let i=0;i<requirements.length;){
            let hit=false,needed=false;
            do{
                const r=requirements[i],path=r.controlPath;
                if(!r.isOptional)needed=true;
                let found=null,owner=null;
                if(!hit&&path){
                    for(const d of available){
                        if(!B.supports(path,d))continue;
                        const slash=path.indexOf('/');
                        const c=slash<0?d:h.control(d.path+path.slice(slash));
                        if(!c||used.has(c))continue;
                        used.add(c);hit=true;found=c;owner=d;
                        if(!selected.includes(d))selected.push(d);
                        const kind=path.match(/^<([^>]+)>/)?.[1];
                        score+=!kind?1:lower(kind)===lower(d.layout)?2:1.5;
                        break;
                    }
                }else if(!path&&!hit){score++;hit=true}
                entries.push({$type:resultType+'+Match',$struct:true,control:found,device:owner,
                    requirementIndex:i,requirement:req(r),isOptional:+!!r.isOptional});
            }while(++i<requirements.length&&requirements[i].isOR);
            if(!hit){if(needed)required=true;else optional=true}
        }
        return {$type:resultType,$struct:true,score:Math.fround(score),isSuccessfulMatch:+!required,
            hasMissingRequiredDevices:+required,hasMissingOptionalDevices:+(!required&&optional),entries,devices:selected};
    }
    function best(devices,schemes,mustInclude,allowMissing){
        if(devices==null||schemes==null)nil('Devices and schemes are required.');
        let choice=null;
        for(const scheme of values(schemes)){
            const result=match(scheme,devices,mustInclude);
            if(!result.isSuccessfulMatch&&(!allowMissing||!result.score))continue;
            if(mustInclude&&!result.devices.includes(mustInclude))continue;
            if(!choice||result.score>choice.result.score)choice={scheme,result};
        }
        return choice;
    }
    function call(type,op,x,args){
        const [a,b,c,d,e,f]=args,k=op.slice(4);
        if(type===resultType){
            if(op==='Dispose'){x.devices=[];x.entries=[];return}
            if(op==='get_devices')return h.controlList(x.devices||[]);
            if(op==='get_Item')return M.copy(S.at(x.entries||[],a));
            if(op==='GetEnumerator')return {$enumerator:true,values:(x.entries||[]).slice(),index:-1,version:0};
            if(op==='get_isSuccessfulMatch')return x.isSuccessfulMatch??1;
            if(op.startsWith('get_'))return x[k]??0;
        }
        if(type===resultType+'+Match'&&op.startsWith('get_'))return M.copy(x[k]);
        if(type===reqType){
            if(op==='set_isAND'){x.isOR=!a;return}
            if(op.startsWith('set_')){x[k]=a;return}
            if(op==='Equals')return +identical(x,a);
            if(op==='op_Equality'||op==='op_Inequality')return +(identical(a,b)===(op==='op_Equality'));
            if(op==='ToString')return (x.controlPath||'')+(x.isOptional?' (Optional)':' (Required)');
            return B.scheme(op,x,args);
        }
        switch(op){
            case '.ctor':
                if(!a)nil('A scheme name is required.');
                return {$type:name,$struct:true,name:a,bindingGroup:c||a.replace(/;/g,''),requirements:b?Array.from(values(b),req):[]};
            case 'set_bindingGroup':x.bindingGroup=a;return;
            case 'Equals':return +equal(x,a);
            case 'op_Equality':case 'op_Inequality':return +(equal(a,b)===(op==='op_Equality'));
            case 'ToString':return !x.name?'UnityEngine.InputSystem.InputControlScheme':!x.requirements?.length?x.name:
                x.name+'('+x.requirements.map(r=>r.controlPath).join(',')+')';
            case 'PickDevicesFrom':return match(x,a,b);
            case 'FindControlSchemeForDevice':return M.copy(best([a],b,a,false)?.scheme||null);
            case 'FindControlSchemeForDevices':{
                const outs=args.length===6,choice=best(a,b,outs?e:c,outs?f:d);
                if(!outs)return M.copy(choice?.scheme||null);
                S.write(c,M.copy(choice?.scheme||{$type:name,$struct:true,requirements:[]}));
                S.write(d,choice?.result||match(null,[]));
                return +!!choice;
            }
        }
        return B.scheme(op,x,args);
    }
    return {match,best,equal,call};
}
// InputUser is a small value handle. Device lists, action state and change
// notifications live on the user record, shared by all surviving copies.
function polyInputUsers(M,S,h,B){
    const type='InputSystem.Users.InputUser';
    const lists=polyControlLists(M,S);
    const schemes=polyControlSchemes(M,S,{control:h.control,controlList:lists.create},B);
    let next=1,changed=null;
    const records=[],players=[];
    const handle=u=>({$type:type,$struct:true,id:u?.id||0});
    const fail=(message,kind='System.InvalidOperationException')=>{throw S.exception(message,kind)};
    const nil=label=>fail('Provide '+label+'.','System.ArgumentNullException');
    const find=x=>records.find(u=>u.id===x?.id);
    const of=x=>find(x)||fail('Invalid input user.');
    const all=()=>h.call('InputSystem.InputSystem','get_devices',null,[]);
    const unpaired=()=>all().filter(d=>!records.some(r=>r.devices.includes(d)));
    // Observe the decoded packet before InputState merges it. Stop at the
    // first callback that pairs this device. A single gamepad packet can
    // contain several simultaneous button presses.
    let listen=0,unpairedListeners=null,prefilters=null;
    const handlers=x=>x?x.chain||[x]:[];
    // PlayerInput subscribes to unpaired activity for a single player
    // with control schemes. Queued local events and native devices both
    // switch before the corresponding action update, without consuming it.
    const autoSwitch=()=>players.length===1&&!h.manager?.joining()&&!players[0].neverAuto&&!!players[0].asset?.schemes?.length;
    const waiting=()=>autoSwitch()?listen>=0:listen>0&&!!unpairedListeners;
    const canSwitch=device=>autoSwitch()&&!(S.actions?.onScreen?.busy()&&B.supports('<Pointer>',device))&&
        B.usable(players[0].asset,device);
    function watch(callback,enable){
        listen+=enable?1:-1;
        unpairedListeners=S.combine(unpairedListeners,callback,!enable);
    }
    function activity(device,ptr,controls){
        if(!waiting()||device.disabled||!unpaired().includes(device))return;
        const eligible=canSwitch(device);
        if(!eligible&&prefilters&&!handlers(prefilters).some(fn=>S.broadcast(fn,[device,ptr])))return;
        if(!eligible&&!unpairedListeners)return;
        let attempted=false;
        for(const control of controls()){
            if(eligible&&!attempted){
                attempted=true;
                used(device);
                if(!unpaired().includes(device))return;
            }
            for(const fn of handlers(unpairedListeners)){
                const args=fn.$managerButton?[control,ptr,device,h.paths.isButton(control)]:[control,ptr];
                S.broadcast(fn,args);
                if(!unpaired().includes(device))return;
            }
        }
    }
    function usable(asset,d){
        const options=B.schemes(asset);
        return options.length?!!schemes.best(unpaired(),options,d):B.usable(asset,d);
    }
    function signal(u,reason,device=null){
        if(!records.includes(u))return;
        if(changed)S.broadcast(changed,[handle(u),reason,device]);
        const p=u.player;
        if(!p)return;
        const event=reason===4?'deviceLost':reason===5?'deviceRegained':reason===12?'controlsChanged':null;
        if(!event||!p.connected)return;
        if(event==='controlsChanged'&&p.switching)p.dirty=true;
        else S.actions.players.changed(p,event);
    }
    function create(){
        const u={id:next++,devices:[],lost:[],actions:null,asset:null,scheme:null,result:schemes.match(null,[])};
        records.push(u);signal(u,0);
        return u;
    }
    function update(u){
        if(u.scheme)u.result=schemes.match(u.scheme,u.devices);
        if(u.asset)B.setDevices(u.asset,u.devices);
    }
    function add(u,d){
        if(!d)nil('an input device');
        if(u.devices.includes(d))return;
        u.devices.push(d);update(u);
        signal(u,2,d);
    }
    function unpair(u,d,defer=false){
        if(!d)nil('an input device');
        const i=u.devices.indexOf(d);
        if(i<0)return;
        u.devices.splice(i,1);
        if(!defer)update(u);
        signal(u,3,d);
    }
    function clear(u){
        u.lost.length=0;
        for(const d of u.devices.slice().reverse())unpair(u,d,true);
        update(u);
    }
    function remove(u){
        if(u.removing)return;
        u.removing=true;
        clear(u);
        if(u.scheme&&u.asset)B.mask(u.asset,null);
        signal(u,1);
        const at=records.indexOf(u);
        if(at>=0)records.splice(at,1);
    }
    function applyMask(u){
        if(!u.asset)return;
        const b=u.scheme?B.empty():null;
        if(b)b.groups=u.scheme.bindingGroup;
        B.mask(u.asset,b);
    }
    function associate(u,actions){
        if(u.actions===actions)return;
        if(u.asset){B.setDevices(u.asset,null);B.mask(u.asset,null)}
        u.actions=actions;
        // Generated action wrappers normally retain a single asset. Keep the
        // actual wrapper for InputUser.actions, including reference equality.
        const candidates=actions&&!actions.maps&&!actions.actions?
            Object.values(actions).filter(v=>v?.$type==='InputSystem.InputActionAsset'):[];
        u.asset=candidates.length===1?candidates[0]:actions;
        if(!u.asset)return;
        if(!u.asset.maps&&!u.asset.actions)
            fail('This input collection has no resolvable action map or asset.','System.NotSupportedException');
        update(u);
        if(u.scheme)applyMask(u);
    }
    function activate(u,arg){
        let scheme=arg;
        if(typeof arg==='string'&&arg){
            if(!u.asset)fail('Associate an action collection before selecting a scheme.');
            scheme=B.schemes(u.asset).find(s=>s.name.toLowerCase()===arg.toLowerCase());
            if(!scheme)fail('Unknown scheme '+arg,'System.ArgumentException');
        }
        if(!scheme?.name)scheme=null;
        if(!schemes.equal(u.scheme,scheme)){
            u.scheme=M.copy(scheme);
            u.result=schemes.match(scheme,u.devices);
            if(u.player)u.player.currentControlScheme=u.scheme?.name||null;
            applyMask(u);
            signal(u,11);
        }
        return {$type:type+'+ControlSchemeChangeSyntax',$struct:true,id:u.id};
    }
    function autoPair(u){
        if(!u.scheme)return;
        const result=schemes.match(u.scheme,u.devices.concat(unpaired()));
        if(result.isSuccessfulMatch)for(const d of result.devices)add(u,d);
        u.result=result;
    }
    function deviceName(d){return d.layout+':/'+d.name}
    function call(owner,name,x,args){
        const [a,b,c]=args;
        if(owner==='InputSystem.InputControlList`1')return lists.call(name,x,args);
        if(owner.startsWith('InputSystem.InputControlScheme'))return schemes.call(owner,name,x,args);
        switch(name){
            case 'get_all':return records.map(handle);
            case 'get_id':return x?.id||0;
            case 'get_valid':return +!!find(x);
            case 'Equals':return +(a!=null&&(x?.id||0)===(a?.id||0));
            case 'GetHashCode':return x?.id|0;
            case 'op_Equality':case 'op_Inequality':return +(((a?.id||0)===(b?.id||0))===(name==='op_Equality'));
            case 'ToString':{
                const u=find(x);
                return !u?'<Invalid> (id: '+(x?.id||0)+')':'User #'+records.indexOf(u)+' (id: '+u.id+', devices: '+
                    u.devices.map(deviceName).join(',')+', actions: '+(u.asset?u.asset.name+' (UnityEngine.'+u.asset.$type+')':'')+')';
            }
            case 'get_listenForUnpairedDeviceActivity':return Math.max(0,listen+(autoSwitch()?1:0));
            case 'set_listenForUnpairedDeviceActivity':
                if(a<0)fail('Negative listener count.','System.ArgumentOutOfRangeException');
                listen=a-(autoSwitch()?1:0);return;
            case 'add_onUnpairedDeviceUsed':case 'remove_onUnpairedDeviceUsed':
                if(!a)nil('an activity listener');
                unpairedListeners=S.combine(unpairedListeners,a,name.startsWith('remove_'));return;
            case 'add_onPrefilterUnpairedDeviceActivity':case 'remove_onPrefilterUnpairedDeviceActivity':
                if(!a)nil('a device prefilter');
                prefilters=S.combine(prefilters,a,name.startsWith('remove_'));return;
            case 'add_onChange':case 'remove_onChange':changed=S.combine(changed,a,name.startsWith('remove_'));return;
            case 'CreateUserWithoutPairedDevices':return handle(create());
            case 'PerformPairingWithDevice':{
                if(!a)nil('an input device');
                const u=b?.id?find(b):create();
                if(!u)fail('Invalid input user.','System.ArgumentException');
                if(c&8)clear(u);
                add(u,a);
                return handle(u);
            }
            case 'FindUserPairedToDevice':{
                if(!a)nil('an input device');
                const row=records.find(u=>u.devices.includes(a));
                return row?handle(row):null;
            }
            case 'GetUnpairedInputDevices':{
                const available=unpaired();
                if(!args.length)return lists.create(available);
                const list=S.get(a)||lists.create([]);
                lists.call('AddSlice',list,[available]);S.write(a,list);return available.length;
            }
        }
        const u=of(x);
        switch(name){
            case 'get_index':return records.indexOf(u);
            case 'get_pairedDevices':return u.devices.slice();
            case 'get_lostDevices':return u.lost.slice();
            case 'get_actions':return u.actions;
            case 'get_controlScheme':return M.copy(u.scheme);
            case 'get_controlSchemeMatch':return M.copy(u.result);
            case 'get_hasMissingRequiredDevices':return u.result.hasMissingRequiredDevices;
            case 'get_platformUserAccountName':case 'get_platformUserAccountId':case 'get_platformUserAccountHandle':return null;
            case 'AssociateActionsWithUser':return associate(u,a);
            case 'ActivateControlScheme':return activate(u,a);
            case 'AndPairRemainingDevices':autoPair(u);return x;
            case 'UnpairDevice':return unpair(u,a);
            case 'UnpairDevices':return clear(u);
            case 'UnpairDevicesAndRemoveUser':remove(u);x.id=0;return;
        }
        fail('Unsupported input user operation '+name,'System.NotSupportedException');
    }
    // The first player keeps the supplied action asset. Each additional
    // owner needs independent maps, delegates, overrides and active phases.
    function duplicate(src){
        const dst={$type:src.$type,$asset:true,type:'asset',name:src.name,schemes:src.schemes,maps:[]};
        for(const map of src.maps){
            const m={$type:map.$type,type:'map',name:map.name,guid:map.guid,order:map.order?.slice(),asset:dst,actions:[]};
            for(const a of map.actions){
                const fresh=h.create({name:a.name,type:'action',guid:a.guid,kind:a.kind,expected:a.expected,
                    wantsInitialStateCheck:a.wantsInitialStateCheck,priority:a.priority,processors:a.processors,interaction:a.interaction,
                    map:m,bindings:a.bindings},true);
                m.actions.push(fresh);
            }
            dst.maps.push(m);
        }
        return dst;
    }
    function configure(u,force,asset=u.asset){
        const p=u.player;
        const available=unpaired().concat(u.devices);
        const options=B.schemes(asset);
        if(!options.length){
            for(const d of available)if(B.usable(asset,d))add(u,d);
            return;
        }
        const wanted=p.defaultControlScheme&&options.find(s=>s.name.toLowerCase()===p.defaultControlScheme.toLowerCase());
        let best=wanted&&schemes.best(available,[wanted]);
        // Projected controls keep desktop-only games playable. Their
        // synthetic mouse and keyboard must not outscore an actual
        // device on startup just because that scheme names two devices.
        if(!best){
            const attached=available.filter(d=>d.$local||
                d.device==='gamepad'&&h.sources.hasGamepad()||
                d.device==='keyboard'&&h.sources.hasKeys()||
                d.device==='mouse'&&h.sources.hasMouse());
            if(attached.length)best=schemes.best(attached,options);
        }
        if(!best)best=schemes.best(available,options);
        if(!best&&!force)return;
        if(!best&&wanted){activate(u,wanted);return}
        if(!best)return;
        for(const d of best.result.devices)add(u,d);
        activate(u,best.scheme);
    }
    function initialize(p,config){
        const index=players[0]?.playerIndex;
        if(config?.index>=0)p.playerIndex=config.index;
        else if(index>0)p.playerIndex=index-1;
        else {
            p.playerIndex=0;
            for(const other of players)if(other.playerIndex===p.playerIndex)p.playerIndex++;
        }
        p.splitScreenIndex=config?.screen>=0?config.screen:p.playerIndex;
    }
    function ownAsset(p){
        if(p.asset&&players.some(v=>v!==p&&v.asset===p.asset)){
            const map=p.current?.name;
            p.asset=duplicate(p.asset);
            p.current=map?h.findMap(p.asset,map):null;
        }
    }
    function pair(p,config){
        if(!p.asset&&!config?.devices?.length){p.user=handle(null);p.currentControlScheme=null;return}
        const u=create();
        u.player=p;p.user=handle(u);
        p.currentControlScheme=null;
        associate(u,p.asset);
        const devices=config?.devices||[];
        if(config?.scheme||devices.length){
            for(const d of devices)add(u,d);
            if(!p.asset)return;
            const options=B.schemes(u.asset);
            const desired=config.scheme?options.find(s=>s.name.toLowerCase()===config.scheme.toLowerCase()):
                schemes.best(u.devices.concat(unpaired()),options,devices[0])?.scheme;
            if(desired){activate(u,desired);autoPair(u)}
        }else if(p.asset)configure(u,true);
    }
    function connect(p){
        if(players.includes(p))return;
        const config=p.join;p.join=null;
        initialize(p,config);
        ownAsset(p);
        pair(p,config);
        players.push(p);players.sort((a,b)=>a.playerIndex-b.playerIndex);
    }
    function disassociate(p){
        const u=find(p.user);
        if(u){u.player=null;associate(u,null);remove(u)}
        p.user=handle(null);p.currentControlScheme=null;
    }
    function disconnect(p){
        const i=players.indexOf(p);if(i>=0)players.splice(i,1);
        if(i>=0)h.manager?.notify(p,false);
        disassociate(p);
        p.playerIndex=-1;
    }
    function replace(p,asset){
        if(p.asset===asset)return;
        if(p.asset){
            h.enable(p.asset,false);
            p.asset.players?.delete(p);
        }
        p.asset=asset;p.current=null;
        if(!p.connected)return;
        ownAsset(p);
        S.actions.players.link(p);
        const user=find(p.user);
        if(user&&p.asset){
            // Keep the same InputUser while the asset changes. Resolve the
            // old collection on unpair, then detach its devices and mask.
            clear(user);
            configure(user,true,p.asset);
            associate(user,p.asset);
        }else{
            disassociate(p);
            pair(p);
        }
        if(p.asset){
            if(!p.asset.players)p.asset.players=new Set();
            p.asset.players.add(p);
            if(p.inputIsActive){
                if(p.defaultActionMap)p.current=h.findMap(p.asset,p.defaultActionMap);
                h.enable(p.current,true);
            }
        }
    }
    function spawn(args,requireDevices=false){
        const [prefab,index,scheme,screen,pairing]=args;
        if(!prefab?.$node)nil('player prefab');
        const devices=Array.isArray(pairing)?pairing:pairing?[pairing]:[];
        let created=null;
        // Configure the instance after field remapping but before activation.
        // A player prefab may be inactive or keep its input on a child.
        const root=S.duplicate(prefab.$node,[],(node,ids)=>{
            for(const key of Object.keys(ids)){
                const player=S.map[ids[key]]?.player;
                if(player&&!created)created=player;
            }
            if(created)created.join={index,scheme,screen,devices};
        });
        if(!created){S.dispose(root);return null}
        S.enable(root,true);
        if(requireDevices&&(!find(created.user)||player(created,'get_hasMissingRequiredDevices',[]))){
            S.dispose(root);
            return null;
        }
        return created;
    }
    function switchScheme(u,next,list){
        // InputUser publishes changes to its device set while PlayerInput
        // observes just one binding resolution at the end of a switch.
        const p=u.player;
        p.switching=true;p.dirty=false;
        try{
            for(const d of u.devices.slice())if(!list.includes(d))unpair(u,d);
            for(const d of list)add(u,d);
            activate(u,next);
        }finally{
            p.switching=false;
            if(p.dirty)S.actions.players.changed(p,'controlsChanged');
        }
        return 1;
    }
    function player(p,name,args,generic){
        const a=args[0];
        if(name==='get_all')return players.slice();
        if(name==='get_isSinglePlayer')return +(players.length<=1&&!h.manager?.joining());
        if(name==='Instantiate')return spawn(args);
        if(name==='GetPlayerByIndex')return players.find(v=>v.playerIndex===a)||null;
        if(name==='FindFirstPairedToDevice'){
            if(!a)nil('an input device');
            return players.find(v=>find(v.user)?.devices.includes(a))||null;
        }
        const u=find(p.user);
        switch(name){
            case 'get_playerIndex':return p.playerIndex??-1;
            case 'get_splitScreenIndex':return p.splitScreenIndex??-1;
            case 'set_actions':return replace(p,a);
            case 'GetDevice':return u?.devices.find(d=>S.matches(d,generic))||null;
            case 'get_user':return handle(u);
            case 'get_hasMissingRequiredDevices':return u?.result.hasMissingRequiredDevices||0;
            case 'get_devices':return u?.devices.slice()||[];
            case 'get_neverAutoSwitchControlSchemes':return +!!p.neverAuto;
            case 'set_neverAutoSwitchControlSchemes':p.neverAuto=!!a;return;
            case 'SwitchCurrentControlScheme':{
                if(!u)fail('PlayerInput must be enabled.');
                const named=args.length===2,list=named?args[1]:a;
                if(!list)nil('input devices');
                if(list.some(d=>d==null))nil('an input device');
                const options=B.schemes(u.asset);
                const next=named?options.find(s=>s.name.toLowerCase()===String(a).toLowerCase()):schemes.best(list,options)?.scheme;
                if(!next){
                    if(named)fail('Unknown control scheme.','System.ArgumentException');
                    return 0;
                }
                return switchScheme(u,next,list);
            }
            case 'add_onDeviceLost':case 'remove_onDeviceLost':
            case 'add_onDeviceRegained':case 'remove_onDeviceRegained':
            case 'add_onControlsChanged':case 'remove_onControlsChanged':{
                const id=name.split('_on')[1],prop=id.charAt(0).toLowerCase()+id.slice(1);
                p[prop]=S.combine(p[prop],a,name.startsWith('remove_'));return;
            }
        }
        fail('Unsupported PlayerInput operation '+name,'System.NotSupportedException');
    }
    function controlsChanged(asset){
        if(rebindingLost.has(asset))return;
        for(const u of records.slice())if(asset===u.asset)signal(u,12);
    }
    const rebindingLost=new Set();
    // InputUser listens to Added/Removed synchronously. Coalescing to
    // the final device list drops a loss followed by an immediate return.
    const connected=new Set();
    let previous=new Set();
    function connection(d,on){
        if(!on){
            connected.delete(d);
            for(const u of records.slice())if(u.devices.includes(d)){
                if(u.asset&&h.enabled(u.asset))signal(u,12);
                u.lost.push(d);
                signal(u,4,d);
                const owner=u.asset;
                rebindingLost.add(owner);
                try{unpair(u,d)}finally{rebindingLost.delete(owner)}
            }
            return;
        }
        if(connected.has(d))return;
        connected.add(d);
        for(const u of records.slice()){
            const i=u.lost.indexOf(d);
            if(i<0)continue;
            u.lost.splice(i,1);signal(u,5,d);
            if(records.includes(u))add(u,d);
        }
        // Only single-player PlayerInput without control schemes picks
        // up a new compatible device merely by connecting it. Joining
        // users need an unpaired device until their button or action.
        if(players.length===1&&!h.manager?.joining()){
            const u=find(players[0].user);
            if(u?.asset&&!u.asset.schemes?.length&&!u.devices.includes(d)&&B.usable(u.asset,d))add(u,d);
        }
    }
    function tick(){
        // Include implicit controls that don't pass through the event queue.
        const next=all();
        for(const d of connected)if(!next.includes(d))connection(d,false);
        for(const d of next)if(!connected.has(d))connection(d,true);
        if(autoSwitch()){
            const active=new Set();
            for(const input of h.sources.candidates()){
                if(input.value<.15)continue;
                active.add(input.path);
                if(previous.has(input.path))continue;
                const d=next.find(dev=>B.supports(input.path,dev));
                if(d)used(d);
            }
            if(S.input.down)used(h.device('Touchscreen'));
            previous=active;
        }
    }
    function used(device){
        if(!canSwitch(device))return;
        const u=find(players[0].user);
        if(!u||!u.asset?.schemes?.length||u.devices.includes(device))return;
        const choice=schemes.best(unpaired().concat(u.devices),B.schemes(u.asset),device);
        if(choice)player(u.player,'SwitchCurrentControlScheme',[choice.scheme.name,choice.result.devices]);
    }
    return {call,connect,disconnect,player,controlsChanged,connection,tick,used,watch,waiting,activity,usable,duplicate,spawn};
}
