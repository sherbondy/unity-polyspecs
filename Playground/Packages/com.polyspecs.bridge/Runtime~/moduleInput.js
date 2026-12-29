// Resolve UI input through the same actions, overrides and device filters
// as gameplay. Several modules may share a map. Track the enable owner so
// removing the last reference doesn't turn off an action owned by a script.
function polyModuleInput(M,S,slots){
    const type='InputSystem.UI.InputSystemUIInputModule',base='EventSystems.EventSystem';
    const names=["point","leftClick","rightClick","middleClick","move","submit","cancel","scrollWheel","trackedDevicePosition","trackedDeviceOrientation"];
    const counts=new WeakMap();
    const defaults={moveRepeatDelay:.5,moveRepeatRate:.1,deselectOnBackgroundClick:true,
        pointerBehavior:0,cursorLockBehavior:0,scrollDeltaPerTick:6,trackedDeviceDragThresholdMultiplier:2};
    const keyOf=name=>({move:'Navigate',leftClick:'Click'}[name]||name);
    const action=(m,key)=>m?.[key]?.action||null;
    const ref=a=>a?{$type:'InputSystem.InputActionReference',$asset:true,type:'reference',action:a}:null;
    const actions=()=>S.actions;
    const mapOf=(asset,map,name)=>asset?.maps?.find(m=>m.name.toLowerCase()===map.toLowerCase())
        ?.actions.find(a=>a.name.toLowerCase()===name.toLowerCase());
    function track(a,enable){
        if(!a)return;
        let record=counts.get(a);
        if(enable){
            if(!record)counts.set(a,record={ours:!a.enabled,n:0});
            record.n++;
            actions().call('InputSystem.InputAction','Enable',a,[]);
        }else if(record&&--record.n===0){
            counts.delete(a);
            if(record.ours)actions().call('InputSystem.InputAction','Disable',a,[]);
        }
    }
    function replace(m,key,r){
        const a=action(m,key),next=r?.action;
        if(a!==next&&m.listening)track(a,false);
        m[key]=r;
        if(a!==next&&m.listening)track(next,true);
        if(key==='move'&&a!==next)m.repeats=0;
    }
    function assign(m,asset,reset){
        if(!reset&&m.actionsAsset===asset)return;
        m.actionsAsset=asset;
        for(const key of names){
            const old=action(m,key);
            const a=reset?mapOf(asset,'UI',keyOf(key)):
                old?.map&&mapOf(asset,old.map.name,old.name);
            replace(m,key,ref(a));
        }
    }
    function install(m){
        const asset=actions().at(S.doc.defaultUIAsset);
        if(!asset)throw S.exception('Default UI actions were not exported','System.InvalidOperationException');
        assign(m,asset,true);
    }
    function listen(m,enabled){
        if(!m||!!m.listening===enabled)return;
        if(enabled&&!m.actionsAsset&&!names.some(k=>k!=='move'&&action(m,k)))install(m);
        m.repeats=0;
        m.listening=enabled;
        m.previousPointers=null;m.lastPointer=null;m.buttonOwners=null;m.touchPool=null;
        for(const key of names)track(action(m,key),enabled);
        const sys=m.eventSystem;
        if(enabled&&!sys.currentInputModule){sys.currentInputModule=m;sys.started=false}
        if(!enabled&&sys.currentInputModule===m)sys.currentInputModule=null;
    }
    function active(n){
        const m=n.uiModule;
        if(m?.hydrated)listen(m,!!(S.active(n)&&m.$enabled));
    }
    function hydrate(n,map){
        const m=n.uiModule;
        if(!m||m.hydrated)return;
        const src=n.raw.moduleInput||{};
        for(const key of Object.keys(defaults))m[key]=src[key]??defaults[key];
        m.xrTrackingOrigin=src.origin?S.component(S.map[map(src.origin)],'Transform'):null;
        m.actionsAsset=src.asset==null?null:actions().at(src.asset);
        for(const name of names)m[name]=src.bindings?.[name]==null?null:actions().at(src.bindings[name]);
        m.hydrated=true;
    }
    function attach(n,sys,m){
        n.uiModule=m;
        m.$enabled=n.raw.moduleInput?.enabled!==false;
        if(!m.$enabled)sys.currentInputModule=null;
    }
    function create(n){
        if(n.uiModule)return null;
        const sys=n.components[base]||S.ui.navigation.create(n);
        const m=S.attach(n,type);
        m.eventSystem=sys;
        n.components['EventSystems.BaseInputModule']=m;
        attach(n,sys,m);
        hydrate(n,x=>x);
        active(n);
        return m;
    }
    function run(m,data){
        const sys=m.eventSystem,n=sys.currentSelectedGameObject?.$node,c=n?.control;
        // A focused Toolkit control may have no uGUI GameObject.
        // Let its panel consume the action before Selectable navigation.
        if((!n||S.active(n))&&S.toolkit?.input.navigation?.moduleEvent(n,data))return;
        if(!n||!S.active(n))return;
        const name=data.event;
        if(c&&S.doc.types?.[c.config.derived]?.[name]==null){
            if(name==='OnMove')S.ui.navigation.call(c.$type,name,c,[data]);
            else if(name==='OnSubmit'&&(c.edit||['UI.Button','UI.Toggle','UI.Dropdown'].includes(c.$type))||
                name==='OnCancel'&&c.$type==='UI.Dropdown')S.ui.call(c.$type,name,c,[data]);
        }
        if(!n.dead)S.hook(n,name,[data]);
    }
    function device(a){
        return a.activeControl?actions().call('InputSystem.InputControl','get_device',a.activeControl,[]):null;
    }
    const performed=a=>a?.enabled&&a.performedDynamic===S.time.frameCount;
    function process(m,used){
        const sys=m.eventSystem;
        if(sys.currentInputModule!==m||!sys.sendNavigationEvents||!m.listening)return;
        const move=action(m,'move'),axis=move?.enabled?move.value:null;
        const x=axis?.x||0,y=axis?.y||0;
        if(!used&&(x||y)){
            const now=S.time.unscaledTime;
            const dir=Math.abs(x)>Math.abs(y)?(x<0?0:2):(y<0?3:1);
            if(dir!==m.direction)m.repeats=0;
            if(!m.repeats||now>m.lastMove+(m.repeats>1?m.moveRepeatRate:m.moveRepeatDelay)){
                const e={$type:'EventSystems.AxisEventData',event:'OnMove',used:0,moveVector:M.v2(x,y),moveDir:dir,device:device(move)};
                run(m,e);
                used=e.used;
                m.lastMove=now;m.direction=dir;m.repeats++;
            }
        }else m.repeats=0;
        if(used||!sys.currentSelectedGameObject&&!S.toolkit?.input.navigation?.receiver(null))return;
        const cancel=action(m,'cancel'),submit=action(m,'submit');
        if(!performed(cancel)&&!performed(submit))return;
        const e={$type:'EventSystems.BaseEventData',event:'OnCancel',used:0,device:device(performed(cancel)?cancel:submit)};
        if(performed(cancel))run(m,e);
        if(!e.used&&performed(submit)){e.event='OnSubmit';run(m,e)}
    }
    const buttons=[['','leftClick'],['Right','rightClick'],['Middle','middleClick']];
    // A keyboard key or gamepad button has no pointing pose. Associate the
    // press with the current pointer once. Keep a touch lifetime (not just
    // its reusable slot) so cancellation cannot transfer a held button.
    function routeButtons(m){
        for(const [key,name] of buttons){
            const a=action(m,name);
            const down=a?.pressDynamic===S.time.frameCount;
            if(!a?.enabled||!actions().unpositioned(a)||!a.pressed&&!down){
                if(m.buttonOwners)m.buttonOwners[key]=null;
                continue;
            }
            if(!down)continue;
            const current=m.previousPointers?.[m.lastPointer]||slots.find(p=>p.data)?.data;
            if(!current)continue;
            if(!m.buttonOwners)m.buttonOwners=Object.create(null);
            m.buttonOwners[key]={id:current.pointerId,frame:S.time.frameCount};
        }
    }
    function routed(m,input){
        if(!input||!m.buttonOwners)return input;
        let result=input;
        for(const [key,name] of buttons){
            const owner=m.buttonOwners[key];
            if(owner?.id!==input.pointerId)continue;
            if(result===input)result={...input};
            if(action(m,name)?.pressed)result[key+'Held']=true;
            if(owner.frame===S.time.frameCount)result[key+'Down']=true;
        }
        return result;
    }
    // Keep a cursor at its own position while a hand or a touch drives
    // Point. A simulated hand also updates the legacy compatibility pointer.
    // Feeding that value back into this module would send two clicks.
    function primary(m,input,cam){
        const a=action(m,'point');
        if(!m.listening||m.eventSystem.currentInputModule!==m||!a?.enabled||!cam)return null;
        let ctrl=a.activeControl,position=a.value;
        // A programmatically created pointer owns its own state. Its
        // position is independent of the compatibility hand projection.
        const local=ctrl?.sourceDevice?.$local;
        if(input?.Canceled&&!local)return null;
        if(ctrl?.device==='touchscreen'||!local&&S.spatial&&S.input.source!==0){
            const last=m.previousPointers?.[0];
            const entry=last?.pointerType===1&&actions().entries(a).find(e=>e.c===last.control);
            if(!entry)return null;
            ctrl=last.control;
            if(S.input.source===0){
                const width=S.screen.width,height=Math.round(width/(S.doc.aspect||1.5));
                position=actions().project(entry,M.v2(S.input.point.x*width,S.input.point.y*height));
            }else position=last.cursorPosition;
        }
        if(!ctrl||!position||typeof position.x!=='number')return null;
        let x=position.x/S.screen.width,y=position.y*(S.doc.aspect||1.5)/S.screen.width;
        if(S.screen.lockState===1){
            if(!m.cursorLockBehavior)return null;
            x=y=.5;
        }
        if(!Number.isFinite(x)||!Number.isFinite(y))return null;
        const point=M.v2(x,y);
        const ray=S.doc.display?S.cameras.screenRay(x,y):S.call('Camera','ViewportPointToRay',S.component(cam,'Camera'),[M.v(x,y,0)]);
        if(!ray)return null;
        const mouse=actions().call('InputSystem.InputControl','get_device',ctrl,[]);
        const result={Ray:ray,Tracked:true,Viewport:point,cursorPosition:position,
            pointerType:1,mouse,control:ctrl,pointerId:mouse.deviceId};
        for(const [key,name] of buttons){
            const click=actions().cursorButton(action(m,name));
            result[key+'Held']=!!click?.held;
            result[key+'Down']=!!click?.down;
        }
        return result;
    }
    // Multiple touches share an action. Keep the per-contact controls
    // and processor output instead of reading the strongest finger for all.
    function contact(m,t,cam){
        const a=action(m,'point'),click=action(m,'leftClick');
        if(!m.listening||m.eventSystem.currentInputModule!==m||!a?.enabled)return null;
        const key='touch'+t.index+'/';
        function match(target,field){
            if(target?.enabled)return actions().entries(target).find(e=>e.c?.device==='touchscreen'&&
                (e.c.sourceDevice||null)===(t.device?.$local?t.device:null)&&
                (e.c.name===key+field||t.primary&&(e.c.name===field||e.c.name==='primarytouch/'+field)));
        }
        const point=match(a,'position');
        if(!point)return null;
        const width=S.screen.width,height=Math.round(width/(S.doc.aspect||1.5));
        const p=actions().project(point,M.v2(t.x*width,t.y*height));
        const pos=M.v2(p.x/width,p.y/height);
        const ray=S.doc.display?S.cameras.screenRay(pos.x,pos.y):S.call('Camera','ViewportPointToRay',S.component(cam,'Camera'),[M.v(pos.x,pos.y,0)]);
        if(!ray)return null;
        const device=actions().call('InputSystem.InputControl','get_device',point.c,[]);
        const press=match(click,'press');
        const held=!!(t.held&&press&&actions().project(press,1)>0);
        return {Tracked:true,Ray:ray,Viewport:pos,screenDirect:true,Strength:t.pressure,
            Held:held,control:point.c,mouse:device,touchId:t.id,pointerType:2,
            uiToolkitPointerId:point.c.name.startsWith(key)?t.index+1:1,
            pointerId:(device.deviceId<<24)+t.id};
    }
    // A generic <XRController> path resolves once per actual hand. Never
    // mix the position of one controller with the orientation of the other.
    function tracked(m,input,side,interactor){
        if(!m.listening||m.eventSystem.currentInputModule!==m||!input?.Tracked||input.Canceled)return null;
        const pointer=action(m,'trackedDevicePosition'),rotation=action(m,'trackedDeviceOrientation');
        const pos=actions().trackedValue(pointer,side),rot=actions().trackedValue(rotation,side);
        const click=action(m,'leftClick');
        const panel=!!(S.panel||input.screenDirect);
        // A panel ray has already been projected through the game camera.
        // An XRI interactor also owns its origin and poke/direct decisions.
        if(!panel&&!interactor&&(!pos||!rot))return null;
        let position=input.Ray.origin,orientation=M.look(input.Ray.direction),ray=input.Ray;
        if(!panel&&!interactor){
            position=pos.value;
            orientation=rot.value;
            if(!Number.isFinite(position?.z)||!Number.isFinite(orientation?.w)||
                Math.hypot(orientation.x,orientation.y,orientation.z,orientation.w)<.00001)return null;
            if(m.xrTrackingOrigin&&!m.xrTrackingOrigin.$node.dead){
                position=S.call('Transform','TransformPoint',m.xrTrackingOrigin,[position]);
                orientation=M.product(S.world(m.xrTrackingOrigin.$node).q,orientation);
            }
            ray={origin:position,direction:M.rotate(orientation,M.v(0,0,1))};
        }
        const select=actions().trackedValue(click,side);
        const ctrl=pos?.control||select?.control||rot?.control;
        const source=ctrl&&actions().call('InputSystem.InputControl','get_device',ctrl,[]);
        const held=panel||interactor?!!input.Held:!!select&&select.value>=.5;
        return {...input,Ray:ray,Held:held,Down:(panel||interactor)&&input.Down,
            trackedDevicePosition:position,trackedDeviceOrientation:orientation,actionRay:!panel&&!interactor,
            pointerType:3,control:ctrl,mouse:source,pointerId:source?.deviceId??side};
    }
    // Arbitrate only on changed input. Otherwise a stationary mouse cursor
    // would cancel a moving hand every frame, or a held finger would keep
    // sending enter/exit to the same target after the cursor moved.
    function claim(m,index,input,changed){
        const prev=(m.previousPointers||(m.previousPointers=[]))[index];
        m.previousPointers[index]=input;
        if(!input)return;
        if(changed===undefined){
            const a=prev?.Ray,b=input.Ray;
            changed=!prev||prev.Held!==input.Held||prev.RightHeld!==input.RightHeld||
                prev.MiddleHeld!==input.MiddleHeld||input.Down||input.RightDown||input.MiddleDown||
                prev.pointerId!==input.pointerId||!index&&performed(action(m,'scrollWheel'))||
                b&&(a.origin.x!==b.origin.x||a.origin.y!==b.origin.y||a.origin.z!==b.origin.z||
                    a.direction.x!==b.direction.x||a.direction.y!==b.direction.y||a.direction.z!==b.direction.z);
        }
        if(changed||m.lastPointer==null){
            m.lastPointer=index;
            m.lastPointerType=input.pointerType;
        }
    }
    function forget(m,t){
        // A release, cancellation and new press can share a slot in one
        // update. A later contact may already have claimed it.
        if(m.previousPointers?.[t.slot]?.touchId===t.id)m.previousPointers[t.slot]=null;
    }
    function allowed(m,index){
        if(m.pointerBehavior===2)return true;
        if(m.pointerBehavior===1)return m.lastPointer===index;
        // A primary touch can occupy slot zero. It belongs with the
        // other touch and tracked devices, not with mouse and pen.
        return (m.lastPointerType===1)===(m.previousPointers?.[index]?.pointerType===1);
    }
    // Unity pools ExtendedPointerEventData when contacts end. The new
    // pointer model resets press and drag state, while the old click and
    // lastPress remain observable until the next pointer-down handler.
    function recycle(m,data){
        if(!m?.listening||data.pointerType!==2)return;
        const pool=m.touchPool||(m.touchPool=[]);
        if(pool.length>=10)return;
        data.device=data.control=data.pressEventCamera=data.enterEventCamera=null;
        data.pointerCurrentRaycast=S.zero('EventSystems.RaycastResult');
        data.pointerPressRaycast=S.zero('EventSystems.RaycastResult');
        data.rayPoints=data.$world=null;
        pool.push(data);
    }
    function acquire(m,input){
        return m&&input.pointerType===2?m.touchPool?.pop():null;
    }
    function event(m,data,index,input){
        if(!m)return;
        const touchId=input.touchId||0;
        const pointerType=input.pointerType||(index>2?2:index?3:1);
        const device=input.mouse||null;
        data.$type='InputSystem.UI.ExtendedPointerEventData';
        data.pointerType=pointerType;
        data.control=input.control||null;
        data.device=device;
        data.touchId=touchId;
        data.pointerId=input.pointerId??index;
        data.uiToolkitPointerId=input.uiToolkitPointerId??0;
        data.trackedDevicePosition=input.trackedDevicePosition||M.v();
        data.trackedDeviceOrientation=input.trackedDeviceOrientation||M.q(0,0,0,1);
        data.pressure=input.Strength??(input.Held?1:0);
        data.displayIndex=0;
    }
    function pointer(m,id,any){
        if(m.eventSystem.currentInputModule!==m||!m.listening)return null;
        if(any&&(id??-1)<0)return slots[m.lastPointer]?.data?slots[m.lastPointer]:slots.find(p=>p.data);
        return slots.find(p=>p.data?.pointerId===id)||
            slots.find(p=>p.data?.touchId&&(p.data.touchId===id||p.data.device?.deviceId===id));
    }
    function scroll(m){
        const a=action(m,'scrollWheel');
        if(!performed(a))return null;
        const v=a.value;
        return M.v2((v?.x||0)*m.scrollDeltaPerTick,(v?.y||0)*m.scrollDeltaPerTick);
    }
    function call(name,m,args){
        const a=args[0];
        if(name==='AssignDefaultActions')return install(m);
        if(name==='UnassignActions')return assign(m,null,true);
        if(name==='Process')return process(m,false);
        if(name==='IsPointerOverGameObject')return +!!pointer(m,a,true)?.hit;
        if(name==='GetLastRaycastResult')return M.copy(pointer(m,a,false)?.data?.pointerCurrentRaycast||S.zero('EventSystems.RaycastResult'));
        if(name==='ConvertPointerEventScrollDeltaToTicks'){
            const rate=m.scrollDeltaPerTick;
            return Math.abs(rate)<1e-5?M.v2():M.v2(a.x/rate,a.y/rate);
        }
        const key=name.slice(4);
        if(name.startsWith('get_'))return key==='deselectOnBackgroundClick'?+!!m[key]:m[key]??null;
        if(name.startsWith('set_')){
            if(key==='actionsAsset')return assign(m,a,false);
            if(names.includes(key))return replace(m,key,a);
            m[key]=a;return;
        }
        throw Error('Unsupported UI module method '+name);
    }
    return {attach,create,hydrate,active,process,call,scroll,assign,primary,contact,tracked,claim,routeButtons,routed,forget,allowed,acquire,recycle,event,dispose:n=>listen(n.uiModule,false)};
}
