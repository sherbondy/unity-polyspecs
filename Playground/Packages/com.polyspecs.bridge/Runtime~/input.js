// Runtime subset of Unity's Input System. Control paths are data. Each action
// and reference resolves to a single object to share subscriptions and state.
function polyActions(M,S){
    const {v,v2,q,ar,sub,len,scale,copy,clamp}=M;
    const actions=[],devices=Object.create(null),controls=Object.create(null);
    const inactive=Object.create(null);
    let paths=null,events=null;
    const tracked=[false,false,false];
    // Publish the additional aim layout only for games that use it.
    // These are Input System controls over the SPECS source. Never
    // manufacture system, menu or dominant-hand flags.
    const aimHands=S.doc.xr?.aimDevice?[null,null,null]:null;
    let aimConnected=false;
    function prepareTracked(d){
        if(d.$local&&d.description?.capabilities){
            // XRDeviceDescriptor attaches handedness to the device before
            // Setup and onDeviceChange. Other devices may use opaque text.
            let flags;
            try{flags=JSON.parse(d.description.capabilities)?.characteristics}catch{}
            if(Number.isInteger(flags))d.side=flags&256?1:flags&512?2:0;
        }
        if(d.device==='metaaimhand'){
            d.m_Handedness=d.$local?0:d.side;
            const state=S.zero('XR.Hands.MetaAimHandDeviceState');
            state.deviceRotation=M.q();
            d.m_DeviceState=state;
        }
        return d;
    }
    let allocated=0;
    const settings=Object.assign({$type:'InputSystem.InputSettings',flags:Object.create(null),updateMode:1,backgroundBehavior:0,scrollDeltaBehavior:0,locationAccuracy:10,locationDistanceThreshold:10,compensateForScreenOrientation:true,
        maxEventBytesPerUpdate:5*1024*1024,maxQueuedEventsPerUpdate:1000,
        defaultDeadzoneMin:.125,defaultDeadzoneMax:.925,defaultButtonPressPoint:.5,buttonReleaseThreshold:.75,
        defaultHoldTime:.4,defaultTapTime:.2,defaultSlowTapTime:.5,multiTapDelayTime:.75,tapRadius:5,shortcutKeysConsumeInput:false,shortcutKeysUseActionPriority:false},S.doc.inputSettings);
    const onScreen=S.doc.onScreen?polyOnScreen(M,S,control):null;
    const sources=polyActionDevices(M,S,settings,onScreen);
    // A panel projects rays and its controls into logical devices.
    // Keep their identities during loads even while no screen is visible.
    // The action source still distinguishes these from injected hardware.
    const virtualMouse=!!S.panel,virtualKeys=virtualMouse&&S.doc.panelInput.mode!=='PointerOnly';
    const hasMouse=()=>virtualMouse||sources.hasMouse();
    const textKeyboard=!!(S.doc.textEvents&&S.adapter.keyboard);
    const hasKeys=()=>virtualKeys||textKeyboard||sources.hasKeys();
    const keyName=name=>lower(name).replace(/^digit([0-9])$/,'$1')
        .replace(/^(left|right)(windows|command|apple)$/,'$1meta').replace(/^altgr$/,'rightalt')
        .replace(/^imeselected$/,'imeselectedobsoletekey');
    let keyTable,keyCodes;
    function keyList(){
        if(keyTable)return keyTable;
        keyCodes=Object.create(null);
        const result=[];
        for(const id of Object.keys(S.doc.keyNames||{})){
            if(+id<=0)continue;
            const key=keyName(S.doc.keyNames[id]);
            keyCodes[key]=+id;
            result.push(control('<Keyboard>/'+key));
        }
        return keyTable=result;
    }
    let hadMouse=virtualMouse,hadKeys=virtualKeys||textKeyboard;
    let lastPad=null,needsGestures=false;
    // Unity remembers the requested speeds through Pause/Resume. Hardware
    // needs short renewable pulses instead. Keep these records separate so
    // a handler can intercept/edit the command without changing game state.
    const motors=new Map(),vibrating=new Map();
    function sendMotors(d,low,high,on){
        if(!S.adapter.rumble||d?.$local&&d.controllerId==null)return false;
        const args=on?[low,high,.35]:[0,0,0];
        if(d?.controllerId!=null)S.adapter.rumble(...args,d.controllerId);
        else S.adapter.rumble(...args);
        return true;
    }
    function outputRumble(d,low,high){
        if(d?.disabled||d?.$local&&!d.added||!Number.isFinite(low)||!Number.isFinite(high))return -1;
        const l=clamp(low),r=clamp(high),on=l!==0||r!==0;
        if(!sendMotors(d,l,r,on))return -1;
        if(on)vibrating.set(d,{low:l,high:r,renew:clock()+.25});
        else vibrating.delete(d);
        return 1;
    }
    function haptics(d,action,low,high){
        let motor=motors.get(d);
        if(action==='SetMotorSpeeds'){
            const l=Number.isFinite(low)?clamp(low):0,r=Number.isFinite(high)?clamp(high):0;
            motor=l||r?{low:l,high:r}:null;
        }else if(!motor)return;
        else if(action==='ResetHaptics')motor=null;
        if(motor)motors.set(d,motor);
        else motors.delete(d);
        const run=motor&&action!=='PauseHaptics';
        const left=run?motor.low:0,right=run?motor.high:0;
        if(events)events.rumble(d,left,right);
        else outputRumble(d,left,right);
    }
    function stopMotors(d){
        motors.delete(d);
        if(vibrating.delete(d))sendMotors(d,0,0,false);
    }
    function contacts(d){
        if(d?.$local&&d.contacts)return d.contacts;
        if(!S.contacts)S.contacts=polyTouches(M,S,settings,()=>device('Touchscreen'),control);
        return S.contacts;
    }
    if(S.doc.touches)contacts();
    const layouts=S.doc.inputLayouts?polyInputLayouts(S):null;
    function padLayout(){return layouts?layouts.gamepad(sources.gamepadLayout()):'Gamepad'}
    const inputValues=S.doc.inputValues?polyInputValues(S):null;
    const processors=S.doc.inputProcessors?polyInputProcessors(M,S):null;
    const composites=S.doc.inputComposites?polyInputComposites(M,S,processors,read,magnitude,sources.available,settings):null;
    const interactions=S.doc.inputInteractions?polyInputInteractions(M,S,processors):null;
    const parameters=S.doc.actionParameters?polyActionParameters(S,inputValues,processors,composites,interactions):null;
    const pipeline=polyActionPipeline(M,S,settings,control,read,magnitude,sources.available,processors,parameters,(p,devices)=>paths?.expand(p,devices),composites,interactions,
        (a,b)=>phases.equal(a,b),()=>sources.hasMouse(),c=>!!c.sourceDevice?.state&&events.atDefault(c));
    let lastPoint=null,delta=v2(),handsAvailable=false,deviceChange=null;
    let width=S.doc.viewportWidth||1280;
    let height=width/(S.doc.aspect||1.5);
    // An input step can occur zero, one or many times during a rendered frame.
    let steps=0,previousSample=-1,firstSample=false;
    const frame=()=>events?events.updateCount:steps;
    const dynamicFrame=()=>S.time.frameCount-(settings.updateMode===3?1:0);
    let lastChange=-1;
    const clock=()=>events?.dispatchTime??S.time.unscaledTime;
    let actionChange=null,settingsChange=null;
    function notify(a,change){
        if(actionChange)S.broadcast(actionChange,[a,change]);
        if(change===8&&(a.resolved||enabled(a)))users?.controlsChanged(a);
    }
    if(S.doc.inputPaths)paths=polyInputPaths(M,S,{
        layouts,control,device,matches,multiple:path=>events?.multiple(path),devices:()=>call('InputSystem.InputSystem','get_devices',null,[]),
        changed(d){
            refreshPaths(d,true);
            S.broadcast(deviceChange,[d,6]);
        }
    });
    const registry=S.doc.inputLibrary?polyInputLibrary(M,S,layouts,paths,inputValues,()=>events,pipeline):null;
    const players=S.doc.players?polyPlayers(M,S,{enable,findMap,call,get users(){return users}}):null;
    const phases=polyActionPhases(M,S,settings,pipeline,frame,clock,notify,players,interactions);
    const touchActions=polyTouchActions(M,S,pipeline,phases,control,read,magnitude);
    const lower=x=>String(x||'').toLowerCase();
    // InputControl remains the same object through action sampling and the
    // processor chain. Keep concrete layouts so casts and base-class tests
    // also agree for a composite part supplied as InputControl.
    const controlNS='InputSystem.Controls.';
    function layoutOf(device,name){
        const leaf=name.slice(name.lastIndexOf('/')+1);
        if(device==='keyboard')return leaf==='anykey'?'AnyKey':
            /^(shift|alt|ctrl)$/.test(leaf)?'DiscreteButton':leaf==='imeselected'?'Button':'Key';
        if(device==='gamepad'){
            if(leaf==='dpad')return 'Dpad';
            if(leaf==='leftstick'||leaf==='rightstick')return 'Stick';
            if(leaf==='x'||leaf==='y')return name.startsWith('dpad/')?'DpadControl+DpadAxis':'Axis';
            return 'Button';
        }
        if(device==='touchscreen'||device==='mouse'||device==='pen'||device==='pointer'){
            if(/^(primarytouch|touch[0-9])$/.test(leaf))return 'Touch';
            if(leaf==='phase')return 'TouchPhase';
            if(leaf==='press'&&device==='touchscreen')return 'TouchPress';
            if(/^(tapcount|displayindex|touchid|pointerid|clickcount)$/.test(leaf))return 'Integer';
            if(leaf==='starttime')return 'Double';
            if(leaf==='delta'||leaf==='scroll')return 'Delta';
            if(/^(position|radius|tilt|startposition)$/.test(leaf))return 'Vector2';
            if(/^(pressure|twist|x|y|up|down|left|right)$/.test(leaf))return 'Axis';
            return 'Button';
        }
        if(/rotation$/.test(leaf))return 'Quaternion';
        if(/position$/.test(leaf))return 'Vector3';
        if(/(button|press|pressed|activated|touched|istracked|select|click)$/.test(leaf))return 'Button';
        return null;
    }
    function controlMatches(x,type){
        const kind=x.$type;
        if(typeof kind!=='string'||!kind.startsWith(controlNS))return false;
        const short=kind.slice(controlNS.length);
        const button=['KeyControl','DiscreteButtonControl','AnyKeyControl','TouchPressControl','ButtonControl'].includes(short);
        if(type==='InputSystem.InputControl`1')return true;
        if(type===controlNS+'ButtonControl')return button;
        if(type===controlNS+'AxisControl')return button||short==='DpadControl+DpadAxisControl';
        if(type===controlNS+'Vector2Control')return ['StickControl','DpadControl','DeltaControl'].includes(short);
        return false;
    }
    function control(path,action,cold=false){
        // WithoutGeneralizingPathOfSelectedControl preserves an absolute
        // device path on the binding. Normalize only the lookup key.
        if(path?.startsWith('/<'))path=path.slice(1);
        else if(path?.[0]==='/')path=path.replace(/^\/([^/]+)\//,(_,layout)=>{
            const hand=/^(XRController|XRHandDevice|HandInteraction|MetaAimHand)(Left|Right)$/i.exec(layout);
            return hand?'<'+hand[1]+'>{'+hand[2]+'Hand}/':'<'+layout+'>/';
        });
        // A map with genuine hand bindings must not also see the same pinch
        // as a physical controller trigger. Otherwise Select fires Activate
        // on the same frame in the unmodified XRI Starter Assets.
        if(paths&&!cold)path=paths.bindingPath(path);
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
        // In a hand-aware action the pinch is its own source. Preserve real
        // pad/key/mouse bindings, but do not feed either hand through the
        // generic click fallback, which would erase the chosen handedness.
        if(action&&/^<(?:Keyboard|Gamepad|Mouse|Pointer)>\/(?:space|enter|anyKey|buttonSouth|rightTrigger|leftButton|press|click)$/i.test(path))
            physical=action.bindings.some(b=>/^<(?:HandInteraction|XRHandDevice|MetaAimHand)>(?:\{(?:Left|Right)Hand\})?\/(?:pinch|select|indexPressed|aimActivated|pointerActivated)/i.test(b.path));
        const key=lower(path)+(physical?'#explicit':'');
        if(!controls[key]&&inactive[key]){
            if(cold)return inactive[key];
            activate(inactive[key]);
        }
        if(!controls[key]){
            const match=String(path).match(/^(?:<([^>]+)>|(\*))(?:\{([^}]+)\})?\/(.+)$/);
            const sourceDevice=match&&events?.named(match[1]);
            const layout=sourceDevice?.layout||(match&&(match[1]||match[2]));
            const requiredLayout=layout&&lower(layout)!=='gamepad'&&layouts?.basedOn(layout,'Gamepad')?layout:null;
            const device=sourceDevice?.family?.toLowerCase()||(requiredLayout?'gamepad':lower(layout));
            const side=!match||!match[3]?0:lower(match[3])==='lefthand'?1:2;
            const name=match?lower(match[4]).replace(/[{}]/g,''):'';
            if(device==='touchscreengestureinputcontroller')needsGestures=true;
            if(device==='touchscreen'||device==='touchscreengestureinputcontroller')contacts();
            controls[key]={$type:'InputSystem.InputControl',path,name,device,requiredLayout,deviceLayout:device==='touchscreen'?'Touchscreen':layout,physical,side,pressed:false,down:-1,up:-1};
            if(sourceDevice)controls[key].sourceDevice=sourceDevice;
            const kind=layoutOf(device,name);
            if(kind)controls[key].$type=controlNS+kind+'Control';
            // Bind a path resolved directly from an action or a property to
            // the same declared type returned by GetChildControl. Packed
            // axes must see their scalar type before the first state read.
            if(sourceDevice&&paths)paths.attach(controls[key]);
            if(controlMatches(controls[key],controlNS+'ButtonControl'))controls[key].pressPoint=-1;
            if(cold){
                const entry=controls[key];
                entry.cold=key;inactive[key]=entry;delete controls[key];
                return entry;
            }
        }
        return controls[key];
    }
    function device(type,side=0){
        if(layouts&&type&&(type==='Gamepad'||layouts.basedOn(type,'Gamepad'))){
            const layout=padLayout(),path='<'+layout+'>';
            const tag=layouts.basedOn(layout,'DualShockGamepad')?'InputSystem.DualShock.DualShockGamepad':'InputSystem.Gamepad';
            return devices[path]||(devices[path]={$type:tag,$device:true,deviceId:++allocated,path,side:0,device:'gamepad',layout,name:layout});
        }
        const key='<'+type+'>'+(side?(side===1?'{LeftHand}':'{RightHand}'):'');
        const tag=type==='XRHandDevice'||type==='MetaAimHand'?'XR.Hands.'+type:
            type==='XRHMD'||type==='XRController'?'InputSystem.XR.'+type:'InputSystem.'+type;
        if(devices[key])return devices[key];
        const d=devices[key]={$type:tag,$device:true,deviceId:++allocated,path:key,side,device:lower(type),layout:type,name:type+(side===1?'Left':side===2?'Right':'')};
        if(type==='MetaAimHand')prepareTracked(d);
        return d;
    }
    function disposable(x){
        if(events?.disposable(x))return true;
        switch(x?.$type){
            case 'InputSystem.InputAction':case 'InputSystem.InputActionMap':
            case 'InputSystem.InputActionRebindingExtensions+RebindingOperation':
            case 'InputSystem.InputControlList`1':case 'InputSystem.InputControlScheme+MatchResult':
            case 'InputSystem.Utilities.ReadOnlyArray`1+Enumerator':return true;
        }
        return false;
    }
    function release(x){
        if(events?.disposable(x))return events.dispose(x);
        return call(x.$type,'Dispose',x,[]);
    }
    function matches(x,type){
        if(type==='System.IDisposable'&&disposable(x))return true;
        if(x.$type==='InputSystem.UI.ExtendedPointerEventData'&&
            (type==='EventSystems.PointerEventData'||type==='EventSystems.BaseEventData'||type==='EventSystems.AbstractEventData'))return true;
        if(layouts?.padMatches(x,type))return true;
        if(type==='InputSystem.OnScreen.OnScreenControl')return x.$type?.startsWith('InputSystem.OnScreen.');
        if(type==='InputSystem.InputControl')return !!x.$device||x.$type?.startsWith('InputSystem.Controls.');
        if(type.startsWith('InputSystem.InputControl\x601<')&&type.endsWith('>')){
            if(!x.$type?.startsWith(controlNS))return false;
            const kind=paths?.valueType(x)||inputKind(x,read(x));
            return type==='InputSystem.InputControl\x601<'+kind+'>';
        }
        if(type==='InputSystem.InputControl`1'||type.startsWith(controlNS))return controlMatches(x,type);
        if(type==='InputSystem.IInputActionCollection'||type==='InputSystem.IInputActionCollection2')
            return x.$type==='InputSystem.InputActionAsset'||x.$type==='InputSystem.InputActionMap';
        if(type==='InputSystem.Sensor')return !!x.$device&&x.layout!=='Joystick'&&!!events?.sensor(x.layout);
        if(type==='InputSystem.InputDevice')return !!x.$device;
        if(type==='InputSystem.TrackedDevice')return !!x.$device&&['xrhmd','xrcontroller','xrhanddevice','metaaimhand'].includes(x.device);
        if(type==='InputSystem.Pointer')return !!x.$device&&['mouse','touchscreen','pen'].includes(x.device);
        return false;
    }
    function magnitude(value){
        return typeof value==='number'?Math.abs(value):!value?0:value.isTracked!==undefined?+!!value.isTracked:value.w!==undefined?+(!!(value.w||value.x||value.y||value.z)):len(value);
    }
    // Inspect enabled actions, including PlayerInput map switches. Exclude
    // navigation maps and pointer-backed actions from the auxiliary keys.
    let profileCache=null;
    function profile(){
        if(profileCache)return profileCache;
        let movement=false,groups=0;
        const keys=new Set(),secondary=new Set();
        let pointer=false;
        for(const action of actions){
            if(!action.enabled||/^(ui|menu|navigation|system)$/i.test(action.map?.name||''))continue;
            const paths=action.bindings.filter(b=>b.path&&(!bindings||bindings.accepts(action,b))).map(b=>control(b.path));
            if(paths.some(c=>c.device==='gamepad'&&(c.name==='leftstick'||c.name==='dpad'||c.name.startsWith('leftstick/')))||
                paths.some(c=>c.device==='keyboard'&&S.panel.direction(c.name))&&
                (action.bindings.some(b=>/^2dvector|^1daxis/i.test(b.composite||''))||/move|walk|steer|locomot|horizontal|vertical/i.test(action.name)))
            {
                movement=true;
                groups|=S.panel.groups(new Set(paths.filter(c=>c.device==='keyboard').map(c=>c.name)));
            }
            // A map with an actual pointer button needs an independent
            // control for e.g. Jump. Sharing the generic pinch with every
            // keyboard and gamepad fallback can brake one player while
            // accelerating another. Preserve intentionally shared bindings.
            if(paths.some(c=>c.device==='mouse'&&c.name==='leftbutton'||c.device==='pointer'&&
                (c.name==='press'||c.name==='click')||c.device==='touchscreen'&&c.name==='primarytouch/press')){
                pointer=true;continue;
            }
            const button=paths.find(c=>c.device==='keyboard'&&(c.name==='space'||c.name==='enter'))||
                paths.find(c=>c.device==='mouse'&&['rightbutton','middlebutton','backbutton','forwardbutton'].includes(c.name))||
                paths.find(c=>c.device==='gamepad'&&!c.requiredLayout&&['buttonsouth','righttrigger'].includes(c.name));
            if(button){secondary.add(S.panel.keyFor(button));continue}
            const extra=paths.find(c=>c.device==='keyboard'&&/^[a-z0-9]$/.test(c.name)&&!S.panel.direction(c.name));
            if(extra)keys.add(extra.name);
        }
        return profileCache={movement,groups,pointer,keys:[...(pointer?secondary:[]),...Array.from(keys).sort()].slice(0,6)};
    }
    // One pinch can be exposed as both a hand control and the compatibility
    // pointer. Only collapse the projected press for another enabled binding
    // in the same asset. Scene UI, physical pointers, other players and the
    // other hand keep their own device and callback histories.
    const triggerPath=/^<(?:xrcontroller|handinteraction|xrhanddevice|metaaimhand|trackeddevice|hololenshand|khrsimplecontroller)>(?:\{(?:left|right)hand\})?\/\{?(?:trigger(?:button|pressed)?|pinch(?:touched|value|strengthindex)|indexpressed|select(?:pressed)?|pointeractivated|aimactivate(?:d|value))\}?$/i;
    let handPresses=new WeakMap();
    function projected(a,c){
        if(!a.map||c.physical)return false;
        const touch=c.device==='touchscreen';
        if(touch){
            if(!/^(?:(?:primarytouch|touch[0-9])\/)?(?:press|tap)$/.test(c.name))return false;
        }else if(!((c.device==='pointer'||c.device==='mouse'||c.device==='pen')&&
            /^(?:press|click|leftbutton|tip)$/.test(c.name))||sources.hasMouse())return false;
        const side=touch?contacts(c.sourceDevice).source(c.name):S.input.source;
        if(side!==1&&side!==2)return false;
        const slot=S.spatial?.slots[side];
        if(!slot?.Tracked||slot.screenDirect)return false;
        const owner=a.map.asset||a.map;
        let routes=handPresses.get(owner);
        if(!routes){
            routes=[[],[],[]];
            for(const map of owner.maps||[owner])for(const action of map.actions){
                if(!action.enabled)continue;
                for(const b of action.bindings){
                    if(!b.path||!triggerPath.test(b.path)||bindings&&!bindings.accepts(action,b))continue;
                    const source=control(b.path,action);
                    if(!source.physical)routes[source.side].push(source);
                }
            }
            handPresses.set(owner,routes);
        }
        return routes[side].some(sources.available)||routes[0].some(sources.available);
    }
    function activate(c){
        const key=c.cold;
        controls[key]=c;
        delete inactive[key];delete c.cold;
    }
    const buttonPoint=c=>c?.pressPoint>0?c.pressPoint:settings.defaultButtonPressPoint;
    function read(c,action){
        if(c.cold)activate(c);
        if(action&&projected(action,c))return 0;
        const touch=c.device==='touchscreen';
        const panel=touch&&contacts(c.sourceDevice);
        if(c.stamp!==frame()||touch&&c.revision!==panel.revision){
            c.stamp=frame();
            if(touch)c.revision=panel.revision;
            const stick=touch?null:events?.read(c)||sources.stick(c);
            const raw=touch?panel.read(c.name):stick?stick.raw:sources.raw(c,delta,magnitude);
            const consumed=rebinding?.suppress(c);
            c.unprocessed=consumed?pipeline.zero(raw):raw;
            const value=stick&&!consumed?stick.value:c.unprocessed;
            // ButtonControl compares the processed value directly. Release
            // hysteresis belongs to the action, independently of this edge.
            const on=c.pressPoint!==undefined?value>=buttonPoint(c):
                magnitude(value)>=settings.defaultButtonPressPoint*(c.pressed?settings.buttonReleaseThreshold:1);
            if(on!==c.pressed){
                c.pressed=on;
                c[on?'down':'up']=frame();
                if(composites)c.pressTime=on?clock():-1;
            }
            if(touch){
                // The event queue steps each tap and its release separately.
                // Replaying the combined edge flags here would repeat the tap
                // for each subsequent event in this input update.
                c.eventDriven=!!events;
                panel.stamp(c);
            }
            else if(!consumed&&!c.sourceDevice&&!c.physical&&!S.panel?.assigned(c)&&!(c.device==='gamepad'&&sources.hasGamepad()||c.device==='keyboard'&&sources.hasKeys())&&
                ['press','leftbutton','primarytouch/press','space','enter','anykey','buttonsouth'].includes(c.name)){
                if(firstSample&&S.input.down)c.down=frame();
                if(firstSample&&S.input.up)c.up=frame();
            }
            if(!phases.equal(c.value,value)){c.before=c.value;c.changed=lastChange=frame()}
            c.value=value;
        }
        if(action&&rebinding?.suppress(c,true))return pipeline.zero(c.value);
        if(action?.skipped?.has(c)){
            const ignored=action.skipped.get(c);
            if(ignored.change===c.changed)return copy(ignored.previous);
            action.skipped.delete(c);
            if(!action.skipped.size)action.skipped=null;
        }
        return copy(c.value);
    }
    function create(a,dynamic=false){
        if(!dynamic&&actions.length>=4096)throw Error('Too many Input Actions');
        Object.assign(a,{$type:'InputSystem.InputAction',phase:0,value:0,enabled:false,pressed:false,activeControl:null});
        if(a.wantsInitialStateCheck===undefined)a.wantsInitialStateCheck=a.kind===0;
        a.bindings=a.bindings.map(b=>({...b}));
        a.plan=null;
        if(dynamic)a.dynamic=true;else actions.push(a);
        return a;
    }
    const library=S.doc.input.map(def=>Object.assign({},def));
    const at=i=>library[i]||null;
    for(const a of library){
        switch(a.type){
            case 'asset':
                a.$type='InputSystem.InputActionAsset';a.$asset=true;a.maps=a.maps.map(at);
                for(const map of a.maps)map.asset=a;
                break;
            case 'map':a.$type='InputSystem.InputActionMap';a.actions=a.actions.map(at);break;
            case 'action':a.map=at(a.map);create(a);break;
            case 'property':a.reference=at(a.reference);a.action=at(a.action);break;
            case 'reference':a.$type='InputSystem.InputActionReference';a.$asset=true;a.action=at(a.action);break;
        }
    }
    // Compact exports keep the referenced action and its map, but may
    // omit the enclosing asset and sibling maps. Wait until all asset
    // links have been populated before deciding which form we received.
    for(const ref of library)if(ref.type==='reference'&&ref.action){
        if(ref.action.map?.asset)setReference(ref,ref.action);
        else ref.compact=true;
    }
    const project=at(S.doc.projectActions);
    const hooks={layouts,paths,pipeline,beforeBindings,afterBindings,stream:()=>events,device,read,magnitude,control,notify,actions,sources,frame,clock,enable,enabled,create,find,findMap,dirty(){profileCache=null;handPresses=new WeakMap()},
        resolve(a){
            if(!a.enabled||!a.plan)return hooks.change(a);
            profileCache=null;handPresses=new WeakMap();touchActions.remove(a);
            const next=pipeline.compile(a,a.plan);
            const retains=c=>next.some(e=>e.c===c||e.parts?.some(p=>p.c===c));
            if(a.activeControl&&(!retains(a.activeControl)||!sources.available(a.activeControl))||
                a.driving&&!next.includes(a.driving)){
                phases.cancel(a);
                if(!a.enabled)return;
            }
            if(a.initial)for(const c of a.initial.keys())if(!retains(c))a.initial.delete(c);
            // A partial binding resolution restores the driving control,
            // phase, magnitude and button frame stamps. The separate
            // pressed flag is reset until the next threshold change.
            a.pressed=false;
            a.plan=next;
            a.initialPending=a.wantsInitialStateCheck;
            if(a.map)a.map.handChannels=null;
            a.skipped=null;
            touchActions.add(a);
        },
        change(a){
            profileCache=null;handPresses=new WeakMap();touchActions.remove(a);
            if(a.enabled)phases.cancel(a);
            a.skipped=null;
            if(a.map)a.map.handChannels=null;
            a.plan=null;
            if(a.enabled){touchActions.add(a);pipeline.arm(a)}
        }};
    const bindings=S.doc.bindingDetails?polyActionBindings(M,S,hooks):null;
    const users=S.doc.inputUsers?polyInputUsers(M,S,{...hooks,device,call,manager:players?.manager},bindings):null;
    const setup=S.doc.setupActions?polyActionSetup(S,hooks,bindings):null;
    const actionJson=S.doc.actionJson!=null?polyActionJson(S,hooks,bindings,setup,processors):null;
    if(parameters)parameters.attach(bindings,pipeline);
    const rebinding=S.doc.rebind?polyRebinding(M,S,hooks,bindings):null;
    if(S.doc.inputEvents)events=polyInputEvents(M,S,{
        users,layouts,library:registry,outputRumble,
        retire(d){
            for(const cache of [controls,inactive])
                for(const key of Object.keys(cache))if(cache[key].sourceDevice===d)delete cache[key];
        },
        resetting(d){
            const owns=c=>c&&(c.sourceDevice||paths.owner(c))===d;
            for(const a of actions.slice()){
                if(!a.enabled||a.phase!==2&&a.phase!==3)continue;
                // PassThrough observes every bound control. Other actions
                // cancel only when this device holds the driving control.
                if(a.kind===2?!actionControls(a).some(owns):!owns(a.activeControl))continue;
                phases.cancel(a);
                if(a.enabled)pipeline.arm(a,true);
            }
        },
        // Initial state checks run before this update's queued input.
        // A newly bound held key can perform and release in the same update.
        initial(){
            for(const a of actions.slice())if(a.initialPending&&a.enabled&&!touchActions.has(a)){
                a.initialPending=false;
                if(a.wantsInitialStateCheck&&a.phase===1)phases.step(a);
            }
        },
        control,device,notify:deviceEvent,step,tick,settings,clock:()=>S.time.unscaledTime,frame,paths,allocate:()=>++allocated,
        contacts,hardware,prepareTracked,stick:sources.stick,raw:c=>sources.stick(c)?.raw??sources.raw(c,delta,magnitude),
        dirty(d){
            for(const c of Object.values(controls)){
                if(c.sourceDevice?c.sourceDevice===d:!d.$local&&c.device===d.device)c.stamp=-1;
            }
        },
        changed(d){refreshPaths(d)},
        kind:inputKind,magnitude,keyName
    });
    function actionKey(value){
        if(value==null)throw S.exception('A name or ID is required.','System.ArgumentNullException');
        const text=lower(value?.$type==='System.Guid'?value.id:value);
        return /^\{[0-9a-f-]{36}\}$/.test(text)?text.slice(1,-1):text;
    }
    function setReference(ref,action){
        const map=action?.map;
        if(action&&(!map?.asset||map.asset.$dead))
            throw S.exception('The action must belong to an InputActionAsset','System.InvalidOperationException');
        ref.compact=false;
        ref.action=action||null;
        ref.owner=map?.asset||null;
        ref.actionId=action?.guid;
        ref.name=action?(map.name?map.name+'/':'')+(action.name||''):'';
        return ref;
    }
    function referenced(ref){
        if(!ref||ref.$dead)return null;
        if(ref.compact)return ref.action;
        const asset=ref.owner||ref.action?.map?.asset;
        if(!asset||asset.$dead)return null;
        if(ref.action?.map?.asset===asset)return ref.action;
        return ref.action=ref.actionId?find(asset,ref.actionId):null;
    }
    function findMap(asset,key,required=false){
        key=actionKey(key);
        const item=asset.maps.find(m=>lower(m.name)===key||m.guid===key);
        if(required&&!item)throw S.exception('Missing action map '+key,'System.ArgumentException');
        return item||null;
    }
    function find(x,key,required=false,indexer=false){
        const name=actionKey(key),slash=name.indexOf('/');
        if(x.maps?.length&&slash>=0){
            if(!slash||slash===name.length-1)throw S.exception('Malformed action path '+name,'System.ArgumentException');
            const map=x.maps.find(m=>lower(m.name)===name.slice(0,slash));
            const pick=map?.actions.find(a=>lower(a.name)===name.slice(slash+1));
            if(pick)return pick;
        }
        let first=null;
        for(const m of x.maps||[x]){
            const item=m.actions.find(a=>lower(a.name)===name||a.guid===name);
            if(item?.enabled)return item;
            if(!first)first=item;
        }
        if(first)return first;
        if(required||indexer)throw S.exception('Missing Input Action '+key,indexer?'System.Collections.Generic.KeyNotFoundException':'System.ArgumentException');
        return null;
    }
    function enabled(x){
        return !!x&&(x.maps?x.maps.some(enabled):x.actions?x.actions.some(enabled):!!x.enabled);
    }
    const ownerOf=x=>x.map?.asset||x.map||x.asset||x;
    function resolveOwner(x){
        const owner=ownerOf(x);
        if(!owner.resolved){owner.resolved=true;notify(owner,8)}
    }
    // A changed binding mask or override forces a full resolve of
    // the shared action state. Restore only actions enabled on entry.
    function beforeBindings(owner){
        if(!owner.resolved)return null;
        const restore=[];
        for(const m of owner.maps||[owner]){
            if(!m.actions){if(m.enabled)restore.push(m);continue}
            const active=m.actions.filter(a=>a.enabled);
            if(!active.length)continue;
            if(active.length===m.actions.length)restore.push(m);
            else restore.push(...active);
        }
        for(const item of restore)enable(item,false);
        notify(owner,7);
        return restore;
    }
    function afterBindings(owner,restore){
        for(const m of owner.maps||[owner])for(const a of m.actions||[m])hooks.change(a);
        if(!restore)return;
        for(const item of restore)enable(item,true,false,true);
        notify(owner,8);
        for(const item of restore)if(enabled(item))notify(item,item.actions?2:0);
    }
    function enable(x,on,fromMap=false,resolving=false){
        if(!x)return;
        if(x.maps||x.actions){
            const before=enabled(x);
            for(const c of x.maps||x.actions)enable(c,on,!!x.actions,resolving);
            x.enabled=on;
            if(x.actions&&before!==enabled(x)){
                const owner=x.asset||x;
                if(on)resolveOwner(owner);
                if(!resolving)notify(x,on?2:3);
            }
            return;
        }
        if(x.enabled===on)return;
        // JSON maps can be loaded repeatedly. Keep only their enabled
        // actions in the frame list. References to detached maps still work.
        if(x.dynamic){
            if(on){
                if(actions.length>=4096)throw S.exception('Too many enabled Input Actions');
                actions.push(x);
            }else{
                const i=actions.indexOf(x);if(i!==-1)actions.splice(i,1);
            }
        }
        profileCache=null;handPresses=new WeakMap();
        x.enabled=on;x.skipped=null;
        if(on){
            x.phase=1;x.pressed=false;x.plan=null;
            for(const b of x.bindings)if(b.path)for(const path of pipeline.expand(b.path,x))control(path,x);
            touchActions.add(x);
            pipeline.arm(x);
        }else{
            touchActions.remove(x);phases.cancel(x);
        }
        if(!fromMap){
            if(on)resolveOwner(x);
            if(!resolving)notify(x,on?0:1);
        }
    }
    function dispose(x){
        if(!x)return;
        enable(x,false);
        if(x.maps||x.actions){
            for(const child of x.maps||x.actions)dispose(child);
            return;
        }
        const index=actions.indexOf(x);
        if(index!==-1)actions.splice(index,1);
    }
    function attach(n,raw){
        if(raw.onScreen)onScreen.attach(n,raw.onScreen);
        if(raw.playerManager)players.manager.attach(n,raw.playerManager);
        if(raw.player){
            const p=n.player=S.attach(n,'InputSystem.PlayerInput');
            p.$enabled=raw.player.enabled;p.asset=raw.player.asset==null?null:at(raw.player.asset);
            p.defaultActionMap=raw.player.defaultMap||'';
            p.defaultControlScheme=raw.player.scheme||null;p.currentControlScheme=null;
            p.current=p.asset&&p.defaultActionMap?findMap(p.asset,p.defaultActionMap):null;
            p.neverAuto=!!raw.player.neverAuto;p.inputIsActive=p.$enabled;
        }
    }
    function addPlayer(n){
        if(n.player)throw S.exception('A PlayerInput already exists on this GameObject.');
        attach(n,{player:{enabled:true}});
        players.hydrate(n);
        active(n);
        return n.player;
    }
    function participant(n,key){
        const p=n[key];
        if(!p||p.$dead)return;
        const on=!!(S.active(n)&&p.$enabled);
        if(key==='playerManager')players.manager.active(p,on);
        else if(players)players.active(p,on);
        else enable(p.current,on);
    }
    function active(n,defer=false){
        if(n.uiModule&&!defer)S.ui.navigation.modules.active(n);
        if(n.onScreen)onScreen.activate(n);
        const on=S.active(n);
        if(!defer){
            if(n.playerManager)participant(n,'playerManager');
            if(n.player)participant(n,'player');
        }
        for(const id of n.raw.enableActions||[])enable(at(id),on);
    }
    function refreshPaths(d,usageOnly=false){
        if(!paths)return;
        for(const action of actions.slice()){
            // A device outside the map's resolved device list cannot
            // change its controls. In particular, unplugging one player's
            // controller must not cancel another player's held action.
            const allowed=action.map&&bindings?.devices(action.map);
            if(allowed&&!allowed.includes(d))continue;
            if(!action.bindings.some(b=>paths.depends(b.path,d,usageOnly)))continue;
            if(action.enabled)hooks.resolve(action);
            else action.plan=null;
        }
    }
    function deviceEvent(d,kind){
        if(kind===1||kind===5||kind===8||kind===9)stopMotors(d);
        // Reset and power changes preserve the same control identities.
        if(kind<2||kind===6||kind===7)refreshPaths(d);
        if(kind<2&&events)users?.connection(d,kind===0);
        S.broadcast(deviceChange,[d,kind]);
    }
    // Unity consumes a change only within one action state. Maps on
    // the same asset share a state, separately cloned actions do not.
    // A lower listener misses the change, including on subsequent frames
    // where the physical button remains held. Other bindings stay live.
    function shortcuts(){
        const ranked=settings.shortcutKeysUseActionPriority;
        const groups=new Map(),ordered=[];
        const now=frame();
        for(const action of actions){
            if(!action.enabled||touchActions.has(action))continue;
            const plan=action.plan||(action.plan=pipeline.compile(action));
            const owner=action.map?.asset||action.map||action;
            let priority=ranked?action.priority||0:1;
            if(!ranked)for(const entry of plan){
                if(entry.composite&&entry.parts.some(p=>p.c.changed===now))
                    priority=Math.max(priority,entry.complexity);
            }
            ordered.push({action,owner,priority});
        }
        ordered.sort((a,b)=>b.priority-a.priority);
        for(const monitor of ordered){
            const {action,owner,priority}=monitor;
            if(!action.enabled)continue;
            let taken=groups.get(owner);
            if(taken)for(const [c,weight] of taken){
                if(ranked&&priority>=weight)continue;
                const plan=action.plan||(action.plan=pipeline.compile(action));
                if(!plan.some(e=>e.c===c||e.parts?.some(p=>p.c===c)))continue;
                // Consecutive analog events may all belong to the other
                // listener. Keep the last value this action actually saw.
                const skipped=action.skipped||(action.skipped=new Map());
                const previous=skipped.get(c);
                if(previous)previous.change=c.changed;
                else skipped.set(c,{change:c.changed,previous:c.before??pipeline.zero(c.value)});
            }
            action.monitor=monitor;
            try{phases.step(action)}finally{action.monitor=null}
            const entry=monitor.entry;
            if(!entry)continue;
            const weight=ranked?priority:entry.complexity||1;
            if(weight<=(ranked?0:1))continue;
            // A chord's first changed part receives the event even if
            // the chord reads its value from a different control.
            const trigger=entry.c||entry.parts.find(p=>p.c.changed===now)?.c;
            // A timer completing without any associated input event does
            // not consume the next change from the same control.
            if(trigger?.changed===now){
                if(!taken)groups.set(owner,taken=new Map());
                taken.set(trigger,weight);
            }
        }
    }
    function capture(){
        if(events?.deferred){
            samplePointer();
            events.capture();
        }
    }
    function samplePointer(){
        const pos=S.input.point;
        if(width!==S.screen.width){width=S.screen.width;lastPoint=null}
        const nextHeight=width/(S.doc.aspect||1.5);
        if(nextHeight!==height){lastPoint=null;height=nextHeight}
        delta=lastPoint?v2((pos.x-lastPoint.x)*width,(pos.y-lastPoint.y)*height):v2();
        lastPoint=copy(pos);
    }
    function tick(){
        if(events?.processing)throw S.exception('An input update is already running','System.InvalidOperationException');
        firstSample=previousSample!==S.time.frameCount;
        previousSample=S.time.frameCount;
        if(!events){
            steps++;
            if(S.contacts)S.contacts.tick();
        }
        samplePointer();
        if(S.spatial){
            tracked[1]=S.spatial.tracked(1);tracked[2]=S.spatial.tracked(2);
            if(!handsAvailable&&(tracked[1]||tracked[2])){
                handsAvailable=true;
                for(const side of [1,2])deviceEvent(device('XRHandDevice',side),0);
            }
            if(aimHands&&!aimConnected&&[1,2].some(side=>{
                const input=S.spatial.slots[side];
                return input.Tracked&&!input.screenDirect;
            })){
                aimConnected=true;
                for(let side=1;side<=2;side++){
                    const d=device('MetaAimHand',side);
                    if(!aimHands[side])aimHands[side]=d;
                    deviceEvent(d,0);
                }
            }
        }
        if(onScreen)onScreen.tick();
        if(hadMouse!==hasMouse()){
            hadMouse=hasMouse();
            deviceEvent(device('Mouse'),hadMouse?0:1);
        }
        if(hadKeys!==hasKeys()){
            hadKeys=hasKeys();
            deviceEvent(device('Keyboard'),hadKeys?0:1);
        }
        const nextPad=sources.hasGamepad()?device('Gamepad'):null;
        if(lastPad!==nextPad){
            if(lastPad)deviceEvent(lastPad,1);
            lastPad=nextPad;
            if(nextPad)deviceEvent(nextPad,0);
        }
        for(const [d,motor] of vibrating)if(clock()>=motor.renew){
            sendMotors(d,motor.low,motor.high,true);
            motor.renew=clock()+.25;
        }
        sources.tick(width,height,needsGestures);
        users?.tick();
        if(events)events.update(true);
        else step();
    }
    function step(){
        if(rebinding)rebinding.tick();
        for(const k of Object.keys(controls))read(controls[k]);
        if(lastChange===frame()&&(settings.shortcutKeysConsumeInput||settings.shortcutKeysUseActionPriority))shortcuts();
        else for(const a of actions.slice())if(a.enabled&&!touchActions.has(a))phases.step(a);
    }
    // Point and Click are shared actions. The strongest input may belong
    // to a different pointer, even as an actual mouse button is released.
    function unpositioned(a){
        const device=a.activeControl?.device;
        return !!device&&!['mouse','pointer','pen','touchscreen'].includes(device)&&!sources.trackedLayout(device);
    }
    function cursorButton(a){
        if(!a?.enabled)return null;
        const driver=a.activeControl?.device;
        const separate=driver==='touchscreen'||sources.trackedLayout(driver)||unpositioned(a);
        const hand=S.input.source>0&&!a.activeControl?.sourceDevice?.$local&&!sources.hasMouse();
        if(!separate&&!(hand&&['mouse','pointer','pen'].includes(driver)))
            return {held:!!a.pressed,down:a.pressFrame===frame()};
        if(!hand&&a.plan)for(const e of a.plan){
            const c=e.c;
            if(!c||!['mouse','pointer','pen'].includes(c.device)||!sources.available(c))continue;
            if(pipeline.project(e,read(c,a))>=buttonPoint(c))return {held:true,down:c.down===frame()};
        }
        return null;
    }
    function trackedValue(action,side){
        if(!action?.enabled)return null;
        if(!action.plan)action.plan=pipeline.compile(action);
        for(const entry of action.plan){
            let c=entry.c;
            if(!c||c.side&&c.side!==side||!sources.trackedLayout(c.device))continue;
            if(!c.side){
                const handed=side===1?'{LeftHand}':'{RightHand}';
                c=control(c.path.replace('>/', '>'+handed+'/'),action);
            }
            if(!sources.available(c))continue;
            const value=pipeline.project(entry,read(c,action));
            return {control:c,value};
        }
        return null;
    }
    function inputKind(c,value){
        if(c?.$type===controlNS+'IntegerControl')return 'System.Int32';
        if(c?.$type===controlNS+'DoubleControl')return 'System.Double';
        if(c?.$type===controlNS+'TouchPhaseControl')return 'InputSystem.TouchPhase';
        if(c?.$type===controlNS+'TouchControl')return 'InputSystem.LowLevel.TouchState';
        if(value?.isTracked!==undefined)return 'InputSystem.XR.PoseState';
        return typeof value==='number'?'System.Single':value?.w!==undefined?'Quaternion':value?.z!==undefined?'Vector3':value?.x!==undefined?'Vector2':value?.$type;
    }
    function activeKind(action,control,value){
        if(!control)return null;
        const composite=action.driving?.composite;
        return composite?.custom?.h?.value||inputKind(composite?null:control,value);
    }
    function boxedValue(action,phase,value,control){
        if(phase!==2&&phase!==3||!control)return null;
        const user=action.driving?.composite?.custom;
        if(user?.h?.ReadValueAsObject!=null){
            const boxed=S.run(user.h.ReadValueAsObject,[user.x,action.driving.address]);
            if(!boxed||!action.driving.pipe.length)return boxed;
            const processed=pipeline.project(action.driving,boxed.value);
            return S.boxes.wrap(S.boxes.name(boxed),processed);
        }
        return S.boxes.wrap(activeKind(action,control,value),value);
    }
    function typed(value,generic){
        if(generic==='Vector2')return value&&value.x!==undefined?v2(value.x,value.y):v2();
        if(generic==='Vector3')return value&&value.x!==undefined?v(value.x,value.y,value.z):v();
        if(generic==='Quaternion')return value&&value.w!==undefined?copy(value):q(0,0,0,0);
        return copy(value);
    }
    // Unity's optimized control flag is a managed performance hint. Track
    // requested flag values locally. The Lens input source remains native.
    function hardware(){
        const all=[device('Touchscreen')];
        if(sources.hasGamepad())all.push(device('Gamepad'));
        if(hasKeys())all.push(device('Keyboard'));
        if(hasMouse())all.push(device('Mouse'));
        if(S.spatial)all.push(device('XRHMD'));
        if(handsAvailable)all.push(device('XRHandDevice',1),device('XRHandDevice',2));
        if(aimConnected)all.push(device('MetaAimHand',1),device('MetaAimHand',2));
        return all;
    }
    function actionControls(x){
        // A hand may drive an unbound submit/click through compatibility
        // input. That does not install a keyboard, mouse or gamepad.
        const seen=new Set();
        for(const b of x.bindings){
            if(!b.path||bindings&&!bindings.accepts(x,b))continue;
            for(const path of pipeline.expand(b.path,x)){
                const c=control(path,x);
                if(!sources.available(c))continue;
                if(!c.sourceDevice&&(c.device==='gamepad'&&!sources.hasGamepad()||
                    c.device==='mouse'&&!hasMouse()||c.device==='keyboard'&&!hasKeys()))continue;
                seen.add(c);
            }
        }
        return Array.from(seen);
    }
    // A callvirt instruction for a control can target Object.ToString.
    // The same override also applies inside Format, Concat and boxed values.
    function inputText(x,type=x?.$type){
        if(!x)return;
        if(x.$device||x.device&&x.path&&(type==='InputSystem.InputControl'||type?.startsWith(controlNS))){
            if(paths){
                const label=paths.call('InputSystem.InputControl','ToString',x,[]);
                if(label!==paths.pass)return label;
            }
            const c=sources.describe(x);
            return (c.layout||type?.slice(controlNS.length).replace(/Control$/,'')||'')+':'+c.path;
        }
        switch(type){
            case 'InputSystem.InputActionAsset':
                return (x.name||'')+' (UnityEngine.InputSystem.InputActionAsset)';
            case 'InputSystem.InputActionMap':
                return x.asset?inputText(x.asset)+':'+(x.name||''):x.name||'<Unnamed Action Map>';
            case 'InputSystem.InputActionReference':{
                const a=referenced(x);
                if(!a)return (x.name||'')+' (UnityEngine.InputSystem.InputActionReference)';
                return (a.map?.asset?(a.map.asset.name||'')+':':'')+(a.map?(a.map.name||'')+'/'+(a.name||''):a.guid||'');
            }
            case 'InputSystem.InputAction':{
                const label=x.name==null?'<Unnamed>':(x.map?.name?x.map.name+'/':'')+x.name;
                const active=actionControls(x);
                if(!active.length)return label;
                return label+'['+active.map(c=>call('InputSystem.InputControl','get_path',c,[])).join(',')+']';
            }
            case 'InputSystem.InputBinding':
                return (x.action?x.action+':':'')+(x.overridePath??x.path??'')+(x.groups?'['+x.groups+']':'');
            case 'InputSystem.Users.InputUser':
            case 'InputSystem.InputControlScheme':
            case 'InputSystem.InputControlScheme+DeviceRequirement':
                if(users)return users.call(type,'ToString',x,[]);
        }
    }
    let remote;
    function remoting(){
        const ctor=S.doc.types?.$inputRemote;
        if(ctor==null)return null;
        if(!remote){
            const manager={$type:'InputSystem.InputManager',m_Layouts:{
                $type:'InputSystem.Layouts.InputControlLayout+Collection',$struct:true,
                get layoutBuilders(){return registry.generated()}
            }};
            remote=S.make('InputSystem.InputRemoting',ctor,[manager,0]);
        }
        return remote;
    }
    // Keep an InputManager instance and the static InputSystem API on the
    // same device set, subscriptions, layout registry and ordered event queue.
    function managerCall(name,args){
        const [a,b,c]=args;
        switch(name){
            case 'add_onEvent':case 'remove_onEvent':return events.listen(a,name[0]==='a');
            case 'TryGetDeviceById':name='GetDeviceById';break;
            case 'TryLoadControlLayout':name='LoadLayout';args=[a?.text??a];break;
            case 'RegisterControlLayout':name=c?'RegisterLayoutOverride':'RegisterLayout';args=[a,b];break;
            case 'AddDevice':args=[a?.text??a,b];break;
        }
        return call('InputSystem.InputSystem',name,null,args);
    }
    function call(type,name,x,args,generic,target,param){
        if(name==='get_remoting'&&type==='InputSystem.InputSystem')return remoting();
        if(type==='InputSystem.InputManager')return managerCall(name,args);
        if(registry){
            const result=registry.call(type,name,x,args,generic,target,param);
            if(result!==registry.pass)return result;
        }
        if(name==='ToString'){
            const label=inputText(x,x?.$type||type);
            if(label!==undefined)return label;
        }
        if(events){
            const result=events.call(type,name,x,args,generic,target,param);
            if(result!==events.pass)return result;
        }
        if(paths){
            const result=paths.call(type,name,x,args,generic,target,param);
            if(result!==paths.pass)return result;
        }
        if(interactions&&(type==='InputSystem.InputInteractionContext'||type==='InputSystem.InputSystem'&&
            (name==='RegisterInteraction'||name==='TryGetInteraction'||name==='ListInteractions')))
            return interactions.call(name,x,args,generic,activeKind);
        if(composites&&(type.startsWith('InputSystem.InputBindingComposite')||
            type==='InputSystem.Utilities.Vector2MagnitudeComparer'||type==='InputSystem.Utilities.Vector3MagnitudeComparer'||
            type==='InputSystem.InputSystem'&&(name==='TryGetBindingComposite'||name==='RegisterBindingComposite')))
            return composites.call(type,name,x,args,generic,bindings,target);
        if(type==='InputSystem.Utilities.PrimitiveValue')return inputValues.call(name,x,args,generic,target,param);
        const [a,b,c]=args;
        const k=name.slice(4);
        if(type==='InputSystem.InputDevice'&&name==='get_deviceId')return x.deviceId;
        if(type==='InputSystem.LowLevel.InputEventPtr'){
            const e=x?.event;
            if(name==='get_valid')return +!!e?.valid;
            if(!e?.valid)throw S.exception('Input event has expired.','System.InvalidOperationException');
            if(name==='get_handled')return +e.handled;
            if(name==='set_handled'){e.handled=!!a;return}
            if(name==='get_id'||name==='get_deviceId'||name==='get_time')return e[k];
        }
        if(type==='InputSystem.Pen'){
            // Pen.isSupported queries native hardware independently of virtual devices.
            if(name==='get_isSupported')return 0;
            if(name==='get_current')return null; // no event devices in this build
            if(name==='get_Item'){
                const label=['tip','eraser','barrel1','barrel2','inRange','barrel3','barrel4'][a];
                if(!label)throw S.exception('Unknown pen button','System.ComponentModel.InvalidEnumArgumentException');
                return control(x.path+'/'+label);
            }
            if(name.endsWith('BarrelButton')){
                const ix=['first','second','third','fourth'].indexOf(k.slice(0,-12));
                if(ix!==-1)return control(x.path+'/barrel'+(ix+1));
            }
        }
        if(layouts?.isPad(type)){
            if(name==='get_current'){
                const current=events?.call('InputSystem.Gamepad','get_current',null,[]);
                if(current&&layouts.padMatches(current,type))return current;
                if(events)return events.devices().filter(d=>layouts.padMatches(d,type)).pop()||null;
                return sources.hasGamepad()&&layouts.padMatches(device('Gamepad'),type)?device('Gamepad'):null;
            }
            if(name==='SetLightBarColor'){
                // The built-in Lens adapter has no light-bar output (PS370).
                if(S.adapter.lightBar&&!x?.disabled){
                    if(x?.controllerId!=null&&(!x.$local||x.added))S.adapter.lightBar(M.copy(a),x.controllerId);
                    else if(!x?.$local)S.adapter.lightBar(M.copy(a));
                }
                return;
            }
            if(layouts.button(k))return control(x.path+'/'+layouts.button(k));
        }
        if(type.startsWith('InputSystem.OnScreen.'))return onScreen.call(name,x,a);
        if(type==='InputSystem.Gamepad'||type==='InputSystem.Haptics.IDualMotorRumble'||type==='InputSystem.Haptics.IHaptics'){
            if(name==='SetMotorSpeeds'||name==='ResetHaptics'||name==='PauseHaptics'||name==='ResumeHaptics')
                return haptics(x,name,a,b);
        }
        if(type.startsWith('InputSystem.EnhancedTouch.')||type==='InputSystem.LowLevel.TouchState'||
            type==='InputSystem.Touchscreen'&&name!=='get_current'||
            type==='InputSystem.Controls.TouchControl'&&name==='get_isInProgress')
            return contacts(x?.$device?x:x?.sourceDevice).call(type,name,x,args);
        if(type==='InputSystem.InputProcessor'||type==='InputSystem.InputProcessor`1'||
            type==='InputSystem.InputSystem'&&(name==='RegisterProcessor'||name==='TryGetProcessor'||name==='ListProcessors'))
            return processors.call(name,x,args,generic);
        if(type==='InputSystem.InputSystem'){
            if(name==='PauseHaptics'||name==='ResumeHaptics'||name==='ResetHaptics'){
                const all=events?events.devices():hardware();
                for(const d of all)if(d.device==='gamepad')haptics(d,name);
                return;
            }
            if(name==='IsFirstLayoutBasedOnSecond'||name==='GetNameOfBaseLayout'||name==='ListLayouts'||name==='ListLayoutsBasedOn')
                return layouts.call(name,args);
            if(name==='get_actions')return project;
            if(name==='add_onSettingsChange'||name==='remove_onSettingsChange'){
                settingsChange=S.combine(settingsChange,a,name.startsWith('remove_'));return;
            }
            if(name==='add_onActionChange'||name==='remove_onActionChange'){
                actionChange=S.combine(actionChange,a,name.startsWith('remove_'));return;
            }
            if(name==='FindControl'){
                if(!a||typeof a!=='string')return null;
                const match=control(a);
                return match.name&&sources.available(match)?match:null;
            }
            if(name==='DisableAllEnabledActions'){
                const owners=new Set(actions.filter(a=>a.enabled).map(a=>a.map||a));
                for(const owner of owners)enable(owner,false);
                return;
            }
            if(name==='ListEnabledActions'){
                const list=actions.filter(x=>x.enabled);
                if(!args.length)return list;
                if(!a)throw S.exception('Pass a list of enabled actions');
                for(const item of list)a.push(item);
                if(list.length)a.$version=(a.$version||0)+1;
                return list.length;
            }
            if(name==='get_settings')return settings;
            if(name==='GetDevice'){
                const kind=generic?.replace(/^InputSystem\./,'');
                if(kind==='Pointer'||kind==='Touchscreen'||kind==='InputDevice')return device('Touchscreen');
                if(kind==='Keyboard')return hasKeys()?device('Keyboard'):null;
                if(kind==='Mouse')return hasMouse()?device('Mouse'):null;
                if(kind==='Gamepad')return sources.hasGamepad()?device('Gamepad'):null;
                if(layouts?.isPad(generic))return sources.hasGamepad()&&layouts.padMatches(device('Gamepad'),generic)?device('Gamepad'):null;
                if(kind==='XR.XRHMD')return S.spatial?device('XRHMD'):null;
                if(generic==='XR.Hands.XRHandDevice')return handsAvailable?device('XRHandDevice',1):null;
                if(generic==='XR.Hands.MetaAimHand')return aimConnected?device('MetaAimHand',1):null;
                return null;
            }
            if(name==='get_devices')return events?events.devices():hardware();
            deviceChange=S.combine(deviceChange,a,name.startsWith('remove_'));return;
        }
        if((type==='InputSystem.InputActionMap'||type==='InputSystem.InputActionAsset')&&
           (name==='FromJson'||name==='LoadFromJson'||name==='ToJson'))return actionJson.call(type,name,x,a);
        if(type==='InputSystem.InputActionMap'&&name==='.ctor')return setup.map(a);
        if(users&&(type.startsWith('InputSystem.Users.InputUser')||type==='InputSystem.InputControlList`1'||
            type.startsWith('InputSystem.InputControlScheme'))){
            const result=users.call(type,name,x,args);
            if(name==='.ctor'&&target?.$ref)S.write(target,result);
            return result;
        }
        if(type.startsWith('InputSystem.InputControlScheme'))return bindings.scheme(name,x,args);
        if(type.startsWith('InputSystem.InputActionSetupExtensions')&&setup)
            return setup.call(type,name,x,generic&&name==='WithProcessor'?[processors.find(generic)]:
                generic&&name==='WithInteraction'?[interactions.find(generic)]:args);
        if(type==='InputSystem.InputActionRebindingExtensions'&&(name==='ApplyParameterOverride'||name==='GetParameterValue'))
            return parameters.call(name,args,generic);
        if(type.startsWith('InputSystem.InputActionRebindingExtensions'))return rebinding.call(type,name,x,args,generic);
        if(type==='InputSystem.InputBindingComposite')return bindings.expectedLayout(a,b);
        if(type==='InputSystem.InputBinding')return bindings.call(name,x,args,target);
        if(type==='InputSystem.LowLevel.IMECompositionString'){
            const text=x?.text||'';
            if(name==='.ctor'){
                const result={$type:type,$struct:true,text:a||''};
                if(target?.$ref)S.write(target,result);
                return result;
            }
            if(name==='get_Count')return text.length;
            if(name==='get_Item'){
                if(!Number.isInteger(a)||a<0||a>=text.length)
                    throw S.exception('Composition index out of range','System.ArgumentOutOfRangeException');
                return text.charCodeAt(a);
            }
            if(name==='ToString')return text;
            if(name==='GetEnumerator')return S.collections.call(type,name,x,[]);
        }
        if(type==='InputSystem.LowLevel.ITextInputReceiver'||type==='InputSystem.Keyboard'){
            if(name==='get_keyboardLayout')return null;
            if(name==='get_allKeys'||name==='FindKeyOnCurrentKeyboardLayout'){
                const list=keyList();
                if(name==='get_allKeys')return list;
                return a?list.find(item=>lower(sources.describe(item).display)===lower(a))||null:null;
            }
            if(name==='SetIMEEnabled'||name==='SetIMECursorPosition'||name==='OnIMECompositionChanged'||name==='OnTextInput'||
                /^(add|remove)_on(IMECompositionChange|TextInput)$/.test(name))
                return S.softInput.receive(name,a);
        }
        if(type==='InputSystem.Controls.KeyControl'&&name==='get_keyCode'){
            if(!keyCodes)keyList();
            return keyCodes[x.name]||0;
        }
        if(type==='InputSystem.Keyboard'&&name==='get_Item'){
            const key=S.doc.keyNames?.[a];
            if(!key||a<=0)throw S.exception('Invalid keyboard key','System.ArgumentOutOfRangeException');
            return control((x?.path||'<Keyboard>')+'/'+keyName(key));
        }
        if(type==='InputSystem.Gamepad'&&name==='get_all')return sources.hasGamepad()?[device('Gamepad')]:[];
        if(type==='InputSystem.InputControlExtensions'){
            if(!a)throw S.exception('A control is required.','System.ArgumentNullException');
            S.panel?.observe(a);
            const value=read(a);
            if(name==='ReadValueAsObject')return S.boxes.wrap(inputKind(a,value),value);
            const size=magnitude(value);
            if(name==='IsPressed')return +(size>=(b||buttonPoint(a)));
            return +(b>0?size>=b:size>0);
        }
        if(type==='InputSystem.Utilities.ReadOnlyArrayExtensions'){
            const index=a.findIndex(v=>name==='Contains'?(v===b||
                (v?.$type==='InputSystem.InputBinding'?bindings.equals(v,b):S.collections?.equal(v,b))):v===b);
            return name==='IndexOfReference'?index:+(index!==-1);
        }
        if(type==='InputSystem.Utilities.ReadOnlyArray`1'){
            if(name==='.ctor'||name==='op_Implicit'){
                const list=a||[],start=b??0,length=c??list.length;
                if(start<0||length<0||start+length>list.length)throw S.exception('ReadOnlyArray range.','System.ArgumentOutOfRangeException');
                const result=start===0&&length===list.length?list:list.slice(start,start+length);
                if(target?.$ref)S.write(target,result);
                return result;
            }
            if(!x)x=[];
            if(name==='IndexOf'){
                if(a==null)throw S.exception('A predicate is required.','System.ArgumentNullException');
                return x.findIndex(v=>!!S.broadcast(a,[copy(v)]));
            }
            if(name==='get_Count')return x.length;
            if(name==='get_Item')return copy(S.at(x,a));
            if(name==='ToArray')return x.map(copy);
            return {$enumerator:true,values:x,index:-1,version:x.$version||0};
        }
        if(type==='InputSystem.Utilities.ReadOnlyArray`1+Enumerator'){
            if(name==='MoveNext')return +(++x.index<x.values.length);
            if(name==='get_Current')return copy(S.at(x.values,x.index));
            if(name==='Reset')x.index=-1;
            return;
        }
        if(name==='get_valueType'){
            if(type.endsWith('CallbackContext'))return activeKind(x.action,x.control,x.value);
            return inputKind(x,read(x));
        }
        if(name==='get_displayName'||name==='get_shortDisplayName'){
            const info=sources.describe(x);
            return name==='get_displayName'?info.display:info.short;
        }
        if(name==='get_layout'){
            if(x.layout)return x.layout;
            const layout=sources.describe(x).layout||layoutOf(x.device,x.name);
            if(layout)return layout==='DpadControl+DpadAxis'?'Axis':layout;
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
                const old=settings[k];
                if(k==='updateMode'&&a!==1&&a!==2&&a!==3)
                    throw S.exception('Unknown input update mode','System.ArgumentOutOfRangeException');
                if(k==='locationAccuracy'||k==='locationDistanceThreshold')settings[k]=Number.isFinite(a)?Math.max(0,a):0;
                else if(k==='compensateForScreenOrientation'){
                    settings[k]=!!a;
                    if(settings[k]!==old)for(const c of Object.values(controls))c.stamp=-1;
                }else if(k==='shortcutKeysConsumeInput'||k==='shortcutKeysUseActionPriority')settings[k]=!!a;
                else if(Number.isFinite(a))settings[k]=k==='defaultButtonPressPoint'?Math.max(.0001,a):a;
                if(settings[k]!==old&&settingsChange)S.broadcast(settingsChange,[]);
                return;
            }
            const flag=String(a).toUpperCase();
            if(name==='SetInternalFeatureFlag'){
                settings.flags[flag]=!!b;
                if(settingsChange)S.broadcast(settingsChange,[]);
                return;
            }
            if(name==='IsFeatureEnabled')return +!!settings.flags[flag];
        }
        if(type==='InputSystem.XR.XRController'&&(name==='get_leftHand'||name==='get_rightHand')){
            const usage=name==='get_leftHand'?'LeftHand':'RightHand';
            return paths?paths.call('InputSystem.InputSystem','GetDevice',null,[usage],type):null;
        }
        if(type==='XR.Hands.MetaAimHand'){
            if(name==='get_handedness')return x.m_Handedness??0;
            if(aimHands&&(k==='left'||k==='right')){
                const side=k==='left'?1:2;
                if(name.startsWith('set_')){aimHands[side]=a;return}
                return aimHands[side];
            }
        }
        if(type==='XR.Hands.XRHandDevice'&&(!x||name==='get_leftHand'||name==='get_rightHand'))
            return handsAvailable?device('XRHandDevice',name==='get_leftHand'?1:2):null;
        if(type==='InputSystem.InputActionReference'||type==='InputSystem.InputActionProperty'){
            if(name==='.ctor')return {type:'property',action:a&&a.type==='reference'?a.action:a,reference:a&&a.type==='reference'?a:null};
            if(name==='op_Implicit')return referenced(a);
            if(name==='Create')return setReference({$type:type,$asset:true,$clone:true,type:'reference'},a);
            if(name==='Set'){
                if(args.length===1){setReference(x,a);return}
                if(!a||a.$dead||!b||!c)throw S.exception('Specify an asset, map and action','System.ArgumentNullException');
                setReference(x,find(findMap(a,b,true),c,true));return;
            }
            if(name==='get_asset')return x.action?.map?.asset||x.owner||null;
            if(name==='ToInputAction'||name==='get_action')
                return type==='InputSystem.InputActionReference'?referenced(x):x.reference?referenced(x.reference):x.action||null;
            return x[k]||null;
        }
        if(type==='InputSystem.InputAction+CallbackContext'){
            if(name==='ReadValueAsObject')return boxedValue(x.action,x.phase,x.value,x.control);
            if(name==='get_valueSizeInBytes'){
                if(!x.control)return 0;
                const kind=activeKind(x.action,x.control,x.value);
                return x.action.driving?.composite?.custom?.h?.size||
                    (kind==='Vector2'||kind==='System.Double'?8:kind==='Vector3'?12:kind==='Quaternion'?16:
                     kind==='InputSystem.LowLevel.TouchState'?56:kind==='InputSystem.XR.PoseState'?60:4);
            }
            if(name==='ReadValueAsButton')return +(magnitude(x.value)>=settings.defaultButtonPressPoint);
            if(name.startsWith('ReadValue'))return typed(x.value,generic);
            if(name==='get_started')return +(x.phase===2);
            if(name==='get_performed')return +(x.phase===3);
            if(name==='get_canceled')return +(x.phase===4);
            return x[k];
        }
        if(type==='InputSystem.InputActionSetupExtensions'){
            if(name==='Rename'){
                if(a.name===b)return;
                if(!b||a.map?.actions.some(item=>lower(item.name)===lower(b)))
                    throw S.exception('Use a unique action name.');
                for(const binding of a.bindings)if(lower(binding.action)===lower(a.name))binding.action=b;
                a.name=b;profileCache=null;return;
            }
            if(typeof b!=='string')throw Error('Use a string binding or composite');
            profileCache=null;
            const binding=name==='AddBinding'?{path:b}:{composite:b};
            binding.interaction=c;binding.processors=args[3];
            binding.action=a.name;
            if(bindings)binding.id=bindings.id();
            if(name==='AddBinding'&&args[4])binding.groups=args[4];
            a.bindings.push(binding);a.plan=null;if(a.map)a.map.handChannels=null;
            return {action:a,binding};
        }
        if(type==='InputSystem.InputActionSetupExtensions+CompositeSyntax'){
            const list=x.action.bindings;
            let index=list.indexOf(x.binding)+1;
            while(list[index]?.part)index++;
            list.splice(index,0,{id:bindings?.id(),action:x.action.name,part:a,path:b,groups:c,processors:args[3]});
            profileCache=null;x.action.plan=null;if(x.action.map)x.action.map.handChannels=null;
            return x;
        }
        if(type==='InputSystem.InputActionSetupExtensions+BindingSyntax'){
            const key=name.startsWith('WithInteraction')?'interaction':'processors';
            x.binding[key]=[x.binding[key],generic?(key==='interaction'?interactions:processors).find(generic):a].filter(Boolean).join(',');
            x.action.plan=null;
            return x;
        }
        if(type==='InputSystem.InputValue'){
            if(!x.context)throw S.exception('Read InputValue during the PlayerInput message.');
            if(name==='get_isPressed')return +(magnitude(x.context.value)>=settings.defaultButtonPressPoint);
            if(name==='Get')return typed(x.context.value,generic);
        }
        if(type==='InputSystem.PlayerInputManager')return players.manager.call(x,name,args);
        if(type.startsWith('InputSystem.PlayerInputManager+'))return players.eventCall(type,name,x,args);
        if(type.startsWith('InputSystem.PlayerInput+'))return players.eventCall(type,name,x,args);
        if(type==='InputSystem.PlayerInput'){
            if(users&&(!x||name==='get_user'||name==='get_playerIndex'||name==='get_hasMissingRequiredDevices'||
                name==='get_devices'||name==='GetDevice'||name==='get_splitScreenIndex'||name==='set_actions'||name==='SwitchCurrentControlScheme'||name.endsWith('neverAutoSwitchControlSchemes')||
                /_on(DeviceLost|DeviceRegained|ControlsChanged)$/.test(name)))return users.player(x,name,args,generic);
            if(players)return players.call(x,name,args,generic);
            if(name==='get_actions')return x.asset;
            if(name==='get_currentActionMap')return x.current;
            if(name==='get_defaultActionMap'||name==='get_currentControlScheme')return x[k];
            if(name==='set_defaultActionMap'){x.defaultActionMap=a;return}
            if(name==='get_inputIsActive')return +!!(x.$enabled&&x.inputIsActive&&S.active(x.$node));
            if(name==='SwitchCurrentActionMap'){
                const map=findMap(x.asset,a,true);
                enable(x.current,false);x.current=map;
                enable(map,true);return;
            }
            if(name==='ActivateInput'||name==='DeactivateInput'){x.inputIsActive=name==='ActivateInput';enable(x.current,x.inputIsActive);return}
        }
        if(name==='.ctor'&&type==='InputSystem.InputAction'){
            return create({name:a,type:'action',guid:bindings?.id(),kind:b||0,interaction:c?null:args[3],processors:c?null:args[4],expected:args[5],
                bindings:c?[{path:c,id:bindings?.id(),action:a,interaction:args[3],processors:args[4]}]:[]});
        }
        if(name==='get_current'){
            if(type==='InputSystem.Pointer')return device(sources.hasMouse()?'Mouse':'Touchscreen');
            if(type==='InputSystem.Gamepad'&&!sources.hasGamepad()||
                type==='InputSystem.Keyboard'&&!hasKeys()||
                type==='InputSystem.Mouse'&&!hasMouse())return null;
            return device(type.slice(12));
        }
        if(name==='get_name')return x.device==='touchscreen'&&!x.layout?x.path.split('/').pop():x.device?sources.describe(x).name:x.name;
        if(name==='get_path')return sources.describe(x).path;
        if(name==='get_device')return x.layout?x:device(x.deviceLayout||x.device,x.side);
        if(name==='get_parent'){
            if(x.layout)return null;
            const path=x.path.slice(0,x.path.lastIndexOf('/'));
            return path.includes('/')?control(path):device(x.deviceLayout||x.device,x.side);
        }
        if(x&&x.path){
            if(x.device==='keyboard'&&!x.$device&&
               (name==='ReadValue'||name==='get_value'||name==='ReadValueAsObject'||name==='ReadUnprocessedValue'||
                name==='get_isPressed'||name==='get_wasPressedThisFrame'||name==='get_wasReleasedThisFrame'))
                S.panel?.observe(x);
            if(name==='ReadUnprocessedValue'){read(x);return copy(x.unprocessed)}
            if(name==='EvaluateMagnitude'||name==='get_magnitude'){
                const supported=['AxisControl','Vector2Control','Vector3Control'].some(base=>
                    x.$type===controlNS+base||controlMatches(x,controlNS+base));
                return supported?magnitude(read(x)):-1;
            }
            if(name==='ReadValueAsObject'){
                const value=read(x);
                return S.boxes?S.boxes.wrap(inputKind(x,value),value):copy(value);
            }
            if(name==='get_value'||name==='ReadValue')return read(x);
            if(name==='get_pressPointOrDefault')return buttonPoint(x);
            if(name==='IsValueConsideredPressed')return +(a>=buttonPoint(x));
            if(name==='get_isPressed')return +(read(x)>=buttonPoint(x));
            if(name==='get_wasPressedThisFrame'){read(x);return +(x.down===frame())}
            if(name==='get_wasReleasedThisFrame'){read(x);return +(x.up===frame())}
            if(name.startsWith('get_')){
                let label=k.endsWith('Key')&&k!=='anyKey'?k.slice(0,-3):k;
                if(x.device==='keyboard'&&k!=='imeSelected')label=keyName(label);
                if(x.device==='gamepad'){
                    if(k==='startButton'||k==='selectButton')label=k.slice(0,-6);
                    if(k==='leftStickButton'||k==='rightStickButton')label=k.slice(0,-6)+'Press';
                }
                return control(x.path+'/'+label);
            }
        }
        if(name==='FindAction'||name==='get_Item')return find(x,a,b,name==='get_Item');
        if(name==='FindActionMap')return findMap(x,a,b);
        if(name==='Enable'||name==='Disable'){enable(x,name==='Enable');return}
        if(name==='Clone')return setup.clone(x);
        if(name==='Reset'){
            phases.cancel(x);
            x.pressFrame=x.releaseFrame=x.performedFrame=x.completedFrame=-1;
            x.pressDynamic=x.releaseDynamic=x.performedDynamic=x.completedDynamic=-2;
            x.skipped=null;
            if(x.enabled)pipeline.arm(x,true);
            return;
        }
        if(name==='Dispose')return dispose(x);
        if(name.startsWith('add_')||name.startsWith('remove_')){
            const key=name.split('_')[1];
            x[key]=S.combine(x[key],a,name.startsWith('remove_'));return;
        }
        switch(name){
            case 'get_enabled':return +enabled(x);
            case 'get_asset':return x.asset||null;
            case 'get_actionMaps':return x.maps.slice();
            case 'get_devices':return bindings.devices(x)?.slice()??null;
            case 'set_devices':return bindings.setDevices(x,a);
            case 'get_bindingMask':return copy(x.mask||null);
            case 'set_bindingMask':bindings.mask(x,a);return;
            case 'get_controlSchemes':return bindings.schemes(x);
            case 'FindControlSchemeIndex':case 'FindControlScheme':
                if(a==null)throw S.exception('Control scheme name is required.','System.ArgumentNullException');
                if(name==='FindControlScheme')return bindings.schemes(x).find(item=>lower(item.name)===lower(a))||null;
                return (x.schemes||[]).findIndex(item=>lower(item.name)===lower(a));
            case 'IsUsableWithDevice':return +bindings.usable(x,a);
            case 'GetEnumerator':return {$enumerator:true,values:x.maps?x.maps.flatMap(m=>m.actions):x.actions.slice(),index:-1,version:0};
            case 'get_actions':return x.actions.slice();
            case 'get_bindings':return x.bindings?x.bindings.map(bindings.view):bindings.entries(x,true).map(({binding})=>bindings.view(binding));
            case 'FindBinding':{
                const match=bindings.entries(x).find(r=>bindings.matches(a,bindings.view(r.binding)));
                S.write(b,match?.action||null);
                return match?.index??-1;
            }
            case 'get_id':if(x.noId)x.noId=false;return S.guids.value(x.guid);
            case 'GetControlMagnitude':return x.controlMagnitude||0;
            case 'get_Priority':return x.priority||0;
            case 'set_Priority':x.priority=Math.max(0,Math.min(65535,a|0));return;
            case 'get_wantsInitialStateCheck':return +!!x.wantsInitialStateCheck;
            case 'set_wantsInitialStateCheck':x.wantsInitialStateCheck=x.kind===0||!!a;return;
            case 'Contains':return +(!!a&&(x.maps?x.maps.includes(a.map):x.actions.includes(a)));
            case 'get_type':return x.kind;
            case 'get_phase':return x.phase;
            case 'get_actionMap':return x.map||null;
            case 'get_processors':return x.processors||null;
            case 'get_interactions':return x.interaction||null;
            case 'get_expectedControlType':return x.expected||null;
            case 'get_controls':resolveOwner(x);return actionControls(x);
            case 'GetTimeoutCompletionPercentage':return x.driving?.managed?interactions.progress(x):x.timeout?clamp((clock()-x.timeout.start)/x.timeout.duration):+(x.phase===3);
            case 'get_activeControl':return x.activeControl;
            case 'get_inProgress':case 'IsInProgress':return +(x.phase===2||x.phase===3);
            case 'IsPressed':return +x.pressed;
            case 'WasPressedThisDynamicUpdate':return +(!x.eventSuppressed&&x.pressDynamic===dynamicFrame());
            case 'WasPressedThisFrame':return +(!x.eventSuppressed&&x.pressFrame===frame());
            case 'WasReleasedThisDynamicUpdate':return +(!x.eventSuppressed&&x.releaseDynamic===dynamicFrame());
            case 'WasReleasedThisFrame':return +(!x.eventSuppressed&&x.releaseFrame===frame());
            case 'WasCompletedThisDynamicUpdate':return +(!x.eventSuppressed&&x.completedDynamic===dynamicFrame());
            case 'WasCompletedThisFrame':return +(!x.eventSuppressed&&x.completedFrame===frame());
            case 'WasPerformedThisDynamicUpdate':return +(!x.eventSuppressed&&x.performedDynamic===dynamicFrame());
            case 'WasPerformedThisFrame':case 'get_triggered':return +(!x.eventSuppressed&&x.performedFrame===frame());
            case 'get_activeValueType':return activeKind(x,x.activeControl,x.value);
            case 'ReadValueAsObject':return boxedValue(x,x.phase,x.value,x.activeControl);
            case 'ReadValue':return typed(x.value,generic);
        }
        throw Error('Unsupported Input System operation '+type+'.'+name);
    }
    function suspend(){
        if(rebinding)rebinding.suspend();
        motors.clear();
        for(const d of vibrating.keys())stopMotors(d);
        if(onScreen)onScreen.suspend();
        events?.suspend();sources.suspend();lastPoint=null;
        for(const c of Object.values(controls)){c.stamp=null;c.pressed=false;c.up=c.down=-1}
        for(const a of actions.slice()){
            if(!a.enabled)continue;
            // Device-specific suspension already canceled foreground
            // software controls. Background-capable ones can stay held.
            if(a.activeControl?.sourceDevice?.$local&&!a.activeControl.sourceDevice.disabled)continue;
            phases.cancel(a);
        }
    }
    if(project)enable(project,true);
    return {inputText,events,referenced,frame,disposable,release,trackedValue,cursorButton,unpositioned,settings,entries:a=>a.plan||(a.plan=pipeline.compile(a)),project:pipeline.project,
        capture,tick,at,addPlayer,matches,layouts,padLayout,onScreen,bindings,players,setup,dispose,participant,activate:active,attach,call,profile,suspend,contactChange:touchActions.changed,gaze:sources.gaze,setController:sources.setController,
        controller:S.doc.gameControllers?events?.controller:null,controllerSettings:S.doc.gameControllers,
        setGamepad:sources.setGamepad,setKeys:sources.setKeys,setMouse:sources.setMouse,setGaze:sources.setGaze};
}
