// The installed XRI package owns pointer IDs, press and release transitions,
// drag thresholds, hover callbacks and the retained device model. Feed it
// the same hand and canvas hit used for 3D arbitration, once per frame.
function polyXRUI(M,S,slots,navigation){
    const api=S.doc.types.$xrUI;
    const ns='XR.Interaction.Toolkit.UI.';
    const {v,v2,q,add,sub,copy,scale,look,rotate}=M;
    const run=(key,...args)=>S.run(api[key],args);
    // XRI deactivates a device by resetting its model. A removed
    // pointer can therefore exit without delivering a matching up.
    // Clear only the visual capture this device actually held. Never
    // manufacture a release event or click for application listeners.
    const presses=new Map();
    function press(c,data,down){
        if(!down){presses.delete(c);return}
        if(data.$type!==ns+'TrackedDeviceEventData')return;
        const module=data.system?.currentInputModule;
        if(module?.$type!==ns+'XRUIInputModule')return;
        const id=data.pointerId;
        presses.set(c,{module,id,pointer:run('GetInteractor',module,id)});
    }
    function check(){
        for(const [c,held] of presses){
            const {module,id,pointer}=held;
            if(!c.$dead&&module===navigation.module()&&module.$enabled&&module.m_EnableXRInput&&
                pointer&&run('GetInteractor',module,id)===pointer)continue;
            presses.delete(c);
            if(isTracked(pointer)){
                pointer.uiLastGraphic=null;
                pointer.uiReset=true;
            }
            if(c.$dead||c.$node.dead)continue;
            c.pointerDown=false;
            c.repeat=c.grab=null;
            S.ui.transition(c);
        }
    }
    function allocate(p){
        return p.uiCache??=S.make(ns+'RegisteredUIInteractorCache',api.constructor,[p],-1);
    }
    function isTracked(p){
        return !!(p&&p.$node?.pointer===p&&p.config.uiInteractor);
    }
    function enable(p){
        if(!isTracked(p)||p.config.managedPoke||p.config.managedRay||!p.$enabled||!S.active(p.$node)||p.uiTracking)return;
        p.uiTracking=true;
        const service=allocate(p);
        if(p.config.ui!==false)run('HandleOnEnable',service);
    }
    function disable(p){
        if(!p?.uiTracking)return;
        p.uiTracking=false;
        run('HandleOnDisable',p.uiCache);
    }
    function toggle(p,value){
        if(!isTracked(p))return;
        if(!p.uiTracking)enable(p);
        if(p.uiCache)run('UpdateEnableUIInteraction',p.uiCache,+!!value);
    }
    function owner(p){
        if(!isTracked(p))return null;
        return (p.config.managedPoke||p.config.managedRay?p.m_RegisteredUIInteractorCache:p.uiCache)?.m_RegisteredInputModule||null;
    }
    function allowed(p){
        const m=owner(p);
        return !isTracked(p)||!!(m&&m===navigation.module()&&m.$enabled&&
            S.active(m.$node)&&m.m_EnableXRInput);
    }
    function sample(p){
        const slot=slots[p.config.source];
        return slot?.owner===p?slot:null;
    }
    function prepare(p,ray,tip,held){
        const state=p.uiSample??={};
        const cfg=p.config;
        state.frame=S.time.frameCount;
        state.held=held;
        if(cfg.nativePoke&&tip){
            const joint=S.spatial.pose(cfg.source,10);
            state.position=copy(tip);
            state.rotation=copy(joint?.rotation||q());
            state.points=[state.position,add(tip,rotate(state.rotation,v(0,0,cfg.depth||.035)))];
        }else if(ray){
            state.position=copy(ray.origin);
            state.rotation=look(ray.direction);
            state.points=cfg.lineType&&S.rig?S.rig.paths.path(p,ray).points:
                [state.position,add(ray.origin,scale(ray.direction,cfg.distance??12))];
        }else state.points=[];
    }
    function update(p,ref){
        const state=p.uiSample,slot=sample(p),cfg=p.config;
        p.uiContactPoint=null;
        if(p.uiReset){
            p.uiReset=false;
            run('Reset',ref,1);
        }
        // A rig may be driven entirely by game code or an Input System
        // device. In that case XRI still supplies a complete ray / poke model.
        const managed=cfg.managedPoke||cfg.managedRay;
        const ready=managed?S.interaction.trackedPose(p):
            slot&&state&&state.frame===S.time.frameCount&&state.points.length;
        if(!ready||!allowed(p)||p.blocked||cfg.ui===false||p.selected&&cfg.blockUI!==false){
            // Preserve the pressed and hover targets until XRI sends their
            // exit callbacks. A lost pointer must never click on its return.
            p.uiLastGraphic=null;
            const active=!!run('get_raycastPoints',ref)?.length;
            if(active){
                // XRI's tracked raycaster tests pokes with the previous
                // position provider even when the point list is empty.
                // Mask the canceled frame so it retires the poke before
                // ProcessPointerButton sees the up edge.
                if(cfg.nativePoke){
                    run('set_raycastLayerMask',ref,0);
                    run('set_positionProvider',ref,null);
                }
                run('set_select',ref,0);
                run('get_raycastPoints',ref).length=0;
                run('set_changedThisFrame',ref,1);
            }
            return;
        }
        if(managed){
            const id=S.doc.types.$callbacks[p.$type][ns+'IUIInteractor'].UpdateUIModel;
            S.run(id,[p,ref]);
            const target=slot?.hit?.n||null;
            if(cfg.managedPoke&&p.pokeContinuous&&target&&slot.direct&&state?.position){
                // A competing fingertip can leave the same surface while
                // this hand is still. Motion is sampled by the manager after
                // the UI pass. Refresh only direct tracked contacts.
                run('set_changedThisFrame',ref,1);
                // At exactly zero separation XRI projects a zero-length
                // ray to the graphic plane. Supply the limit from the
                // front, only for this direct tracked-device projection.
                // Keep the joint and the actual attach transform intact.
                if(Math.abs(slot.hit.signed)<.00002)
                    p.uiContactPoint=sub(slot.hit.point,scale(slot.hit.normal,.00002));
                // Raycast queries the previous registered model while
                // UpdateUIModel edits the next one. Both providers must
                // return the current pose, including the first frame away.
                if(!p.uiContact)p.uiContact={$nativeDelegate:()=>copy(p.uiContactPoint||S.world(S.map[p.attach]||p.$node).p)};
                run('set_positionProvider',ref,p.uiContact);
            }
            if(target!==p.uiLastGraphic)run('set_changedThisFrame',ref,1);
            p.uiLastGraphic=target;
            return;
        }
        run('set_position',ref,state.position);
        run('set_orientation',ref,state.rotation);
        run('set_raycastLayerMask',ref,cfg.mask??-5);
        run('set_interactionType',ref,cfg.nativePoke?1:0);
        if(cfg.nativePoke){
            if(!p.uiPoseReader)p.uiPoseReader={$nativeDelegate:()=>copy(p.uiSample.position)};
            run('set_positionProvider',ref,p.uiPoseReader);
            run('set_pokeDepth',ref,cfg.depth||.035);
            run('set_clickOnDown',ref,+!!cfg.clickDown);
            run('UpdatePokeSelectState',ref);
        }else{
            run('set_select',ref,+!!state.held);
            const scroll=p.uiScrollInput&&S.readers?.read(p.uiScrollInput,'ReadValue');
            run('set_scrollDelta',ref,scroll||v2());
        }
        const points=run('get_raycastPoints',ref);
        points.length=0;
        for(const value of state.points)points.push(copy(value));
        // Hit testing also depends on movement of the canvas itself.
        const target=slot.hit?.n||null;
        if(target!==p.uiLastGraphic)run('set_changedThisFrame',ref,1);
        p.uiLastGraphic=target;
    }
    function get(p,out){
        if(p.uiCache)return run('TryGetUIModel',p.uiCache,out);
        S.write(out,run('get_invalid'));
        return 0;
    }
    function current(p,args){
        const local=[null],ref=S.ref(local,0);
        if(get(p,ref)){
            const hit=run('get_currentRaycast',ref);
            if(hit?.gameObject&&hit?.module){
                S.write(args[0],hit);
                if(args[1])S.write(args[1],run('get_currentRaycastEndpointIndex',ref));
                return 1;
            }
        }
        S.write(args[0],S.zero('EventSystems.RaycastResult'));
        if(args[1])S.write(args[1],0);
        return 0;
    }
    function projected(data){
        if(data.$type!==ns+'TrackedDeviceEventData')return null;
        const m=data.system?.currentInputModule;
        if(!m||m.$type!==ns+'XRUIInputModule')return null;
        const p=run('GetInteractor',m,data.pointerId);
        if(!isTracked(p)||p.config.managedPoke||p.config.managedRay)return null;
        const slot=sample(p);
        return !slot||!slot.hit||!slot.hit.caster?false:slot.hit;
    }
    function call(type,name,p,args){
        const a=args[0];
        switch(name){
            case 'OnRegistered':return run('HandleOnRegistered',allocate(p),a);
            case 'OnUnregistered':return run('HandleOnUnregistered',allocate(p),a);
            case 'OnUIHoverEntered':
                p.uiTarget=a.uiObject?.$node||null;
                S.signal(p,'uiHoverEntered',[a]);return;
            case 'OnUIHoverExited':
                p.uiTarget=null;
                S.signal(p,'uiHoverExited',[a]);return;
            case 'IsOverUIGameObject':return p.uiCache?run('IsOverUIGameObject',p.uiCache):0;
            case 'UpdateUIModel':return update(p,a);
            case 'TryGetUIModel':return get(p,a);
            case 'TryGetCurrentUIRaycastResult':return current(p,args);
        }
        throw Error('Unknown interactor UI callback '+type+'.'+name);
    }
    return {isTracked,owner,allowed,enable,disable,toggle,prepare,projected,call,press,check};
}
