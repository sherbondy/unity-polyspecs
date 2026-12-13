// Runtime subset of Unity's Input System. Control paths are data. Each action
// and reference resolves to a single object to share subscriptions and state.
function polyActions(M,S){
    const {v,v2,q,ar,sub,len,scale,copy,clamp}=M;
    const actions=[],devices=Object.create(null),controls=Object.create(null);
    const tracked=[false,false,false];
    const settings=Object.assign({$type:'InputSystem.InputSettings',flags:Object.create(null),
        defaultDeadzoneMin:.125,defaultDeadzoneMax:.925,defaultButtonPressPoint:.5,buttonReleaseThreshold:.75,
        defaultHoldTime:.4,defaultTapTime:.2,defaultSlowTapTime:.5,multiTapDelayTime:.75,tapRadius:5,shortcutKeysConsumeInput:false},S.doc.inputSettings);
    const sources=polyActionDevices(M,S,settings);
    let needsGestures=false,padPresent=false,padPaused=false,motorLow=0,motorHigh=0,renew=0;
    function motors(){
        if(!S.adapter.rumble)return;
        renew=clock()+.25;
        const active=!padPaused&&(motorLow||motorHigh);
        S.adapter.rumble(active?motorLow:0,active?motorHigh:0,active ? .35 : 0);
    }
    function contacts(){
        if(!S.contacts)S.contacts=polyTouches(M,S,settings,()=>device('Touchscreen'),control);
        return S.contacts;
    }
    if(S.doc.touches)contacts();
    const pipeline=polyActionPipeline(M,S,settings,control,read,magnitude,sources.available);
    let lastPoint=null,delta=v2(),handsAvailable=false,deviceChange=null;
    const width=1280;
    let height=width/(S.doc.aspect||1.5);
    const frame=()=>S.time.frameCount;
    const clock=()=>S.time.unscaledTime;
    const phases=polyActionPhases(M,S,settings,pipeline,frame,clock);
    const touchActions=polyTouchActions(M,S,pipeline,phases,control,read,magnitude);
    const lower=x=>String(x||'').toLowerCase();
    function control(path,action){
        // A map with genuine hand bindings must not also see the same pinch
        // as a physical controller trigger. Otherwise Select fires Activate
        // on the same frame in the unmodified XRI Starter Assets.
        const map=action?.map;
        let physical=false;
        if(map&&/^<XRController>/i.test(path)){
            if(!map.handChannels){
                map.handChannels=[false,false,false];
                for(const item of map.actions)for(const b of item.bindings){
                    if(!/^<(XRHandDevice|HandInteraction|MetaAimHand)>/i.test(b.path))continue;
                    const i=control(b.path).side;
                    map.handChannels[i]=true;
                }
            }
            const side=control(path).side;
            physical=map.handChannels[side]||map.handChannels[0];
        }
        const key=lower(path)+(physical?'#explicit':'');
        if(!controls[key]){
            const match=String(path).match(/^(?:<([^>]+)>|(\*))(?:\{([^}]+)\})?\/(.+)$/);
            const layout=match&&(match[1]||match[2]),device=lower(layout);
            const side=!match||!match[3]?0:lower(match[3])==='lefthand'?1:2;
            const name=match?lower(match[4]).replace(/[{}]/g,''):'';
            if(device==='touchscreengestureinputcontroller')needsGestures=true;
            if(device==='touchscreen'||device==='touchscreengestureinputcontroller')contacts();
            controls[key]={path,name,device,deviceLayout:device==='touchscreen'?'Touchscreen':layout,physical,side,pressed:false,down:-1,up:-1};
            if(device==='touchscreen'){
                if(/^(primarytouch|touch[0-9])$/.test(name))controls[key].$type='InputSystem.Controls.TouchControl';
                else if(/(^|\/)press$/.test(name))controls[key].$type='InputSystem.Controls.TouchPressControl';
            }
        }
        return controls[key];
    }
    function device(type,side=0){
        const key='<'+type+'>'+(side?(side===1?'{LeftHand}':'{RightHand}'):'');
        return devices[key]||(devices[key]={path:key,side,device:lower(type),layout:type,name:type+(side===1?'Left':side===2?'Right':'')});
    }
    function magnitude(value){
        return typeof value==='number'?Math.abs(value):!value?0:value.isTracked!==undefined?+!!value.isTracked:value.w!==undefined?+(!!(value.w||value.x||value.y||value.z)):len(value);
    }
    // Inspect enabled actions, including PlayerInput map switches. Exclude
    // navigation maps and pointer-backed actions from the auxiliary keys.
    let profileCache=null;
    function profile(){
        if(profileCache)return profileCache;
        let movement=false;
        const keys=new Set();
        for(const action of actions){
            if(!action.enabled||/^(ui|menu|navigation|system)$/i.test(action.map?.name||''))continue;
            const paths=action.bindings.filter(b=>b.path).map(b=>control(b.path));
            if(paths.some(c=>c.device==='gamepad'&&(c.name==='leftstick'||c.name==='dpad'||c.name.startsWith('leftstick/')))||
                paths.some(c=>c.device==='keyboard'&&S.panel.direction(c.name))&&
                (action.bindings.some(b=>/^2dvector|^1daxis/i.test(b.composite||''))||/move|walk|steer|locomot|horizontal|vertical/i.test(action.name)))
                movement=true;
            if(paths.some(c=>['press','primarytouch/press','space','enter','buttonsouth','leftbutton','righttrigger'].includes(c.name)))continue;
            const extra=paths.find(c=>c.device==='keyboard'&&/^[a-z0-9]$/.test(c.name)&&!S.panel.direction(c.name));
            if(extra)keys.add(extra.name);
        }
        return profileCache={movement,keys:Array.from(keys).sort().join('').slice(0,6)};
    }
    function read(c){
        const touch=c.device==='touchscreen';
        if(c.stamp!==frame()||touch&&c.revision!==S.contacts.revision){
            c.stamp=frame();
            if(touch)c.revision=S.contacts.revision;
            const value=touch?contacts().read(c.name):sources.raw(c,delta,magnitude);
            const on=magnitude(value)>=settings.defaultButtonPressPoint*(c.pressed?settings.buttonReleaseThreshold:1);
            if(on!==c.pressed){
                c.pressed=on;
                c[on?'down':'up']=frame();
            }
            if(touch)contacts().stamp(c);
            else if(!(c.device==='gamepad'&&sources.hasGamepad()||c.device==='keyboard'&&sources.hasKeys())&&
                ['press','leftbutton','primarytouch/press','space','enter','anykey','buttonsouth'].includes(c.name)){
                if(S.input.down)c.down=frame();
                if(S.input.up)c.up=frame();
            }
            c.value=value;
        }
        return copy(c.value);
    }
    function create(a){
        if(actions.length>=4096)throw Error('Too many Input Actions');
        Object.assign(a,{phase:0,value:0,enabled:false,pressed:false,activeControl:null});
        a.plan=null;actions.push(a);return a;
    }
    const library=S.doc.input.map(def=>Object.assign({},def));
    const at=i=>library[i]||null;
    for(const a of library){
        switch(a.type){
            case 'asset':a.maps=a.maps.map(at);break;
            case 'map':a.actions=a.actions.map(at);break;
            case 'action':a.map=at(a.map);create(a);break;
            case 'property':a.reference=at(a.reference);a.action=at(a.action);break;
            case 'reference':a.action=at(a.action);break;
        }
    }
    function findMap(asset,key,required=false){
        key=lower(key);
        const item=asset.maps.find(m=>lower(m.name)===key||m.guid===key);
        if(required&&!item)throw Error('Missing action map '+key);
        return item||null;
    }
    function find(x,key,required=false){
        const names=lower(key).split('/');
        const maps=x.maps||[x],name=names.pop();
        for(const m of maps){
            if(names.length&&lower(m.name)!==names[0])continue;
            const item=m.actions.find(a=>lower(a.name)===name||a.guid===name);
            if(item)return item;
        }
        if(required)throw Error('Missing Input Action '+key);
        return null;
    }
    function enable(x,on){
        if(!x||x.enabled===on)return;
        profileCache=null;
        x.enabled=on;
        if(x.maps||x.actions){
            for(const c of x.maps||x.actions)enable(c,on);
        }else if(on){
            x.phase=1;x.pressed=false;x.plan=null;
            for(const b of x.bindings)if(b.path)control(b.path);
            touchActions.add(x);
        }else{
            touchActions.remove(x);phases.cancel(x);
        }
    }
    function attach(n,raw){
        if(raw.player){
            const p=n.player=S.attach(n,'InputSystem.PlayerInput');
            p.$enabled=raw.player.enabled;p.asset=at(raw.player.asset);
            p.current=raw.player.defaultMap?findMap(p.asset,raw.player.defaultMap):null;
        }
    }
    function active(n){
        const on=S.active(n);
        if(n.player)enable(n.player.current,on&&n.player.$enabled);
        for(const id of n.raw.enableActions||[])enable(at(id),on);
    }
    function tick(){
        const pos=S.input.point;
        const nextHeight=width/(S.doc.aspect||1.5);
        if(nextHeight!==height){lastPoint=null;height=nextHeight}
        delta=lastPoint?v2((pos.x-lastPoint.x)*width,(pos.y-lastPoint.y)*height):v2();
        lastPoint=copy(pos);
        if(S.spatial){
            tracked[1]=S.spatial.tracked(1);tracked[2]=S.spatial.tracked(2);
            if(!handsAvailable&&(tracked[1]||tracked[2])){
                handsAvailable=true;
                for(const side of [1,2])S.broadcast(deviceChange,[device('XRHandDevice',side),0]);
            }
        }
        if(padPresent!==sources.hasGamepad()){
            padPresent=sources.hasGamepad();
            if(!padPresent){motorLow=motorHigh=0;padPaused=false}
            S.broadcast(deviceChange,[device('Gamepad'),padPresent?0:1]);
        }
        if(padPresent&&!padPaused&&(motorLow||motorHigh)&&clock()>=renew)motors();
        sources.tick(width,height,needsGestures);
        for(const k of Object.keys(controls))read(controls[k]);
        for(const a of actions.slice())if(a.enabled&&!touchActions.has(a))phases.step(a);
    }
    function typed(value,generic){
        if(generic==='Vector2')return value&&value.x!==undefined?v2(value.x,value.y):v2();
        if(generic==='Vector3')return value&&value.x!==undefined?v(value.x,value.y,value.z):v();
        if(generic==='Quaternion')return value&&value.w!==undefined?copy(value):q(0,0,0,0);
        return copy(value);
    }
    // Unity's optimized control flag is a managed performance hint. Track
    // requested flag values locally. The Lens input source remains native.
    function call(type,name,x,args,generic){
        const [a,b,c]=args;
        const k=name.slice(4);
        if(type==='InputSystem.Gamepad'||type==='InputSystem.Haptics.IDualMotorRumble'||type==='InputSystem.Haptics.IHaptics'){
            if(name==='SetMotorSpeeds'){motorLow=clamp(a);motorHigh=clamp(b);motors();return}
            if(name==='ResetHaptics'){motorLow=motorHigh=0;padPaused=false;motors();return}
            if(name==='PauseHaptics'||name==='ResumeHaptics'){padPaused=name==='PauseHaptics';motors();return}
        }
        if(type.startsWith('InputSystem.EnhancedTouch.')||type==='InputSystem.LowLevel.TouchState'||
            type==='InputSystem.Touchscreen'&&name!=='get_current'||
            type==='InputSystem.Controls.TouchControl'&&name==='get_isInProgress')
            return contacts().call(type,name,x,args);
        if(type==='InputSystem.InputSystem'){
            if(name==='get_settings')return settings;
            if(name==='GetDevice'){
                const kind=generic?.replace(/^InputSystem\./,'');
                if(kind==='Pointer'||kind==='Touchscreen'||kind==='InputDevice')return device('Touchscreen');
                if(kind==='Keyboard')return sources.hasKeys()?device('Keyboard'):null;
                if(kind==='Mouse')return sources.hasMouse()?device('Mouse'):null;
                if(kind==='Gamepad')return sources.hasGamepad()?device('Gamepad'):null;
                if(kind==='XR.XRHMD')return S.spatial?device('XRHMD'):null;
                if(generic==='XR.Hands.XRHandDevice')return handsAvailable?device('XRHandDevice',1):null;
                return null;
            }
            if(name==='get_devices'){
                const all=[device('Touchscreen')];
                if(sources.hasGamepad())all.push(device('Gamepad'));
                if(sources.hasKeys())all.push(device('Keyboard'));
                if(sources.hasMouse())all.push(device('Mouse'));
                if(S.spatial)all.push(device('XRHMD'));
                if(handsAvailable)all.push(device('XRHandDevice',1),device('XRHandDevice',2));
                return all;
            }
            deviceChange=S.combine(deviceChange,a,name.startsWith('remove_'));return;
        }
        if(type==='InputSystem.Utilities.ReadOnlyArray`1'){
            if(name==='get_Count')return x.length;
            if(name==='get_Item')return S.at(x,a);
            if(name==='ToArray')return x.slice();
            return {$enumerator:true,values:x,index:-1};
        }
        if(type==='InputSystem.Utilities.ReadOnlyArray`1+Enumerator'){
            if(name==='MoveNext')return +(++x.index<x.values.length);
            if(name==='get_Current')return S.at(x.values,x.index);
            if(name==='Reset')x.index=-1;
            return;
        }
        if(name==='get_layout'){
            if(x.layout)return x.layout;
            if(x.device==='touchscreen'){
                const k=x.name.split('/').pop();
                if(/^(primarytouch|touch[0-9])$/.test(k))return 'Touch';
                if(k==='phase')return 'TouchPhase';
                if(k==='press')return 'TouchPress';
                if(k==='tap'||k==='indirecttouch')return 'Button';
                if(k==='tapcount'||k==='displayindex'||k==='touchid')return 'Integer';
                if(k==='starttime')return 'Double';
            }
            const value=read(x);
            if(typeof value==='number')return /button|press|touched|activated|firm/.test(x.name)||x.device==='keyboard'?'Button':'Axis';
            return value?.w!==undefined?'Quaternion':value?.z!==undefined?'Vector3':'Vector2';
        }
        if(type==='InputSystem.InputSettings'){
            if(name.startsWith('get_'))return typeof settings[k]==='boolean'?+settings[k]:settings[k];
            if(name.startsWith('set_')){
                if(k==='shortcutKeysConsumeInput')settings[k]=!!a;
                else if(Number.isFinite(a))settings[k]=k==='defaultButtonPressPoint'?Math.max(.0001,a):a;
                return;
            }
            const flag=String(a).toUpperCase();
            if(name==='SetInternalFeatureFlag'){settings.flags[flag]=!!b;return}
            if(name==='IsFeatureEnabled')return +!!settings.flags[flag];
        }
        if(type==='XR.Hands.XRHandDevice'&&(!x||name==='get_leftHand'||name==='get_rightHand'))
            return handsAvailable?device('XRHandDevice',name==='get_leftHand'?1:2):null;
        if(type==='InputSystem.InputActionReference'||type==='InputSystem.InputActionProperty'){
            if(name==='.ctor')return {type:'property',action:a&&a.type==='reference'?a.action:a,reference:a&&a.type==='reference'?a:null};
            if(name==='op_Implicit')return a&&a.action||null;
            if(name==='Create')return {type:'reference',action:a};
            return x[k]||null;
        }
        if(type==='InputSystem.InputAction+CallbackContext'){
            if(name==='ReadValueAsButton')return +(magnitude(x.value)>=settings.defaultButtonPressPoint);
            if(name.startsWith('ReadValue'))return typed(x.value,generic);
            if(name==='get_started')return +(x.phase===2);
            if(name==='get_performed')return +(x.phase===3);
            if(name==='get_canceled')return +(x.phase===4);
            return x[k];
        }
        if(type==='InputSystem.InputActionSetupExtensions'){
            if(typeof b!=='string')throw Error('Use a string binding or composite');
            profileCache=null;
            const binding=name==='AddBinding'?{path:b}:{composite:b};
            binding.interaction=c;binding.processors=args[3];
            a.bindings.push(binding);a.plan=null;if(a.map)a.map.handChannels=null;
            return {action:a,binding};
        }
        if(type==='InputSystem.InputActionSetupExtensions+CompositeSyntax'){
            const list=x.action.bindings;
            let index=list.indexOf(x.binding)+1;
            while(list[index]?.part)index++;
            list.splice(index,0,{part:a,path:b,processors:args[3]});
            profileCache=null;x.action.plan=null;if(x.action.map)x.action.map.handChannels=null;
            return x;
        }
        if(type==='InputSystem.InputActionSetupExtensions+BindingSyntax'){
            const key=name.startsWith('WithInteraction')?'interaction':'processors';
            x.binding[key]=[x.binding[key],a].filter(Boolean).join(',');
            x.action.plan=null;
            return x;
        }
        if(type==='InputSystem.PlayerInput'){
            if(name==='get_actions')return x.asset;
            if(name==='get_currentActionMap')return x.current;
            if(name==='SwitchCurrentActionMap'){
                const map=findMap(x.asset,a,true);
                enable(x.current,false);x.current=map;
                enable(map,true);return;
            }
            if(name==='ActivateInput'||name==='DeactivateInput'){enable(x.current,name==='ActivateInput');return}
        }
        if(name==='.ctor'&&type==='InputSystem.InputAction'){
            return create({name:a,type:'action',kind:b||0,interaction:c?null:args[3],processors:c?null:args[4],expected:args[5],
                bindings:c?[{path:c,interaction:args[3],processors:args[4]}]:[]});
        }
        if(name==='get_current')return device(type.slice(12));
        if(name==='get_name')return x.device==='touchscreen'&&!x.layout?x.path.split('/').pop():x.name;
        if(name==='get_path')return x.path;
        if(name==='get_device')return device(x.deviceLayout||x.device,x.side);
        if(name==='get_parent'){
            if(x.layout)return null;
            const path=x.path.slice(0,x.path.lastIndexOf('/'));
            return path.includes('/')?control(path):device(x.deviceLayout||x.device,x.side);
        }
        if(x&&x.path){
            if(name==='get_value'||name==='ReadValue'||name==='ReadValueAsObject'||name==='ReadUnprocessedValue')return read(x);
            if(name==='get_isPressed'){read(x);return +x.pressed}
            if(name==='get_wasPressedThisFrame'){read(x);return +(x.down===frame())}
            if(name==='get_wasReleasedThisFrame'){read(x);return +(x.up===frame())}
            if(name.startsWith('get_'))return control(x.path+'/'+(k.endsWith('Key')?k.slice(0,-3):k));
        }
        if(name==='FindAction'||name==='get_Item')return find(x,a,name==='get_Item'||b);
        if(name==='FindActionMap')return findMap(x,a,b);
        if(name==='Enable'||name==='Disable'){enable(x,name==='Enable');return}
        if(name==='Dispose'){enable(x,false);const i=actions.indexOf(x);if(i!==-1)actions.splice(i,1);return}
        if(name.startsWith('add_')||name.startsWith('remove_')){
            const key=name.split('_')[1];
            x[key]=S.combine(x[key],a,name.startsWith('remove_'));return;
        }
        switch(name){
            case 'get_enabled':return +!!x.enabled;
            case 'get_type':return x.kind;
            case 'get_phase':return x.phase;
            case 'get_actionMap':return x.map||null;
            case 'get_processors':return x.processors||null;
            case 'get_interactions':return x.interaction||null;
            case 'get_expectedControlType':return x.expected||null;
            case 'get_controls':return Array.from(new Set(x.bindings.filter(b=>b.path).flatMap(b=>pipeline.expand(b.path).map(p=>control(p,x))))).filter(sources.available);
            case 'GetTimeoutCompletionPercentage':return x.timeout?clamp((clock()-x.timeout.start)/x.timeout.duration):+(x.phase===3);
            case 'get_activeControl':return x.activeControl;
            case 'IsInProgress':return +(x.phase===2||x.phase===3);
            case 'IsPressed':return +x.pressed;
            case 'WasPressedThisFrame':return +(x.pressFrame===frame());
            case 'WasReleasedThisFrame':return +(x.releaseFrame===frame());
            case 'WasCompletedThisFrame':return +(x.completedFrame===frame());
            case 'WasPerformedThisFrame':case 'get_triggered':return +(x.performedFrame===frame());
            case 'ReadValue':case 'ReadValueAsObject':return typed(x.value,generic);
        }
        throw Error('Unsupported Input System operation '+type+'.'+name);
    }
    function suspend(){
        if(motorLow||motorHigh){motorLow=motorHigh=0;motors()}
        padPaused=false;
        sources.suspend();lastPoint=null;
        for(const c of Object.values(controls)){c.stamp=null;c.pressed=false;c.up=c.down=-1}
        for(const a of actions.slice())if(a.enabled)phases.cancel(a);
    }
    return {tick,at,activate:active,attach,call,profile,suspend,contactChange:touchActions.changed,gaze:sources.gaze,setController:sources.setController,
        setGamepad:sources.setGamepad,setKeys:sources.setKeys,setMouse:sources.setMouse,setGaze:sources.setGaze};
}
