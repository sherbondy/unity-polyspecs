// Standalone XRI contract. Touch/hand data are consumed once at the start of
// a tick. Hover, select and socket ownership are tracked independently.
function polyInteraction(M,S){
    const {v,q,sub,add,scale,div,mul,unit,len,dot,cross,inv,product,rotate,clamp,axisAngle,deg,copy}=M;
    const base='XR.Interaction.Toolkit.', targets=[],pointers=[],gestures=[],trackers=[],skeletons=[],meshes=[];
    const managers=polyXRManagers(S,live,deactivate);
    const haptics=typeof polyHaptics==='function'&&S.doc.xr?.haptics?polyHaptics(S):null;
    // An XRI movement mode changes the actual physics actor. Use the same
    // transitions as Rigidbody so pending moves, wake state and automatic
    // mass properties survive grabs, socket transfers and tracking loss.
    function setKinematic(node,value){
        const body=node.body;
        if(!body||!!body.kinematic===!!value)return;
        const type=body.d2?'Rigidbody2D':'Rigidbody';
        S.call(type,'set_isKinematic',S.component(node,type),[!!value]);
    }
    const grabs=typeof polyXRGrabs==='function'&&S.doc.xr?.grabs?polyXRGrabs(M,S,setKinematic):null;
    const pipeline=grabs&&S.doc.xr?.grabTransformer?polyXRTransformers(M,S,grabs,transformCall,custom,transformHook):null;
    function nodeOf(c){return c&&c.$node}
    // XRI's HashSetList exposes one List<T> for the lifetime of each
    // relationship. A script can retain the result across callbacks.
    // Keep insertion order separate from the current highest-ranked hit.
    const roster=()=>S.collections?S.collections.create('List'):[];
    function join(items,value){
        if(S.collections)S.collections.appendList(items,value);
        else items.push(value);
    }
    function depart(items,value){
        const index=items.indexOf(value);
        if(index<0)return;
        items.splice(index,1);
        items.$version=(items.$version||0)+1;
    }
    function live(c){return !!(c&&c.$enabled&&!c.$dead&&!c.$retiring&&S.active(c.$node))}
    const controls=[];
    const targeting=polyXRTargets(M,S,live,custom);
    function custom(x,name,args,missing){
        const id=x.config.custom?S.doc.types?.[x.$type]?.['$'+name]:undefined;
        return id!=null?S.run(id,[x,...args]):missing;
    }
    function process(phase){
        if(S.doc.xr?.custom)for(const p of pointers.slice())
            if((p.cells||p.config.managedDirect||p.config.managedPoke||p.config.managedRay)&&live(p)&&p.$running){
                if((p.config.managedDirect||p.config.managedPoke||p.config.managedRay)&&phase!==1)custom(p,'PreprocessInteractor',[phase]);
                custom(p,'ProcessInteractor',[phase]);
            }
        if(!controls.length)return;
        // A control may disable or destroy itself from a value changed event.
        for(const x of controls.slice())if(live(x)&&x.$running)custom(x,'ProcessInteractable',[phase]);
    }
    const filters=S.doc.xr?.filterLists&&typeof polyXRFilters==='function'?polyXRFilters(S,live,pokeTest):null;
    function colliderIds(x){
        // UI Toolkit can supply a generated surface without a Collider.
        if(!x.m_Colliders||x.$node.document)return x.colliderIds;
        const ids=[];
        for(const c of x.colliders)if(c?.$node&&!c.$dead&&!ids.includes(c.$node.id))ids.push(c.$node.id);
        return ids;
    }
    function gazeAllows(x,p,kind){
        return !p?.config.gaze||x.config.allowGazeInteraction&&(kind!=='select'||x.config.allowGazeSelect);
    }
    // XRI's explicit interface implementations run the concrete override
    // before the local filter list. A public virtual (including a call to
    // base from C#) is only the override. Keep the two entry points apart.
    function sourceAllows(p,x,kind){
        const name=kind==='select'?'CanSelect':'CanHover';
        const policy=p.config.socket?socketAllows(p,name,x):S.truth(custom(p,name,[x],1));
        return policy&&(!filters||!!filters.test(p,kind,p,x));
    }
    function targetAllows(x,p,kind){
        const name=kind==='select'?'IsSelectableBy':'IsHoverableBy';
        return S.truth(custom(x,name,[p],gazeAllows(x,p,kind)))&&(!filters||!!filters.test(x,kind,p,x));
    }
    function interfacePolicy(type,name){
        return name==='CanHover'&&type===base+'Interactors.IXRHoverInteractor'||
            name==='CanSelect'&&type===base+'Interactors.IXRSelectInteractor'||
            name==='IsHoverableBy'&&type===base+'Interactables.IXRHoverInteractable'||
            name==='IsSelectableBy'&&type===base+'Interactables.IXRSelectInteractable';
    }
    function eligible(x,p,kind,manager=null){
        if(!manager&&!managers.paired(p,x))return false;
        if(filters&&!filters.test(manager||managers.resolve(p,false),kind,p,x))return false;
        return sourceAllows(p,x,kind)&&targetAllows(x,p,kind);
    }
    function component(n,type){
        if(type===base+'Interactors.Visuals.IXRReticleDirectionProvider'&&n.target?.config.teleport)return n.target;
        if(type===base+'Interactors.Visuals.IXRCustomReticleProvider'&&n.interactorVisual)return n.interactorVisual;
        if(type===base+'Filtering.IXRTargetFilter'||type===base+'Filtering.XRBaseTargetFilter')return n.targetFilter||null;
        if(type===base+'Interactors.IXRScaleValueProvider')return n.pointer?.config.mode===2?n.pointer:null;
        if(type===base+'Filtering.IXRPokeFilter'||type===base+'Filtering.IXRSelectFilter'||type===base+'Filtering.IXRInteractionStrengthFilter')return n.pokeProvider||null;
        if(type===base+'Filtering.IPokeStateDataProvider')return n.pokeProvider||n.raycaster||(n.pointer?.config.nativePoke?n.pointer:null);
        if(type===base+'Filtering.IMultiPokeStateDataProvider')return n.raycaster||null;
        if(type===base+'Attachment.IAttachPointVelocityProvider')return n.pointer?.config.nativePoke?n.pointer:null;
        if(type===base+'Attachment.IInteractionAttachController')return n.attachController||null;
        if(type===base+'Interactors.IXRRayProvider'||type===base+'Interactors.Visuals.ICurveInteractionDataProvider')
            return n.pointer&&(n.pointer.config.mode===2||n.pointer.config.nearFar)?n.pointer:null;
        if(type===base+'Gaze.IXRAimAssist'&&n.gazeAssistance)return n.gazeAssistance;
        if(type===base+'XRInteractionManager')return n.manager;
        if(type===base+'IXRParentInteractableLink')return n.pointer||n.target||null;
        if(type===base+'Interactors.IXRGroupMember')return n.pointer||n.interactionGroup||null;
        if(type===base+'Interactors.IXRInteractionGroup')return n.interactionGroup||null;
        if(type.startsWith(base+'Interactables.')&&n.target&&
           /\.(XRBaseInteractable|IXR[A-Za-z]*Interactable)$/.test(type))return n.target;
        if(type.startsWith(base+'Interactors.')&&n.pointer&&
           /\.(XRBaseInteractor|IXR[A-Za-z]*Interactor)$/.test(type))return n.pointer;
        if(type.startsWith(base+'IXR')&&type.endsWith('Interactable'))return n.target;
        if(type.startsWith(base+'IXR')&&type.endsWith('Interactor'))return n.pointer;
        return null;
    }
    function init(n,raw){
        const c=S.attach(n,raw.type);
        c.config=raw;c.$enabled=raw.enabled!==false;c.events=Object.create(null);return c;
    }
    function tracked(n,enabled=true,settings={}){
        if(n.raycaster&&!n.raycaster.$dead)return null;
        const caster=n.raycaster=init(n,{type:base+'UI.TrackedDeviceGraphicRaycaster',enabled});
        // PointerEventData and range controls resolve their event camera
        // through BaseRaycaster even for a tracked device. Without this,
        // screen pixels were interpreted as world coordinates on press.
        caster.$caster=caster.$tracked=true;
        Object.assign(caster,{ignoreReversedGraphics:false,checkFor2DOcclusion:false,checkFor3DOcclusion:false,
            blockingMask:-1,raycastTriggerInteraction:1},settings);
        return caster;
    }
    function attach(n,raw){
        if(haptics)haptics.attach(n,raw,init);
        if(raw.manager)managers.add(n,raw.managerEnabled!==false);
        if(raw.handDriver)S.attach(n,'PolySpecs.XR.PolyHands');
        if(raw.handManager){
            n.handManager=init(n,raw.handManager);
            S.spatial.managers.add(n.handManager);
        }
        if(raw.pokeProvider)n.pokeProvider=init(n,raw.pokeProvider);
        if(raw.trackedRaycaster!==undefined)tracked(n,raw.trackedRaycaster,raw.trackedSettings||{checkFor3DOcclusion:!!raw.checkOcclusion});
        if(raw.attachController)n.attachController=init(n,raw.attachController);
        if(raw.xrSpace)S.attach(n,'Unity.XR.CoreUtils.XROrigin');
        if(raw.skeleton){
            const rig=n.skeleton=init(n,raw.skeleton);
            rig.shift=v();
            skeletons.push(rig);
        }
        if(raw.handMesh){
            const mesh=n.handMesh=init(n,raw.handMesh);
            mesh.show=raw.handMesh.show!==false;mesh.hide=raw.handMesh.hide!==false;
            meshes.push(mesh);
        }
        if(raw.handEvents){
            const c=n.tracker=init(n,raw.handEvents);
            c.tracked=null;trackers.push(c);
        }
        if(raw.targetFilter)n.targetFilter=init(n,raw.targetFilter);
        if(raw.interactable){
            const c=n.target=init(n,raw.interactable);
            c.selectors=roster();c.hovers=roster();c.velocity=v();
            c.focusMode=c.config.focus??1;c.focusing=roster();
            targets.push(c);
            if(c.config.custom)controls.push(c);
        }
        if(raw.interactor){
            const c=n.pointer=init(n,raw.interactor);
            c.pose={position:v(),rotation:q()};c.reach=0;c.selected=null;c.hovered=null;c.cooldown=0;
            c.hoverTargets=roster();c.selectTargets=roster();
            if(raw.interactor.socket){
                c.cells=new Map();c.visitors=new Set();
            }
            pointers.push(c);
        }
        for(const data of raw.gestures||[]){
            const c=init(n,Object.assign({type:'PolySpecs.XR.SpecsGesture'},data));
            c.elapsed=c.missed=0;c.recognized=c.pending=false;
            (n.gestures||(n.gestures=[])).push(c);gestures.push(c);
        }
    }
    const readerNames=['selectInput','activateInput','uiPressInput','uiScrollInput','rotateManipulationInput',
        'translateManipulationInput','directionalManipulationInput','scaleDistanceDeltaInput','scaleOverTimeInput','scaleToggleInput'];
    function inputs(){
        if(!S.readers)return;
        for(const p of pointers){
            const active=live(p);
            if(p.inputActive===active)continue;
            p.inputActive=active;
            if(!p.config.managedInput)
                for(const key of readerNames)if(p[key])S.readers.direct(p[key],active);
            const reader=p.interactionAttachController?.manipulationInput;
            if(reader)S.readers.direct(reader,active);
        }
    }
    function buttons(){
        for(const p of pointers){
            if(p.config.managedPoke)pokeSettings(p);
            if(p.config.managedRay)raySettings(p);
            if(p.config.managedInput||p.config.managedRay)inputSettings(p);
        }
        if(!S.readers)return;
        for(const p of pointers){
            p.buttons=null;
            if(!live(p))continue;
            const state={};
            const read=(x,method)=>!!S.readers.read(x,method);
            if(p.selectInput){
                const input=p.selectInput,held=read(input,'ReadIsPerformed'),down=read(input,'ReadWasPerformedThisFrame'),
                    up=read(input,'ReadWasCompletedThisFrame');
                switch(p.config.selectActionTrigger){
                    case 1:state.press=down||!!p.selected&&!up;break;
                    case 2:state.press=down?!p.selected:!!p.selected;break;
                    case 3:
                        if(down&&p.selected)p.waitRelease=true;
                        state.press=down||!!p.selected&&!(p.waitRelease&&up);
                        if(up)p.waitRelease=false;
                        break;
                    default:state.press=held;
                }
            }
            if(p.activateInput)state.activate=read(p.activateInput,'ReadIsPerformed');
            if(p.uiPressInput){
                state.ui=read(p.uiPressInput,'ReadIsPerformed');
                state.down=read(p.uiPressInput,'ReadWasPerformedThisFrame');
            }
            if(p.selectInput||p.uiPressInput||p.activateInput)p.buttons=state;
        }
    }
    function hydrate(n,remap){
        if(haptics&&n.hapticFeedback)haptics.hydrate(n,remap);
        const map=id=>remap&&remap[id]||id;
        if(n.pokeProvider){
            n.pokeProvider.profile=S.decode(n.raw.pokeProvider.profile,remap);
            n.pokeProvider.pokeConfiguration=n.pokeProvider.profile?.value||null;
            n.pokeProvider.pokeCollider=S.decode(n.raw.pokeProvider.collider,remap);
            n.pokeProvider.pokeInteractable=S.decode(n.raw.pokeProvider.owner,remap)||n.pokeProvider.pokeInteractable||n.target||null;
        }
        if(n.attachController)Object.assign(n.attachController,S.decode(n.raw.attachController,remap));
        if(n.pointer){
            const p=n.pointer,c=p.config;
            for(const key of readerNames)if(c[key])p[key]=S.decode(c[key],remap);
            if(c.climbAssist)p.climbProvider=S.decode(c.climbProvider,remap);
            p.interactionAttachController=S.map[map(c.attachController)]?.attachController||null;
            p.referenceFrame=S.component(S.map[map(c.referenceFrame)],'Transform');
            p.rotateReferenceFrame=S.component(S.map[map(c.rotateReferenceFrame)],'Transform');
            p.manipulateAttachTransform=!!c.manipulate;
            p.rotateMode=c.rotateMode||0;p.scaleMode=c.scaleMode||0;p.scaleValue=0;
            p.rotateSpeed=c.rotateSpeed??180;p.translateSpeed=c.translateSpeed??1;
            if(p.interactionAttachController)p.interactionAttachController.pointer=p;
        }
        if(n.skeleton){
            const s=n.skeleton;
            s.root=S.decode(s.config.root,remap);
            s.tracker=S.decode(s.config.tracker,remap);
            s.joints=[];
            s.refs=[];
            for(const [i,id] of s.config.joints){
                const joint=s.joints[i]=S.map[map(id)];
                s.refs.push({xrHandJointID:i+1,jointTransform:S.component(joint,'Transform')});
            }
        }
        if(n.handMesh){
            const m=n.handMesh;
            m.tracker=S.decode(m.config.tracker,remap);
            m.renderer=S.decode(m.config.renderer,remap);
        }
        for(const c of [n.target,n.pointer,n.tracker,...(n.gestures||[])]){
            if(!c)continue;
            c.attach=map(c.config.attach);
            if(grabs&&c.config.motion)c.motion=S.decode(c.config.motion,remap);
            if(pipeline&&c.motion)pipeline.hydrate(c,remap);
            else if(c.config.single||c.config.multi){
                c.single=S.decode(c.config.single||[],remap).filter(Boolean);
                c.multi=S.decode(c.config.multi||[],remap).filter(Boolean);
                c.transformers=[...new Set([...c.single,...c.multi])];
            }
            if(c.config.customReticle)c.customReticle=S.decode(c.config.customReticle,remap);
            if(c.config.pokeFilter){
                const f=c.config.pokeFilter;
                c.provider=S.map[map(c.config.filterId)]?.pokeProvider;
                if(c.provider)c.provider.pokeInteractable=c;
                c.filter=Object.assign({},f,{collider:map(f.collider),attach:map(f.attach)});
                if(c.provider)c.provider.pokeTemplate=c.filter;
            }
            if(c.config.shape){
                c.asset=S.decode(c.config.shape,remap);
                c.reference=S.component(S.map[map(c.config.reference)],'Transform');
            }
            c.selectGesture=S.decode(c.config.selectGesture,remap);
            c.activateGesture=S.decode(c.config.activateGesture,remap);
            c.colliderIds=(c.config.colliders||[]).map(map);
            for(const name of Object.keys(c.config.events||{})){
                c.events[name]=S.listeners(c.config.events[name]||[],remap);
            }
        }
        if(filters)filters.hydrate(n,remap);
        if(n.target||n.pointer||n.targetFilter)targeting.hydrate(n,remap);
        if(n.manager||n.target||n.pointer||n.interactionGroup||n.snapVolume)managers.hydrate(n,remap);
    }
    // A listener may teleport an object or change the active hierarchy before
    // the next interactor runs. A collider array is a pose snapshot, even if
    // the collider components themselves still have the same identity.
    let contactVersion=0;
    function activate(n){
        contactVersion++;
        const x=n.target;
        if(x?.config.discoverColliders&&!x.scanned&&S.active(n)){
            // Match GetComponentsInChildren at Awake, after load or prefab
            // instantiation has finished constructing the descendants.
            x.scanned=true;
            const list=x.colliders;
            list.length=0;
            const collect=owner=>{
                for(const shape of owner.shapes||[])
                    if(!shape.d2&&!shape.trigger&&shape.component)list.push(shape.component);
                for(const child of S.childrenForRead(owner)||[])if(S.active(child))collect(child);
            };
            collect(n);
            x.colliderIds=Array.from(new Set(list.map(c=>c.$node.id)));
        }
        if(n.snapVolume&&live(n.snapVolume))S.rig?.bindVolume(n.snapVolume,true);
        managers.activate(n);
        if(n.pointer)S.ui?.xr?.enable(n.pointer);
        if(n.target?.pipeline)pipeline.awake(n.target);
    }
    function start(){
        for(const p of pointers)if(managers.ready(p)&&(!p.startingSelectedInteractable||managers.paired(p,p.startingSelectedInteractable)))targeting.start(p,request);
    }
    function emit(c,name,args){
        if(!c)return;
        contactVersion++;
        S.signal(c,name,args===undefined?[]:[args]);
        if(S.adapter.interaction)S.adapter.interaction(c.$node.id,name,args);
    }
    function callback(x,method,args){
        const key=method[2].toLowerCase()+method.slice(3);
        if(key==='focusEntered'&&x.focusing.length===1)emit(x,'firstFocusEntered',args);
        if(key==='focusExited'&&!x.focusing.length)emit(x,'lastFocusExited',args);
        if(key==='hoverEntered'&&x.hovers.length===1)emit(x,'firstHoverEntered',args);
        if((key==='selectEntered'&&x.selectors.length===1)||(key==='selectExited'&&!x.selectors.length))
            S.rig?.selectedVolume(x);
        if(key==='selectEntered'&&x.selectors.length===1)emit(x,'firstSelectEntered',args);
        if(key==='hoverExited'&&!x.hovers.length)emit(x,'lastHoverExited',args);
        if(key==='selectExited'&&!x.selectors.length)emit(x,'lastSelectExited',args);
        emit(x,key,args);
    }
    function notify(x,method,args){
        const id=x.config.custom?S.doc.types?.[x.$type]?.['$'+method]:undefined;
        if(id!=null)S.run(id,[x,args]);
        else callback(x,method,args);
    }
    function dispatch(p,x,kind,on,canceled=false){
        contactVersion++;
        const name=kind+(on?'Entered':'Exited');
        if(kind==='select'&&on&&p.$node.reticleVisual)S.rig.show(p.$node.reticleVisual,false);
        const args={interactorObject:p,interactableObject:x,manager:managers.resolve(p,false),isCanceled:+canceled};
        const title=kind==='select'?'Select':'Hover';
        if(p.cells&&pipeline&&kind==='hover'&&!on)pipeline.socketEvent(p,x,kind,on);
        if(p.cells||p.config.managedPoke||p.config.managedRay||p.config.managedInput)custom(p,'On'+title+(on?'Entering':'Exiting'),[args]);
        if(kind==='hover'&&(x.customReticle||x.markers))S.rig?.customMarker(x,p,on);
        if(x.config.custom)custom(x,'On'+title+(on?'Entering':'Exiting'),[args]);
        if(p.cells||p.config.managedPoke||p.config.managedRay||p.config.managedInput){
            const hook='On'+title+(on?'Entered':'Exited');
            if(S.doc.types?.[p.$type]?.['$'+hook]!=null)custom(p,hook,[args]);else emit(p,name,args);
        }else emit(p,name,args);
        if(kind==='select'&&!on&&!p.selected)p.firstSelected=null;
        if(p.cells&&pipeline&&(kind==='select'||on))pipeline.socketEvent(p,x,kind,on);
        if(kind==='select'&&on)targeting.entered(p,x);
        notify(x,'On'+title+(on?'Entered':'Exited'),args);
        if(kind==='select'&&!on&&!x.selectors.length)x.firstSelector=null;
        if(haptics)haptics.event(p,x,kind,on,canceled);
        if((x.config.teleport||x.config.climb)&&S.locomotion)S.locomotion.event(x,name,p,canceled);
    }
    function remove(items,c){const i=items.indexOf(c);if(i>=0)items.splice(i,1)}
    function activationTarget(p){return p.selected||(p.config.hoverActivate||p.config.climbAssist)&&p.hovered||null}
    function changeActivation(p,next,canceled=false){
        if(p.activated===next)return;
        const old=p.activated;
        p.activated=null;
        if(old){
            p.deactivateFrame=S.time.frameCount;
            notify(old,'OnDeactivated',{interactorObject:p,interactableObject:old});
            if(old.config.teleport&&S.locomotion)S.locomotion.event(old,'deactivated',p,canceled);
        }
        if(next&&live(p)&&live(next)&&next===activationTarget(p)){
            p.activated=next;
            p.activateFrame=S.time.frameCount;
            notify(next,'OnActivated',{interactorObject:p,interactableObject:next});
            if(next.config.teleport&&S.locomotion)S.locomotion.event(next,'activated',p,false);
        }
    }
    function hover(p,x,canceled=false,leaving=null,append=false){
        if(x&&!managers.paired(p,x))return;
        if(p.visitors){
            if(!p.cells&&!leaving&&!append){
                for(const old of Array.from(p.visitors))if(x!==old)hover(p,null,canceled,old);
            }
            if(x){
                if(!live(p)||!live(x)||p.visitors.has(x))return;
                p.visitors.add(x);p.hovered=p.hovered||x;
                join(p.hoverTargets,x);join(x.hovers,p);dispatch(p,x,'hover',true);
            }else if(leaving&&p.visitors.delete(leaving)){
                p.hovered=p.visitors.values().next().value||null;
                depart(p.hoverTargets,leaving);depart(leaving.hovers,p);dispatch(p,leaving,'hover',false,canceled);
            }
            return;
        }
        if(p.hovered===x)return;
        const prev=p.hovered;p.hovered=null;
        if(prev)depart(p.hoverTargets,prev);
        if(prev&&!p.selected&&p.activated===prev)changeActivation(p,null);
        if(prev){depart(prev.hovers,p);dispatch(p,prev,'hover',false,canceled)}
        if(x&&live(x)&&live(p)){
            p.hovered=x;join(p.hoverTargets,x);join(x.hovers,p);dispatch(p,x,'hover',true);
        }
    }
    function hoverRanked(p,x){
        const list=p.validHits;
        if(p.config.closestOnly!==false||!x||!list?.length){hover(p,x);return}
        if(!p.visitors)p.visitors=new Set(p.hovered?[p.hovered]:[]);
        const next=new Set(list.map(item=>item.x));
        for(const old of Array.from(p.visitors))if(!next.has(old))hover(p,null,false,old);
        for(const {x:target} of list)if(live(p))hover(p,target,false,null,true);
        if(p.visitors.has(x))p.hovered=x;
    }
    function transformHook(t,name){
        const contract=name==='OnDrop'||name==='get_canProcessOnDrop'?'IXRDropTransformer':'IXRGrabTransformer';
        return S.doc.types?.$callbacks?.[t.$type]?.[base+'Transformers.'+contract]?.[name]??
            S.doc.types?.[t.$type]?.['$'+name];
    }
    function transformCall(t,name,args){
        const id=transformHook(t,name);
        if(id!=null&&!t.$dead&&!t.$node?.dead)return S.run(id,[t,...args]);
        if(name==='get_canProcess')return live(t);
    }
    function link(x){
        if(x.linked)return;
        x.linked=true;
        for(const t of x.transformers)transformCall(t,'OnLink',[x]);
    }
    function handPose(p,x){
        if(p.config.rayAttach&&p.selected===x&&S.map[p.attach]){
            const w=S.world(S.map[p.attach]);
            return {position:w.p,rotation:w.q};
        }
        if(!p.cells)return p.pose;
        const anchor=p.cells.get(x),w=S.world(anchor?.$node||S.map[p.attach]||p.$node);
        return {position:w.p,rotation:w.q};
    }
    function beginGrab(x){
        if(!x.config.grab||x.selectors.length===0)return;
        const n=x.$node,w=S.world(n),a=x.selectors[0],b=x.selectors[1];
        if(!x.restore){
            x.restore=n.body?{kinematic:n.body.kinematic,gravity:n.body.gravity}:{};x.velocity=v();
            if(x.motion)grabs.begin(x);
            else if(n.body){setKinematic(n,true);n.body.velocity=v();n.body.angular=v()}
            x.originalScale=copy(n.s);
            if(x.pipeline){pipeline.changed(x,true);return}
            if(x.transformers){
                link(x);
                for(const t of x.transformers)transformCall(t,'OnGrab',[x]);
            }
        }
        if(x.pipeline){grabs.configure(x);pipeline.changed(x,false);return}
        if(x.transformers)for(const t of x.transformers)transformCall(t,'OnGrabCountChanged',
            [x,{position:copy(w.p),rotation:copy(w.q)},copy(n.s)]);
        if(b){
            const delta=sub(b.pose.position,a.pose.position);
            x.start={axis:unit(delta),distance:Math.max(.0001,len(delta)),center:scale(add(a.pose.position,b.pose.position),.5),
                p:copy(w.p),q:copy(w.q),s:copy(n.s)};
        }else{
            const hand=handPose(a,x);
            const authored=x.config.individualAttach?targeting.targetPoint(x,a):x.attach&&S.map[x.attach];
            const at=x.config.custom?custom(x,'GetAttachTransform',[a],null)?.$node||authored:authored;
            const target=at?S.world(at):w;
            const preserve=x.config.dynamic&&!x.config.individualAttach&&!a.config.socket;
            const qinv=inv(preserve&&x.motion?.matchAttachRotation!==false?hand.rotation:target.q);
            let point=target.p;
            if(preserve&&x.motion?.matchAttachPosition!==false){
                point=hand.position;
                if(x.motion?.snapToColliderVolume){
                    let closest=Infinity;
                    for(const id of colliderIds(x)){
                        const node=S.map[id];
                        for(const c of node?.shapes||[])if(c.enabled&&!c.d2&&!c.trigger){
                            const candidate=S.physics.closest(S.physics.shape(node,c),hand.position);
                            const d=len(sub(hand.position,candidate));
                            if(d<closest){point=candidate;closest=d}
                        }
                    }
                }
            }
            x.start={p:rotate(qinv,sub(w.p,point)),q:product(qinv,w.q)};
        }
    }
    // Focus belongs to the selecting interaction group and survives release.
    // Keep it independent of hover, selection and active-member arbitration.
    const focused=new Set();
    function possibleFocus(p,x){
        return !!(p?.group&&x&&x.focusMode&&(p.config.layers&x.config.layers));
    }
    function leave(g,x,canceled=false){
        if(!x||!g||!x.focusing.includes(g))return;
        const p=g.focusInteractor;
        const manager=managers.resolve(p,false);
        const args={interactionGroup:g,interactorObject:p,interactableObject:x,manager,isCanceled:+canceled};
        focused.delete(g);
        for(let group=g;group;group=group.group)if(group.focusInteractable===x&&group.focusInteractor===p)
            group.focusInteractable=group.focusInteractor=null;
        depart(x.focusing,g);
        custom(x,'OnFocusExiting',[args]);
        notify(x,'OnFocusExited',args);
        if(!x.focusing.length)x.firstGroup=null;
        if(manager){
            if(manager.lastFocused===x)manager.lastFocused=null;
            S.broadcast(manager.focusLost,[args]);
        }
    }
    function cancelFocus(x,canceled=true){
        for(const g of x.focusing.slice().reverse())leave(g,x,canceled);
    }
    function focus(p,x,force=false){
        const g=p?.group;
        if(!g||!live(g)||!live(p)||!live(x)||(!force&&!possibleFocus(p,x))||x.focusing.includes(g))return;
        if(g.focusInteractable)leave(g,g.focusInteractable);
        if(x.focusMode===1)cancelFocus(x,false);
        if(!live(x)||!live(g)||!live(p)||g.focusInteractable)return;
        const manager=managers.resolve(p,false);
        const args={interactionGroup:g,interactorObject:p,interactableObject:x,manager};
        for(let group=g;group;group=group.group){
            group.focusInteractable=x;group.focusInteractor=p;
        }
        focused.add(g);
        if(!x.focusing.length)x.firstGroup=g;
        join(x.focusing,g);
        custom(x,'OnFocusEntering',[args]);
        if(g.focusInteractable!==x)return;
        notify(x,'OnFocusEntered',args);
        if(manager&&g.focusInteractable===x){
            manager.lastFocused=x;
            S.broadcast(manager.focusGained,[args]);
        }
    }
    function clearInvalid(){
        for(const g of Array.from(focused)){
            const x=g.focusInteractable,p=g.focusInteractor;
            if(!x||!p){focused.delete(g);continue}
            if(!live(g)||!live(x)||p.$node.dead){leave(g,x,true);continue}
            if(!possibleFocus(p,x)||p.pressed&&p.selected!==x&&!p.cells?.has(x))leave(g,x);
        }
    }
    function focusCall(name,x,args){
        const [a,b]=args;
        switch(name){
            case 'get_focusMode':return x.focusMode;
            case 'set_focusMode':x.focusMode=a;return;
            case 'get_canFocus':return +(x.focusMode!==0);
            case 'get_isFocused':return +(x.focusing.length>0);
            case 'get_focusInteractable':return x.focusInteractable||null;
            case 'get_focusInteractor':return x.focusInteractor||null;
            case 'get_interactionGroupsFocusing':return x.focusing;
            case 'get_firstInteractionGroupFocusing':return x.firstGroup||null;
            case 'GetOldestInteractorFocusing':return a?.focusing[0]||null;
            case 'get_lastFocused':return x.lastFocused||null;
            case 'CanFocus':case 'IsFocusPossible':return +possibleFocus(a,b);
            case 'FocusEnter':case 'FocusEnterUnconditionally':return focus(a,b,name==='FocusEnterUnconditionally');
            case 'FocusExit':case 'FocusCancel':return leave(a,b,name==='FocusCancel');
            case 'CancelInteractableFocus':return cancelFocus(a);
            case 'add_focusGained':case 'remove_focusGained':case 'add_focusLost':case 'remove_focusLost':{
                const key=name.slice(name.indexOf('_')+1);
                x[key]=S.combine(x[key],a,name.startsWith('remove_'));return;
            }
            case 'OnFocusEntering':case 'OnFocusExiting':
                if(x.$role==='interactionGroup'){
                    if(name==='OnFocusEntering'){x.focusInteractable=a.interactableObject;x.focusInteractor=a.interactorObject}
                    else if(x.focusInteractable===a.interactableObject)x.focusInteractable=x.focusInteractor=null;
                }
                return;
            case 'OnFocusEntered':case 'OnFocusExited':return callback(x,name,a);
            default:return {signals:x.events,key:name.slice(4)};
        }
    }
    function select(p,x,canceled=false,leaving=null,validated=false){
        if(x&&!managers.paired(p,x))return;
        if(leaving&&!p.cells&&p.selected!==leaving)return;
        if(p.cells?x&&p.cells.has(x):p.selected===x)return;
        const old=p.cells?(x?null:leaving||p.selected):p.selected;
        if(old&&p.cells&&!p.cells.has(old))return;
        if(old){
            if(p.cells)p.cells.delete(old);
            depart(p.selectTargets,old);
            p.selected=p.cells?.keys().next().value||null;p.adjustment=null;p.scaleValue=0;
            if(p.activated===old)changeActivation(p,null,canceled);
            if(!old.config.managedGrab)depart(old.selectors,p);
            managers.select(p,old,false);
            targeting.restoreRay(p,old);
            if(!old.config.managedGrab&&old.selectors.length){
                if(old.config.reinitialize)targeting.dynamic(old,old.selectors[0],true);
                beginGrab(old);
            }
            else if(old.restore){
                const body=old.$node.body;
                if(old.motion)grabs.detach(old,canceled);
                else if(body){
                    setKinematic(old.$node,old.restore.kinematic);
                    body.gravity=old.config.forceGravity?1:old.restore.gravity;
                    if(!canceled&&!body.kinematic&&old.config.throw)body.velocity=scale(old.velocity,old.config.velocityScale||1);
                }
                old.restore=null;
                if(old.pipeline)pipeline.drop(old,{interactorObject:p,interactableObject:old,
                    manager:managers.resolve(p,false),isCanceled:+canceled});
            }
            if(p.config.socket)p.cooldown=S.time.time+(p.config.delay||0);
            try{dispatch(p,old,'select',false,canceled)}
            finally{targeting.exited(p,old)}
        }
        if(!x||!live(x)||!live(p)||!validated&&(p.config.select===false||!eligible(x,p,'select')))return;
        if((x.config.teleport||x.config.climb)&&S.locomotion&&!S.locomotion.selectable(x,p))return;
        // ResolveExistingSelect runs after policy checks on every entry
        // path, including prevalidated ray/direct selections. The exiting
        // owner receives its normal release before the next owner enters.
        if(x.selectors.includes(p))return;
        if(!x.config.multiple&&x.selectors.length){
            for(const owner of x.selectors.slice())select(owner,null,false,x);
            // A release listener can deactivate, destroy or reselect a target.
            if(!live(x)||!live(p)||!managers.paired(p,x)||x.selectors.length||!p.cells&&p.selected)return;
        }
        if(p.cells){
            const point=S.component(S.map[p.attach]||p.$node,'Transform');
            const attach=custom(p,'GetAttachTransform',[x],point);
            if(!attach||attach.$node.dead)return;
            p.cells.set(x,attach);
        }
        if(!p.selected)p.firstSelected=x;
        p.selected=p.selected||x;
        join(p.selectTargets,x);
        if(!x.config.managedGrab){
            if(!x.selectors.length)x.firstSelector=p;
            join(x.selectors,p);
        }
        managers.select(p,x,true);
        if(!x.config.managedGrab){
            targeting.dynamic(x,p);
            beginGrab(x);
        }
        targeting.selected(p,x);
        dispatch(p,x,'select',true);
        targeting.afterRay(p,x);
        if(p.group&&(p.selected===x||p.cells?.has(x)))focus(p,x);
    }
    function between(a,b){
        const d=clamp(dot(a,b),-1,1);
        if(d>.999999)return q();
        let axis=cross(a,b);
        if(len(axis)<1e-6)axis=cross(a,Math.abs(a.x)<.9?v(1):v(0,1));
        return axisAngle(Math.acos(d)*deg,axis);
    }
    function moveGrab(x,phase=1){
        if(!live(x))return;
        if(x.pipeline)pipeline.flush(x);
        if(x.pipeline?.dropped)pipeline.finish(x,phase);
        if(!x.restore||!x.selectors.length)return;
        if(x.pipeline){pipeline.move(x,phase);return}
        const a=handPose(x.selectors[0],x),b=x.selectors[1]&&handPose(x.selectors[1],x),n=x.$node,w=S.world(n),cfg=x.config,from=x.start;
        let position,rotation;
        if(!b){
            if(S.rig)S.rig.manipulation.one(x,x.selectors[0]);
            position=add(a.position,rotate(a.rotation,from.p));rotation=product(a.rotation,from.q);
        }else{
            const delta=sub(b.position,a.position),change=len(delta)/from.distance-1;
            const turn=cfg.rotation?between(from.axis,unit(delta)):q();
            let ratio=1;
            if(cfg.scale&&Math.abs(change)>=(cfg.threshold||0)){
                const multiplier=cfg.multiplier===undefined?1:cfg.multiplier;
                const startScale=Math.max(.000001,len(x.originalScale))/Math.max(.000001,len(from.s));
                ratio=clamp(1+change*multiplier,(cfg.minScale||.01)*startScale,(cfg.maxScale||100)*startScale);
            }
            if(cfg.scale)n.s=scale(from.s,ratio);
            position=add(scale(add(a.position,b.position),.5),rotate(turn,scale(sub(from.p,from.center),ratio)));
            rotation=product(turn,from.q);
        }
        if(x.transformers){
            const out={pose:{position,rotation},size:copy(n.s)};
            const transformers=b&&x.multi.length?x.multi:x.single;
            for(const t of transformers){
                if(transformCall(t,'get_canProcess',[]))
                    transformCall(t,'Process',[x,1,S.ref(out,'pose'),S.ref(out,'size')]);
            }
            position=out.pose.position;rotation=out.pose.rotation;
            if(cfg.trackScale!==false)n.s=copy(out.size);
        }
        if(x.motion){grabs.step(x,position,rotation,n.s);return}
        if(cfg.position!==false)S.move(n,position);
        if(cfg.rotation!==false)S.turn(n,rotation);
        if(S.time.deltaTime>0)x.velocity=scale(sub(S.world(n).p,w.p),1/S.time.deltaTime);
    }
    function distance(point,b){
        return len(sub(point,S.physics.closest(b,point)));
    }
    function targetFor(p,n,collider){
        for(const x of targets)if(live(x)&&(collider?x.colliders.includes(collider):colliderIds(x).includes(n.id))&&(x.config.layers&p.config.layers)&&
            (!p.config.gaze||x.config.allowGazeInteraction)&&eligible(x,p,'hover'))return x;
        return null;
    }
    function uiHover(p,next){
        if(S.ui?.xr?.isTracked(p))return;
        if(p.uiTarget===next)return;
        const old=p.uiTarget;p.uiTarget=next;
        if(old)emit(p,'uiHoverExited',{interactorObject:p,uiObject:S.component(old,'GameObject'),deviceModel:{isScrollable:0}});
        if(next){
            let t=next;
            while(t&&!t.scroll)t=S.map[t.parent];
            emit(p,'uiHoverEntered',{interactorObject:p,uiObject:S.component(next,'GameObject'),deviceModel:{isScrollable:+!!t}});
        }
    }
    // This interactor belongs to a climb provider. It never consumes a
    // hand slot or a tap. A lost grip must not trigger assisted travel.
    function restoreVolume(p){
        const prior=p.volumePolicy;
        if(!prior)return;
        p.volumePolicy=null;
        prior.target.assisted=false;prior.target.delay=prior.delay;prior.target.poll=prior.poll;
    }
    function climbAssist(provider,grip,canceled){
        for(const p of pointers){
            if(!p.config.climbAssist||!live(p))continue;
            const bound=p.climbProvider||Array.from(S.locomotion.providers).find(c=>c.role==='climb'&&live(c));
            if(bound!==provider)continue;
            const old=p.hovered;
            let target=grip?.climbAssistanceTeleportVolume;
            if(!live(target)||!target.anchorTransforms||!(target.config.layers&p.config.layers))target=null;
            if(old===target)continue;
            if(old&&!grip&&!canceled&&live(old)&&old.destinationAnchor){
                if(old.teleportTrigger<=1){select(p,old);select(p,null)}
                else{changeActivation(p,old);changeActivation(p,null)}
            }
            hover(p,null,canceled);restoreVolume(p);
            if(target&&p.config.hover!==false){
                if(p.config.delay!==undefined){
                    p.volumePolicy={target,delay:target.delay,poll:target.poll};
                    target.assisted=true;target.delay=p.config.delay;target.poll=p.config.poll;
                }
                hover(p,target);
            }
        }
    }
    function release(p,reason){
        if(p.velocityTracker){
            S.run(velocity.reset,[p.velocityTracker]);
            p.velocityRoot=null;
        }
        p.waitRelease=false;p.dwell=null;p.candidates=p.currentHit=p.validHits=null;p.linePath=null;p.panelTarget=null;p.pokeSample=null;
        p.activationInput=p.pressed=false;p.prevTip=p.armed=null;uiHover(p,null);p.uiNear=false;changeActivation(p,null,reason);p.teleHit=null;
        if(p.cells){
            for(const item of Array.from(p.cells.keys()))select(p,null,reason,item);
            for(const item of Array.from(p.visitors))hover(p,null,reason,item);
        }else{select(p,null,reason);hover(p,null,reason)}
        restoreVolume(p);p.near=p.poke=false;
    }
    // XRPokeFilter uses the pokable's attach transform, with a positive
    // poke axis pointing into the object. Latch a valid front-side approach
    // until the contact releases. A hand appearing behind the plane cannot fire.
    function assignPoke(provider,x){
        if(provider.pokeInteractable===x)return;
        const old=provider.pokeInteractable;
        if(old?.provider===provider){
            filters.provider(old,null);
            old.filter=null;
        }
        provider.pokeInteractable=x;
        provider.pokeCollider=S.component(provider.$node,'Collider')||null;
        if(!x)return;
        filters.provider(x,provider);
        x.filter={...provider.pokeTemplate,attach:x.attach||x.$node.id};
    }
    function pokeTest(provider,p,x){
        if(p.pokeSample?.target?.$node===x.$node&&provider===x.provider)
            return +!!p.pokeSample.meetsRequirements;
        const collider=provider.pokeCollider||x.colliders?.[0];
        if(!collider?.shape||!collider.shape.enabled||collider.$dead)return 0;
        const tip=S.world(S.map[p.attach]||p.$node).p;
        return +nativeContact(p,x,S.physics.shape(collider.$node,collider.shape),tip,provider);
    }
    function nativeContact(p,x,box,tip,provider=x.provider){
        let f=x.filter;
        if(!f||provider&&!live(provider))return !p.config.needsFilter;
        const collider=provider?.pokeCollider;
        if(collider?.shape&&box.source.component!==collider)
            box=S.physics.shape(collider.$node,collider.shape);
        if(provider?.profile){
            const settings=S.settingsValue(provider.profile,provider.pokeConfiguration);
            if(!settings)return false;
            f={...f,direction:settings.pokeDirection,offset:settings.interactionDepthOffset,
                angle:settings.enablePokeAngleThreshold?settings.pokeAngleThreshold:180};
        }
        if(!f.direction)return false;
        const attach=S.world(S.map[f.attach]||x.$node);
        const k=(f.direction-1)%3;
        const axis=rotate(attach.q,scale([v(1),v(0,1),v(0,0,1)][k],f.direction<4?-1:1));
        const offset=(p.config.pokeRadius||0)+(f.offset||0);
        const distance=dot(axis,sub(tip,attach.p))-offset;
        const previous=p.prevTip,velocity=previous?sub(tip,previous):v();
        if(p.armed!==x)p.armed=null;
        if(f.angle>=180||!p.armed&&previous&&
            dot(axis,sub(previous,attach.p))>offset&&len(velocity)>.01*S.time.unscaledDeltaTime&&
            -dot(unit(velocity),axis)>Math.cos(f.angle*M.rad))p.armed=x;
        const half=box.h[['x','y','z'][k]];
        const depth=half+Math.max(0,dot(axis,sub(attach.p,box.center)));
        const pressed=p.armed===x&&distance<depth*.025;
        if(S.feedback)p.pokeSample=S.feedback.contact(x,tip,axis,attach.p,distance,depth,p.armed===x,pressed,f.offset);
        if(!pressed&&p.selected===x)p.armed=null;
        return pressed;
    }
    function nearTarget(p,boxes,point){
        const c=p.config,mask=c.nearMask??c.mask,trigger=c.nearTriggers??c.triggers??2;
        const cast=c.nearFar&&S.rig?.query(p,false,point);
        if(cast)point=cast.origin;
        let hit=null,x=null,nearest=Infinity;
        const candidates=c.nearOrder!=null||targeting.canProcess(p.targetFilter)?[]:null;
        for(const b of boxes){
            if(b.d2)continue;
            if(cast){if(!cast.colliders.includes(b.source.component))continue}
            else if(!(mask&(1<<b.n.layer))||b.source.trigger&&(trigger===1||
               trigger===0&&S.doc.queriesHitTriggers===false))continue;
            const item=targetFor(p,b.n,b.source.component);
            if(!item||c.needsFilter&&(!item.filter||item.provider&&!live(item.provider))||c.mode===3&&!c.nativePoke&&item.config.grab)continue;
            const d=distance(point,b);
            if(!cast&&d>c.radius)continue;
            if(candidates){candidates.push({x:item,hit:b,nearest:d});continue}
            if(d>=nearest)continue;
            nearest=d;x=item;hit=b;
        }
        if(candidates?.length){
            const first=(p.candidates=targeting.nearOrder(p,candidates))[0];
            if(first)return first;
        }
        return {x,hit,nearest};
    }
    const velocity=S.doc.types?.$xrVelocity;
    function movePoke(p,tip){
        const follow=S.map[p.attach]||p.$node;
        S.move(follow,tip.position);S.turn(follow,tip.rotation);
        if(!velocity||p.config.managedPoke)return;
        if(!p.velocityTracker)
            p.velocityTracker=S.make(base+'Attachment.AttachPointVelocityTracker',velocity.constructor,[],-1);
        let root=null;
        for(let n=p.$node;n;n=S.map[n.parent])if(n.raw.xrSpace){
            root=S.map[S.doc.xr.space]||n;
            break;
        }
        p.velocityRoot=root;
        S.run(velocity.sample,[p.velocityTracker,S.component(follow,'Transform'),
            root?S.component(root,'Transform'):null]);
    }
    function pokeSpeed(p,name){
        if(!p.velocityTracker)return v();
        const value=S.run(velocity[name],[p.velocityTracker]);
        const root=p.velocityRoot;
        return root&&!root.dead?rotate(S.unityWorld(root).q,value):value;
    }
    // The hand supplies the fingertip pose. XRI owns its continuity test,
    // choice of overlap vs sweep, snap-volume policy, target filter and the
    // finger velocity tracker. Keep the UI pass on the same live settings.
    function pokeSettings(p){
        if(p.config!==p.pokeSettings)p.config=p.pokeSettings={...p.config};
        const c=p.config;
        // Disabling UI interaction unregisters the XRI pointer but leaves
        // UI Toolkit's stationary hover until the pen sends another ray.
        if(!live(p)||!managers.ready(p)||!S.panelSpace?.managed())
            S.panelSpace?.cancelOwner(p);
        c.ui=!!p.m_EnableUIInteraction;c.clickDown=!!p.m_ClickUIOnDown;
        c.needsFilter=!!p.m_RequirePokeFilter;
        c.mask=p.m_PhysicsLayerMask;c.triggers=p.m_PhysicsTriggerInteraction;
        c.radius=p.m_PokeHoverRadius;c.pokeRadius=p.m_PokeInteractionOffset;
        c.width=p.m_PokeWidth;c.selectWidth=p.m_PokeSelectWidth;c.depth=p.m_PokeDepth;
        c.snapVolumes=p.m_SnapVolumeInteraction;c.documents=p.m_UIDocumentTriggerInteraction;
    }
    function pokePose(p){
        const c=p.config,slot=slotFor(p);
        const point=S.map[p.attach]||p.$node;
        const tip=S.spatial.pose(c.source,10);
        if(tip&&slot?.Tracked&&!slot.Canceled){
            // Start the velocity history at acquisition. Crossing out of
            // the back of a control also begins a fresh approach. Neither
            // motion is a stroke toward the front of the surface.
            const ui=S.ui?.slots[c.source];
            const plane=ui?.direct&&ui.owner===p?ui.hit:null;
            const returning=plane&&p.behindUI===plane.n&&plane.signed>0;
            p.behindUI=plane&&plane.signed<0?plane.n:null;
            const acquired=!p.pokeContinuous||p.trackingEpoch!==slot.trackingEpoch;
            p.trackingEpoch=slot.trackingEpoch;
            if((acquired||returning||p.leftContact)&&velocity){
                const tracker=p['<attachPointVelocityTracker>k__BackingField'];
                if(tracker?.$type===base+'Attachment.AttachPointVelocityTracker')S.run(velocity.reset,[tracker]);
            }
            p.leftContact=false;p.pokeContinuous=p.pokeTracked=true;
            if(!point.poseDriver){S.move(point,tip.position);S.turn(point,tip.rotation)}
        }else if(p.pokeTracked){
            p.pokeContinuous=false;p.behindUI=null;
            S.panelSpace?.cancelOwner(p);return;
        }
        return true;
    }
    function preparePoke(p){
        p.pokeReady=false;
        if(!trackedPose(p))return;
        const pose=S.world(S.map[p.attach]||p.$node);
        p.pose={position:copy(pose.p),rotation:copy(pose.q)};
        p.pokeSample=null;
        if(S.panelSpace)S.panelSpace.process(p,custom);
        else custom(p,'PreprocessInteractor',[1]);
        const hits=p.directHits||(p.directHits=[]);
        hits.length=0;
        custom(p,'GetValidTargets',[hits]);
        p.pokeReady=true;
    }
    function managedPoke(p){
        if(!p.pokeReady){release(p,true);return}
        const x=p.directHits[0];
        const over=x&&possibleInteraction(p,x,'hover')?x:null;
        p.candidates=p.validHits=over?[{x:over}]:[];
        p.near=!!over;
        // A poke's selection is driven by the interactable's filter, not
        // by crossing the edge of its hover volume. An unfiltered selection
        // can outlive hover when keepSelectedTargetValid is set.
        const old=p.selected,manual=!!p.m_IsPerformingManualInteraction;
        const active=manual||!p.blocked&&p.config.select!==false;
        const keep=old&&active&&possibleInteraction(p,old,'select')&&
            (manual||p.config.keep!==false||p.directHits.includes(old));
        if(old&&!keep)select(p,null,!live(old));
        // XRI clears departed hover targets, evaluates selection, then
        // enters hover. The filter resets travel on that final event.
        if(p.hovered&&p.hovered!==over){
            // A new physical stroke starts after leaving a 3D control.
            // Don't carry lateral exit velocity into the next approach.
            if(p.pokeContinuous&&!x)p.leftContact=true;
            hover(p,null);
        }
        const pressed=keep||active&&x&&x!==old&&possibleInteraction(p,x,'select');
        p.poke=p.pressed=!!pressed;
        const priority=!keep&&x&&p.config.priority&&managers.choose(p,[x]);
        if(!priority&&pressed&&!p.selected&&x)select(p,x,false,null,true);
        hover(p,over);
    }
    function nativePoke(p,boxes,tip){
        const c=p.config;
        if(!tip){release(p,true);return}
        const {x,hit}=nearTarget(p,boxes,tip.position);
        p.pokeSample=null;
        p.pose=copy(tip);
        movePoke(p,tip);
        if(!x)p.armed=null;
        p.pressed=p.poke=!!(x&&nativeContact(p,x,hit,tip.position));
        p.prevTip=copy(tip.position);p.near=!!x;
        if(p.selected&&(p.selected!==x||!p.pressed))select(p,null);
        hover(p,c.hover===false?null:x);
        if(x&&p.config.priority&&managers.choose(p,[x]))return;
        if(p.pressed&&!p.selected)select(p,x);
    }
    function pick(p,boxes,slot,tip,pinch){
        const c=p.config;
        p.candidates=p.validHits=null;
        if(tip&&c.mode!==2&&(!S.rig||S.rig.near(p))){
            const point=c.nearFar?pinch:tip.position;
            if(!p.selected&&c.nearOrder!=null&&S.map[p.attach]?.raw.xrAttach)S.move(S.map[p.attach],point);
            const result=nearTarget(p,boxes,point);
            if(result.x){result.near=true;return result}
        }
        if((c.mode===0||c.mode===2)&&(!S.rig||S.rig.far(p))){
            const multiple=c.closestOnly===false||c.nearFar&&targeting.canProcess(p.targetFilter);
            const hitList=S.rig?S.rig.cast(p,slot.Ray,boxes,multiple):
                multiple?S.physics.cast(slot.Ray,c.distance,c.mask,c.triggers??2,false,-Infinity,Infinity,boxes):
                    S.physics.raycast(slot.Ray,c.distance,c.mask,c.triggers??2,boxes);
            const hits=multiple?hitList:hitList?[hitList]:[];
            p.currentHit=hits[0]||null;
            const ordered=[],seen=new Set();
            for(const hit of hits){
                const volume=S.rig?.volumeFor(hit.collider);
                const x=volume?volume.interactable:targetFor(p,hit.collider.$node,hit.collider);
                if(!x){
                    // Even when several interactables can be targeted, an
                    // ordinary foreground collider occludes anything behind it.
                    if(!volume)break;
                    continue;
                }
                if(volume&&(!(x.config.layers&c.layers)||c.gaze&&!x.config.allowGazeInteraction||!eligible(x,p,'hover')))continue;
                if(seen.has(x))continue;
                seen.add(x);
                ordered.push({x,hit:volume?{...hit,point:S.rig.snapPoint(volume,hit.point,false)}:hit});
            }
            const valid=p.candidates=targeting.rank(p,ordered);
            if(c.closestOnly===false)p.validHits=valid;
            if(valid.length){
                if(c.nearFar)p.currentHit=valid[0].hit;
                return valid[0];
            }
            return {x:null,hit:p.currentHit};
        }
        return {x:null};
    }
    function slotFor(p){return S.rig?S.rig.slotFor(p):S.spatial.slots[p.config.source]}
    function selecting(p,slot){
        if(p.selectGesture)return p.selectGesture.recognized;
        return p.buttons?.press??(slot.Held||slot.Down);
    }
    function dwell(p,x,pressed){
        const c=p.config;
        if(!x||!c.hoverToSelect||c.gaze&&!x.config.allowGazeSelect){
            p.dwell=null;return !c.gaze&&pressed;
        }
        const now=S.time.unscaledTime;
        if(p.dwell?.target!==x)p.dwell={target:x,entered:now};
        const d=p.dwell,time=c.gaze&&x.config.overrideGazeTimeToSelect?x.config.gazeTimeToSelect:c.hoverTimeToSelect;
        if(pressed||now-d.entered<(time??.5))return pressed;
        if(d.selected===undefined)d.selected=now;
        const auto=c.gaze&&x.config.overrideTimeToAutoDeselectGaze?x.config.timeToAutoDeselectGaze:c.timeToAutoDeselect;
        return !c.autoDeselect||now-d.selected<(auto??1);
    }
    function canOverride(p,boxes,target){
        if(!live(p))return false;
        if(p.items)return p.items.some(c=>canOverride(c,boxes,target));
        const c=p.config,slot=slotFor(p);
        if(c.managedPoke)return p.pokeReady&&p.directHits.includes(target)&&possibleInteraction(p,target,'select');
        if(c.managedDirect||c.managedRay)return p.directReady&&p.pressed&&p.directHits.includes(target)&&possibleInteraction(p,target,'select');
        if(!slot||!slot.Tracked||slot.Canceled||c.select===false||c.socket)return false;
        const tip=S.spatial.pose(c.source,10),thumb=S.spatial.pose(c.source,5);
        const result=pick(p,boxes,slot,tip,tip&&thumb?scale(add(tip.position,thumb.position),.5):tip?.position);
        if(result.x!==target)return false;
        if(c.nativePoke){
            const armed=p.armed,pressed=nativeContact(p,target,result.hit,tip.position);
            p.armed=armed;
            return pressed;
        }
        return !!selecting(p,slot);
    }
    // A direct interactor may be driven by a SPECS hand, a controller
    // pose or application code. Only take over the pose when a source
    // actually tracks, and discard the swept interval across tracking loss.
    // The installed interactor performs overlap/sweep, trigger bookkeeping,
    // layer and target filtering, and sorting on its own PhysicsScene.
    // The hand is an input source. Sample points, shape casts, UI ordering,
    // dwell timers, select policy and far attachment run in XRI's C# code.
    function raySettings(p){
        if(p.config!==p.raySettings)p.config=p.raySettings={...p.config};
        const c=p.config;
        c.ui=!!p.m_EnableUIInteraction;c.blockUI=!!p.m_BlockUIOnInteractableSelection;
        c.selectActionTrigger=p.m_SelectActionTrigger;c.hoverActivate=!!p.m_AllowHoveredActivate;
        if(!live(p)||!managers.ready(p)||!S.panelSpace?.managed())S.panelSpace?.cancelOwner(p);
        if(c.nearFar){
            const far=p.farCaster=p.m_FarInteractionCaster;
            p.nearCaster=p.m_NearInteractionCaster;
            p.interactionAttachController=p.m_InteractionAttachController;
            c.near=!!p.m_EnableNearCasting;c.far=!!p.m_EnableFarCasting;
            c.forceGrab=p.m_FarAttachMode===0;
            if(far){
                c.distance=far.m_CastDistance??c.distance;
                c.mask=far.m_RaycastMask??c.mask;
                c.triggers=far.m_RaycastTriggerInteraction??c.triggers;
                c.snapVolumes=far.m_RaycastSnapVolumeInteraction??c.snapVolumes;
            }
            return;
        }
        c.distance=p.m_MaxRaycastDistance;c.mask=p.m_RaycastMask;
        c.triggers=p.m_RaycastTriggerInteraction;c.lineType=p.m_LineType||0;c.sampleFrequency=p.m_SampleFrequency;
        c.cast=p.m_HitDetectionType||0;c.sphereRadius=p.m_SphereCastRadius;c.coneAngle=p.m_ConeCastAngle;
        c.closestOnly=!!p.m_HitClosestOnly;
        c.snapVolumes=p.m_RaycastSnapVolumeInteraction;
        c.forceGrab=!!p.m_UseForceGrab;c.manipulate=!!p.m_ManipulateAttachTransform;
        c.hoverToSelect=!!p.m_HoverToSelect;c.hoverTimeToSelect=p.m_HoverTimeToSelect;
        c.autoDeselect=!!p.m_AutoDeselect;c.timeToAutoDeselect=p.m_TimeToAutoDeselect;
        for(const k of ['velocity','acceleration','additionalGroundHeight','additionalFlightTime',
            'endPointDistance','endPointHeight','controlPointDistance','controlPointHeight'])
            c[k]=p['m_'+k[0].toUpperCase()+k.slice(1)];
        p.rayOrigin=p.m_RayOriginTransform?.$node||null;
    }
    function inputSettings(p){
        for(const key of readerNames){
            const field='m_'+(key.startsWith('ui')?'UI'+key.slice(2):key[0].toUpperCase()+key.slice(1));
            if(field in p)p[key]=p[field];
        }
        // An unassigned action reference has no backend on the glasses.
        // Leave manual, object, bypass and configured Input System readers intact.
        for(const reader of [p.uiPressInput,p.selectInput])
            if(reader)reader.$tracked=p;
    }
    function trackedPose(p){
        if(!live(p)||!managers.ready(p)||!p.$running)return false;
        if(p.sourceFrame!==S.time.frameCount){
            p.sourceFrame=S.time.frameCount;
            p.hasSource=!!(p.config.managedPoke?pokePose(p):rayPose(p));
        }
        return p.hasSource;
    }
    function rayPose(p){
        const c=p.config,slot=slotFor(p);
        if(slot?.Tracked&&!slot.Canceled&&slot.Ray){
            p.rayTracked=true;
            if(c.nearFar){
                const tip=S.spatial.pose(c.source,10),thumb=S.spatial.pose(c.source,5);
                const center=tip&&thumb?scale(add(tip.position,thumb.position),.5):tip?.position||slot.Point;
                S.rig.aim(p,slot,center);
            }else if(!p.$node.poseDriver&&(!c.rayOrigin||p.rayOrigin===p.$node)){
                S.move(p.$node,slot.Ray.origin);
                S.turn(p.$node,M.look(slot.Ray.direction));
            }
        }else if(p.rayTracked&&!p.m_IsPerformingManualInteraction){
            S.panelSpace?.cancelOwner(p);return;
        }
        return true;
    }
    function prepareRay(p){
        const c=p.config;
        p.directReady=false;p.currentHit=null;
        if(!trackedPose(p))return;
        if(S.panelSpace)S.panelSpace.process(p,custom);
        else custom(p,'PreprocessInteractor',[1]);
        const hits=p.directHits||(p.directHits=[]);
        hits.length=0;
        custom(p,'GetValidTargets',[hits]);
        p.currentHit=c.nearFar?p.m_FarRayCastHits?.[0]||null:
            p.m_RaycastHitsCount>0?p.m_RaycastHits[0]:null;
        p.hitPoint=p.currentHit?.point||null;
        p.pressed=c.select!==false&&!!custom(p,'get_isSelectActive',[],0);
        const w=S.world(S.map[p.attach]||p.$node);
        p.pose={position:copy(w.p),rotation:copy(w.q)};
        p.directReady=true;
    }
    function prepareDirect(p){
        const c=p.config,slot=slotFor(p);
        p.directReady=false;
        if(!live(p)||!managers.ready(p)||!p.$running)return;
        const tracked=slot?.Tracked&&!slot.Canceled;
        const at=S.map[p.attach]||p.$node;
        if(tracked){
            const tip=S.spatial.pose(c.source,10),thumb=S.spatial.pose(c.source,5);
            const point=tip&&thumb?scale(add(tip.position,thumb.position),.5):tip?.position||slot.Point;
            const palm=S.spatial.pose(c.source,1);
            if(!p.$node.poseDriver&&!at.poseDriver&&point){
                S.move(p.$node,point);
                S.turn(p.$node,palm?.rotation||slot.Rotation);
            }
            p.directTracked=true;
        }else if(p.directTracked&&!p.m_IsPerformingManualInteraction){
            p.m_FirstFrame=1;
            return;
        }
        const pose=S.world(at);
        p.pose={position:copy(pose.p),rotation:copy(pose.q)};
        custom(p,'PreprocessInteractor',[1]);
        p.pressed=c.select!==false&&!!(p.m_IsPerformingManualInteraction||
            (c.managedInput?custom(p,'get_isSelectActive',[],0):selecting(p,tracked?slot:{})));
        const hits=p.directHits||(p.directHits=[]);
        hits.length=0;
        custom(p,'GetValidTargets',[hits]);
        p.directReady=true;
    }
    function direct(p){
        if(!p.directReady){release(p,true);return}
        p.near=p.config.nearFar?(p.m_SelectedTargetCastSource||p.m_ValidTargetCastSource)===1:!p.config.managedRay;
        p.poke=false;
        const seen=p.directHits;
        const selected=p.selected;
        if(selected&&(!p.pressed||!possibleInteraction(p,selected,'select')||
            !p.m_IsPerformingManualInteraction&&!p.config.keep&&!seen.includes(selected))){
            select(p,null,!live(selected));
            // Exiting can reset dwell, sticky and toggle state. Re-read
            // XRI's logical state before considering a new selection.
            if(p.config.managedInput)p.pressed=activeInput(p,'select');
        }
        const hoverable=[],selectable=[];
        for(const x of seen){
            if(possibleInteraction(p,x,'hover'))hoverable.push({x});
            if(possibleInteraction(p,x,'select'))selectable.push(x);
        }
        p.candidates=p.validHits=hoverable;
        hoverRanked(p,hoverable[0]?.x||null);
        const priority=p.config.priority&&managers.choose(p,selectable);
        if(!priority&&p.pressed&&!p.selected&&selectable.length)select(p,selectable[0],false,null,true);
        if(p.config.managedRay||p.config.managedInput)return;
        const activate=p.activationInput||p.buttons?.activate||p.activateGesture?.recognized;
        changeActivation(p,activate?activationTarget(p):null);
    }
    function sample(p,boxes){
        if(p.config.managedDirect||p.config.managedRay)return direct(p);
        if(p.config.managedPoke&&!S.ui?.slots[p.config.source]?.hit?.n)return managedPoke(p);
        const c=p.config,slot=slotFor(p);
        if(p.m_IsPerformingManualInteraction&&p.selected&&live(p)&&live(p.selected)&&managers.paired(p,p.selected)){
            if(!slot?.Tracked||slot.Canceled)return;
        }
        if(!live(p)||!slot||!slot.Tracked||slot.Canceled||!managers.ready(p)){release(p,true);return}
        const tip=S.spatial.pose(c.source,10),thumb=S.spatial.pose(c.source,5),palm=S.spatial.pose(c.source,1);
        const ui=S.ui&&S.ui.slots[c.source];
        p.currentHit=null;
        const uiOwner=c.ui!==false&&ui&&ui.owner===p;
        uiHover(p,uiOwner&&ui.hit?ui.hit.n:null);
        p.uiNear=!!(uiOwner&&ui.direct);
        // A world-space UIDocument participates in both UI events and
        // XRI. Retain ownership while dragging within the same panel.
        const panel=uiOwner&&ui.hit?.panelTarget;
        const target=live(panel)&&(panel.config.layers&c.layers)?panel:null;
        if(p.panelTarget&&target!==p.panelTarget){
            select(p,null,true);hover(p,null,true);p.panelTarget=p.pokeSample=null;
        }
        if(target&&(!p.selected||p.selected===target)){
            p.panelTarget=target;p.near=ui.direct;p.poke=!!ui.poke;p.pressed=!!ui.held;
            p.pose=ui.direct&&tip?copy(tip):{position:copy(ui.hit.point),rotation:copy(slot.Rotation)};
            if(c.nativePoke&&tip){
                movePoke(p,tip);
                p.prevTip=copy(tip.position);
                if(S.feedback&&target.filter&&ui.direct){
                    const axis=scale(ui.hit.normal,-1);
                    p.pokeSample=S.feedback.contact(target,tip.position,axis,ui.hit.point,ui.hit.signed,c.depth||.035,!!ui.armed,p.poke);
                }
            }
            hover(p,c.hover===false?null:target);
            if(!p.pressed&&p.selected)select(p,null);
            if(!c.priority||!managers.choose(p,[target]))select(p,p.pressed?target:null);
            return;
        }
        if(!p.selected&&c.ui!==false&&ui&&(ui.capture||ui.scroll||ui.hit)){
            if(c.nativePoke&&tip){
                movePoke(p,tip);
                p.armed=null;p.prevTip=copy(tip.position);
            }
            p.pressed=!!ui.held;
            changeActivation(p,null);hover(p,null);p.near=p.poke=false;return;
        }
        if(c.managedPoke)return managedPoke(p);
        if(c.nativePoke){nativePoke(p,boxes,tip);return}
        if(c.rayAttach)targeting.beforeRay(p,slot);
        let x=p.selected,press=p.m_IsPerformingManualInteraction||selecting(p,slot);
        const pinch=tip&&thumb?scale(add(tip.position,thumb.position),.5):tip?.position;
        p.hitPoint=p.teleHit=null;
        if(x&&(!live(x)||p.near&&!tip||!eligible(x,p,'select'))){release(p,true);return}
        if(x&&(c.mode===2||c.closestOnly===false)&&c.keep!==false&&!x.config.teleport)pick(p,boxes,slot,tip,pinch);
        if(x&&(c.keep===false||x.config.teleport)){
            const matched=pick(p,boxes,slot,tip,pinch);
            if(x.config.teleport&&matched.x===x&&!matched.near){
                p.teleHit=matched.hit;p.reach=matched.hit.travel??matched.hit.distance;p.hitPoint=matched.hit.point;
            }
            if(matched.x!==x){select(p,null,!!x.config.teleport);x=null}
        }
        if(x){
            if(p.poke)press=boxes.some(box=>colliderIds(x).includes(box.n.id)&&distance(tip.position,box)<=c.pokeRadius*1.45);
        }else{
            p.near=p.poke=false;
            const pickInfo=pick(p,boxes,slot,tip,pinch);
            x=pickInfo.x;
            if(pickInfo.near){
                p.near=true;
                p.poke=!!((c.poke||c.mode===3)&&!x.config.grab&&pickInfo.nearest<=c.pokeRadius);
                if(p.poke||c.mode===3)press=p.poke;
            }else if(x){
                p.reach=pickInfo.hit.travel??pickInfo.hit.distance;p.hitPoint=pickInfo.hit.point;
                if(x.config.teleport)p.teleHit=pickInfo.hit;
            }
        }
        if(c.hoverToSelect||c.gaze)press=dwell(p,x,press);
        const force=x&&targeting.forceGrab(x,p);
        const snap=!p.near&&press&&pinch&&force;
        const at=p.near?(p.poke?tip.position:pinch):snap?pinch:
            x?p.hitPoint||(c.lineType&&S.rig?S.rig.paths.at(S.rig.paths.path(p,slot.Ray),p.reach):
                add(slot.Ray.origin,scale(slot.Ray.direction,p.reach))):slot.Point;
        p.pose={position:copy(at),rotation:copy(p.near&&palm?palm.rotation:slot.Rotation)};
        if(S.rig)S.rig.manipulation.apply(p,slot);
        const follow=S.map[p.attach]||p.$node;
        if(c.rayAttach&&follow!==p.$node){
            if(x&&(p.selected?p.rayLocked:force)){
                const w=S.world(follow);
                p.pose={position:copy(w.p),rotation:copy(w.q)};
            }else if(p.selected||press&&x){
                S.move(follow,p.pose.position);S.turn(follow,p.pose.rotation);
            }
        }else if(!c.gaze||follow!==p.$node){S.move(follow,p.pose.position);S.turn(follow,p.pose.rotation)}
        p.pressed=c.select!==false&&!!press;
        hoverRanked(p,c.hover===false?null:x||null);
        if(!press&&p.selected)select(p,null);
        const byPriority=c.priority&&managers.choose(p,p.candidates?.map(hit=>hit.x)||(x?[x]:[]));
        if(!byPriority&&press&&!p.selected&&x)select(p,x);
        const request=p.activationInput||p.buttons?.activate||p.activateGesture&&p.activateGesture.recognized;
        changeActivation(p,request?activationTarget(p):null);
    }
    function activeInput(p,kind){
        if(!live(p)||p.config[kind]===false)return false;
        if(p.config.socket)return !!p.config.active;
        if(kind==='hover'||p.config.managedPoke)return !p.blocked;
        if(p.config.managedInput)return !!custom(p,'get_isSelectActive',[],0);
        return !!(p.m_IsPerformingManualInteraction||p.pressed||p.buttons?.press);
    }
    // Query APIs test policy even for a disabled or unregistered target.
    // The automatic interaction loop separately requires a live pair.
    function possibleInteraction(p,x,kind,manager=null){
        return !!(p&&x&&(p.config.layers&x.config.layers)&&eligible(x,p,kind,manager));
    }
    function request(p,x){
        if(possibleInteraction(p,x,'select'))select(p,x,false,null,true);
    }
    function manage(m,name,p,x){
        if(name.startsWith('CancelInter')){
            if(!managers.enrolled(p,m))return;
            if(name==='CancelInteractorSelection'){
                for(const item of p.cells?Array.from(p.cells.keys()):[p.selected])if(item)select(p,null,true,item);
            }else if(name==='CancelInteractableSelection'){
                for(const owner of p.selectors.slice())select(owner,null,true,p);
            }else if(name==='CancelInteractorHover'){
                for(const item of p.visitors?Array.from(p.visitors):[p.hovered])if(item)hover(p,null,true,item);
            }else if(name==='CancelInteractableHover'){
                for(const owner of p.hovers.slice())hover(owner,null,true,p);
            }
            return;
        }
        const kind=name.includes('Hover')?'hover':'select';
        if(name==='CanSelect'||name==='CanHover')return +(activeInput(p,kind)&&possibleInteraction(p,x,kind,m));
        if(name==='IsSelectPossible'||name==='IsHoverPossible')return +possibleInteraction(p,x,kind,m);
        if(!managers.registered(p,m)||!managers.registered(x,m))return;
        if(name==='SelectEnter'||name==='SelectEnterUnconditionally'){
            if(name==='SelectEnter'&&!possibleInteraction(p,x,'select'))return;
            select(p,x,false,null,true);
        }else if(name==='SelectExit'||name==='SelectCancel'){
            if(x.selectors.includes(p))select(p,null,name==='SelectCancel',x);
        }else if(name==='HoverEnter'||name==='HoverEnterUnconditionally'){
            if(name==='HoverEnter'&&!possibleInteraction(p,x,'hover'))return;
            if(!p.visitors)p.visitors=new Set(p.hovered?[p.hovered]:[]);
            hover(p,x,false,null,true);
        }else if(name==='HoverExit'||name==='HoverCancel'){
            if(x.hovers.includes(p))hover(p,null,name==='HoverCancel',x);
        }else throw Error('Unsupported XR manager operation '+name);
    }
    function baseSocket(p,name,x){
        if(!x)return 0;
        if(name==='CanHover')return +(p.config.hover!==false&&(p.config.hoverSocketSnapping||p.cooldown<=S.time.time));
        const selecting=p.cells?p.cells.has(x):p.selected===x;
        return +(p.config.select!==false&&(!p.selected&&!x.selectors.length||selecting&&x.selectors.length===1));
    }
    function socketAllows(p,name,x){
        const fallback=baseSocket(p,name,x);
        return S.truth(custom(p,name,[x],fallback));
    }
    // Use the actual trigger pairs, including compound children that belong
    // to the socket body. A socket without trigger volumes is still useful
    // for starting selections and explicit manager calls.
    function socketContacts(p,boxes,w){
        const triggers=boxes.filter(b=>!b.d2&&(b.n===p.$node||b.owner===p.$node)&&b.source.trigger);
        const contacts=new Set();
        for(const trigger of triggers)for(const b of boxes){
            if(b.d2||contacts.has(b.source.component)||!S.physics.allowed(trigger,b))continue;
            if(S.physics.penetration(trigger,b))contacts.add(b.source.component);
        }
        const radius=!p.config.monitorContacts&&!triggers.length?p.config.radius:0;
        return x=>live(x)&&(x.config.layers&p.config.layers)&&x.$node!==p.$node&&managers.paired(p,x)&&
            (x.colliders.some(c=>contacts.has(c))||radius>0&&len(sub(w.p,S.world(x.$node).p))<=radius);
    }
    function socketCandidates(p,contains){
        const candidates=[];
        for(const x of targets)if(contains(x))candidates.push({x});
        if(candidates.length>1&&!targeting.canProcess(p.targetFilter)){
            for(const item of candidates)item.d=targeting.toInteractor(item.x,p);
            candidates.sort((a,b)=>a.d-b.d);
        }
        return targeting.rank(p,candidates);
    }
    function socket(p,boxes){
        if(!live(p)||!managers.ready(p)){release(p,true);return}
        if(!p.config.active){release(p,false);return}
        const w=S.world(S.map[p.attach]||p.$node);
        p.pose={position:w.p,rotation:w.q};
        // A hover listener can move the candidate before selection. Check
        // current geometry again without running the ranking filters twice.
        let version=contactVersion,contains=socketContacts(p,boxes,w);
        function touching(x){
            if(version!==contactVersion){
                contains=socketContacts(p,S.physics.all(false),S.world(S.map[p.attach]||p.$node));
                version=contactVersion;
            }
            return contains(x);
        }
        const ranked=p.candidates=socketCandidates(p,contains);
        const valid=new Set(ranked.map(e=>e.x));
        for(const x of Array.from(p.cells.keys()))
            if(!live(x)||p.config.keep===false&&!valid.has(x)||!eligible(x,p,'select'))
                select(p,null,!live(x),x);
        for(const x of Array.from(p.visitors))
            if(!valid.has(x)||!eligible(x,p,'hover'))hover(p,null,!live(x),x);
        for(const {x} of ranked){
            if(!live(p)||!touching(x))continue;
            if(eligible(x,p,'hover'))hover(p,x);
            if(!p.config.priority&&!x.selectors.length&&touching(x))select(p,x);
        }
        if(p.config.priority)managers.choose(p,ranked.map(hit=>hit.x).filter(x=>live(p)&&touching(x)));
    }
    function matchesNow(g){
        const c=g.config;
        if(g.asset&&(!S.handShapes||!S.handShapes.matches(g.asset,c.source,g.reference)))return false;
        if(!S.spatial.matches(c.source,c.extended,c.curled,c.min,c.max,c.tolerance,c.knuckles))return false;
        for(const [first,second,min,max] of c.distances||[]){
            const a=S.spatial.pose(c.source,first),b=S.spatial.pose(c.source,second);
            if(!a||!b)return false;
            const d=len(sub(a.position,b.position));
            if(!(d>=min&&d<=max))return false;
        }
        return true;
    }
    function updateGesture(g){
        const c=g.config;
        const on=live(g)&&matchesNow(g);
        if(!on&&!g.recognized&&g.pending&&live(g)&&S.spatial.tracked(c.source)){
            g.missed=(g.missed||0)+S.time.unscaledDeltaTime;
            if(g.missed<=(c.dropout||0))return;
        }
        if(on===g.recognized){g.pending=false;g.elapsed=g.missed=0;return}
        // Only consecutive observations contribute time. Never count a
        // stalled frame preceding the pose or a paused dropout interval.
        if(g.pending&&!g.missed)g.elapsed+=S.time.unscaledDeltaTime;
        g.pending=true;g.missed=0;
        if(live(g)&&S.spatial.tracked(c.source)&&g.elapsed<(on?c.hold:c.release))return;
        g.pending=false;g.recognized=on;g.elapsed=0;emit(g,on?'entered':'exited');
    }
    function addHandComponent(n,type){
        if(n.components[type])throw Error('Duplicate hand driver '+type);
        if(type==='XR.Hands.XRHandTrackingEvents')attach(n,{handEvents:{type,side:0,phases:2}});
        else if(type==='XR.Hands.XRHandSkeletonDriver'){
            attach(n,{skeleton:{type,joints:[]}});
            n.skeleton.joints=[];n.skeleton.refs=[];
        }else if(type==='XR.Hands.XRHandMeshController')attach(n,{handMesh:{type}});
        else throw Error('Unknown XR Hands component '+type);
        return n.components[type];
    }
    function syncHandMesh(m){
        if(!live(m)||!m.renderer||!m.renderer.$node||m.renderer.$node.dead)return;
        const tracked=!!(S.spatial.subsystem.running&&live(m.tracker)&&S.spatial.tracked(m.tracker.config.side));
        if(tracked===m.tracked)return;
        m.tracked=tracked;
        if(tracked?m.show:m.hide)m.renderer.$node.visible=tracked;
    }
    function applySkeleton(rig,source){
        const hand=S.spatial.readHand(source);
        if(!hand)return;
        const wrist=hand[0];
        let base=wrist;
        // Palm and each metacarpal start a chain at the wrist. Missing input
        // joints leave their transform untouched, as in XRHandSkeletonDriver.
        for(let id=0;id<26;id++){
            if(id===1||id===2||id%5===1)base=wrist;
            const t=hand[id];
            if(!t)continue;
            const node=rig.joints[id];
            if(node&&!node.dead){
                const inverse=inv(base.rotation);
                node.p=id?rotate(inverse,sub(t.position,base.position)):copy(wrist.position);
                node.q=id?product(inverse,t.rotation):copy(wrist.rotation);
            }
            base=t;
        }
        const root=rig.root&&rig.root.$node;
        if(root&&!root.dead){root.p=add(wrist.position,rig.shift);root.q=copy(wrist.rotation)}
    }
    function handEvents(phase,system){
        for(const c of trackers.slice()){
            if(!live(c))continue;
            const source=c.config.side;
            const hand=source===1?system.leftHand:system.rightHand;
            const tracked=!!system.running&&S.spatial.tracked(source);
            if(c.tracked!==tracked){
                c.tracked=tracked;
                emit(c,tracked?'trackingAcquired':'trackingLost');
                emit(c,'trackingChanged',+tracked);
            }
            // XR Hands coalesces Dynamic + BeforeRender into one notification
            // at BeforeRender when the subscriber requested both phases.
            if(!live(c)||!tracked||!(c.config.phases&(1<<phase))||phase===0&&(c.config.phases&3)===3)continue;
            for(const rig of skeletons)if(live(rig)&&rig.tracker===c)applySkeleton(rig,source);
            emit(c,'jointsUpdated',{$type:'XR.Hands.XRHandJointsUpdatedEventArgs',
                hand:M.copy(hand),subsystem:system,'<subsystem>k__BackingField':system});
            emit(c,'poseUpdated',S.spatial.trackingPose(source,0));
        }
        for(const m of meshes)syncHandMesh(m);
    }
    function before(){
        if(pipeline)for(const x of targets)if(x.pipeline)moveGrab(x,3);
        process(3);
    }
    function fixed(dt){
        process(0);
        if(grabs)for(const x of targets)if(x.motion){
            if(x.pipeline&&live(x))pipeline.flush(x);
            grabs.fixed(x,dt);
        }
    }
    function tick(){
        managers.flush();
        for(const x of targets)if(live(x)){
            if(x.pipeline)pipeline.defaults(x);
            else if(x.transformers&&!x.linked)link(x);
        }
        for(const g of gestures.slice())updateGesture(g);
        if(!pointers.length){
            if(pipeline)for(const x of targets)if(x.pipeline)moveGrab(x);
            if(S.feedback)S.feedback.update(pointers);
            process(1);return;
        }
        for(const p of pointers){
            if(p.config.managedRay)prepareRay(p);
            else if(p.config.managedDirect)prepareDirect(p);
            else if(p.config.managedPoke)preparePoke(p);
        }
        let snapshot,version=-1;
        function currentShapes(){
            if(version!==contactVersion){
                snapshot=S.physics.all();
                version=contactVersion;
            }
            return snapshot;
        }
        if(S.rig){
            // Grouped sockets participate in the same arbitration as rays
            // and pokes. Standalone sockets get the remaining objects last.
            const inputs=pointers.filter(p=>!p.config.climbAssist&&(!p.config.socket||live(p.group)));
            S.rig.interact(inputs,p=>p.config.socket?socket(p,currentShapes()):sample(p,currentShapes()),p=>{
                release(p,true);
                // Keep approach history without pressing while a sibling owns
                // the group. A hand already behind a button cannot arm it.
                if(p.config.nativePoke)p.prevTip=copy(S.spatial.pose(p.config.source,10)?.position||null);
            },(p,target)=>canOverride(p,currentShapes(),target));
        }else for(const p of pointers.slice())if(!p.config.climbAssist&&!p.config.socket)sample(p,currentShapes());
        for(const p of pointers.slice())if(p.config.socket&&!live(p.group))socket(p,currentShapes());
        if(focused.size)clearInvalid();
        if(S.feedback)S.feedback.update(pointers,targets,filters);
        for(const x of targets)moveGrab(x);
        process(1);
    }
    // Setting a socket inactive then active within a callback must release
    // immediately. Waiting for the next tick keeps a stale grab transform.
    function deactivate(n,component=null){
        contactVersion++;
        managers.pause(n,component);
        if(n.snapVolume&&(!component||n.snapVolume===component))S.rig?.bindVolume(n.snapVolume,false);
        if(n.pointer&&(!component||n.pointer===component))S.ui?.xr?.disable(n.pointer);
        if(n.manager&&(!component||component===n.manager))managers.disabled(n.manager);
        if(n.interactionGroup&&(!component||component===n.interactionGroup)){
            for(const g of Array.from(focused))for(let parent=g;parent;parent=parent.group)
                if(parent===n.interactionGroup){leave(g,g.focusInteractable,true);break}
        }
        if(S.rig)S.rig.deactivate(n,component);
        if(n.tracker&&(!component||component===n.tracker))n.tracker.tracked=null;
        if(n.handMesh&&(!component||component===n.handMesh))n.handMesh.tracked=null;
        if(n.targetFilter&&(!component||component===n.targetFilter))targeting.deactivate(n.targetFilter);
        if(n.pointer&&(!component||component===n.pointer))release(n.pointer,true);
        if(n.target&&(!component||component===n.target)){
            cancelFocus(n.target);
            for(const p of pointers.slice()){
                if(p.selected===n.target||p.cells?.has(n.target))select(p,null,true,n.target);
                if(p.hovered===n.target||p.visitors?.has(n.target)){hover(p,null,true,n.target);restoreVolume(p)}
            }
        }
        for(const g of n.gestures||[])if(!component||component===g){
            if(g.recognized){g.recognized=false;emit(g,'exited')}
            g.pending=false;g.elapsed=g.missed=0;
        }
    }
    function detach(x){
        const n=x.$node;
        deactivate(n,x);
        managers.detach(x);
        if(S.rig)S.rig.detach(n,x);
        targeting.detach(x);
        if(n.targetFilter===x)n.targetFilter=null;
        else if(n.pointer===x){
            remove(pointers,x);
            n.pointer=null;
        }else if(n.target===x){
            if(x.pipeline)pipeline.dispose(x);
            if(x.linked)for(const t of x.transformers)transformCall(t,'OnUnlink',[x]);
            remove(targets,x);remove(controls,x);
            n.target=null;
        }
    }
    function dispose(n){
        if(n.pointer&&n.pointer.group?.focusInteractor===n.pointer)
            leave(n.pointer.group,n.pointer.group.focusInteractable,true);
        deactivate(n);
        managers.dispose(n);
        targeting.detach(n.targetFilter);targeting.detach(n.pointer);targeting.detach(n.target);
        if(haptics)haptics.dispose(n);
        if(n.handManager)S.spatial.managers.delete(n.handManager);
        if(n.tracker)remove(trackers,n.tracker);
        if(n.pointer)remove(pointers,n.pointer);
        if(n.target){
            if(n.target.markers)S.rig?.forgetMarkers(n.target);
            if(n.target.pipeline)pipeline.dispose(n.target);
            if(n.target.linked)for(const t of n.target.transformers)transformCall(t,'OnUnlink',[n.target]);
            remove(targets,n.target);remove(controls,n.target);
        }
        if(n.skeleton)remove(skeletons,n.skeleton);
        if(n.handMesh)remove(meshes,n.handMesh);
        for(const g of n.gestures||[])remove(gestures,g);
    }
    const pointerOptions={enableUIInteraction:'ui',clickUIOnDown:'clickDown',pokeDepth:'depth',
        pokeWidth:'width',pokeSelectWidth:'selectWidth',pokeHoverRadius:'radius',
        pokeInteractionOffset:'pokeRadius',requirePokeFilter:'needsFilter',enableNearCasting:'near',enableFarCasting:'far',
        nearCasterSortingStrategy:'nearOrder',sortNearTargetsAfterTargetFilter:'sortAfter',
        hitClosestOnly:'closestOnly',blockUIOnInteractableSelection:'blockUI',allowHover:'hover',allowSelect:'select',keepSelectedTargetValid:'keep',
        useForceGrab:'forceGrab',allowHoveredActivate:'hoverActivate'};
    function virtual(type,name,x,args){
        if(x?.config&&interfacePolicy(type,name))return call(type,name,x,args);
        const id=x?.config?.custom?S.doc.types?.[x.$type]?.['$'+name]:undefined;
        return id!=null?S.run(id,[x,...args]):call(type,name,x,args);
    }
    function call(type,name,x,args,generic){
        // Reachable C# implementations of XRI contracts get the same
        // dispatch whether called from game code or an input driver.
        const callbacks=x&&S.doc.types?.$callbacks?.[x.$type]?.[type];
        const implementation=callbacks&&(callbacks[name]??callbacks[name+'#'+args.length]);
        if(implementation!=null){
            const managedUI=x.config?.managedPoke||x.config?.managedRay;
            if(managedUI&&name==='UpdateUIModel'&&S.ui?.xr)
                return S.ui.xr.call(type,name,x,args);
            if(managedUI&&name==='OnUIHoverEntered')x.uiTarget=args[0]?.uiObject?.$node||null;
            if(managedUI&&name==='OnUIHoverExited')x.uiTarget=null;
            return S.run(implementation,[x,...args]);
        }
        if(x?.config&&interfacePolicy(type,name)){
            const kind=name==='CanHover'||name==='IsHoverableBy'?'hover':'select';
            return +(name.startsWith('Can')?sourceAllows(x,args[0],kind):targetAllows(x,args[0],kind));
        }
        const property=x&&S.doc.types?.[x.$type]?.$pokeProperties?.[name];
        if(property!=null&&type===x.$type){
            const result=S.run(property,[x,...args]);
            if(x.config?.managedPoke&&name.startsWith('set_'))pokeSettings(x);
            return result;
        }
        // Resolve C# virtuals and explicit interface implementations first.
        // Selection lists are live, including during enter/exit callbacks.
        switch(name){
            case 'get_selectMode':return +!!x.config.multiple;
            case 'set_selectMode':{x.config={...x.config,multiple:args[0]===1};return}
            case 'IsSelecting':return +(x.cells?x.cells.has(args[0]):x.selected===args[0]);
            case 'IsHovering':return +(x.visitors?x.visitors.has(args[0]):x.hovered===args[0]);
            case 'get_isSelected':return +(x.selectors.length>0);
            case 'get_isHovered':return +(x.hovers.length>0);
            case 'get_hasSelection':return +!!x.selected;
            case 'get_hasHover':return +!!x.hovered;
            case 'get_firstInteractorSelecting':return x.firstSelector||null;
            case 'get_firstInteractableSelected':return x.firstSelected||null;
            case 'get_interactorsSelecting':return x.selectors;
            case 'get_interactorsHovering':return x.hovers;
            case 'get_interactablesSelected':return x.selectTargets;
            case 'get_interactablesHovered':return x.hoverTargets;
            case 'ProcessInteractable':
                if(type===base+'Interactables.XRBaseInteractable'||type===base+'Interactables.XRGrabInteractable')return;
                break;
            case 'GetAttachPointVelocity':case 'GetAttachPointAngularVelocity':return pokeSpeed(x,name);
        }
        return member(type,name,x,args,generic);
    }
    function member(type,name,x,args,generic){
        if(type===base+'UI.IUIInteractorRegistrationHandler'||
            ['OnUIHoverEntered','OnUIHoverExited','UpdateUIModel','TryGetUIModel','IsOverUIGameObject','TryGetCurrentUIRaycastResult'].includes(name)){
            if(S.ui?.xr)return S.ui.xr.call(type,name,x,args);
            if(name==='TryGetUIModel')S.write(args[0],S.zero(base+'UI.TrackedDeviceModel'));
            if(name==='TryGetCurrentUIRaycastResult'){
                S.write(args[0],S.zero('EventSystems.RaycastResult'));
                if(args[1])S.write(args[1],0);
            }
            return 0;
        }
        if(filters&&filters.handles(type,name))return filters.call(type,name,x,args);
        if(filters&&name==='set_pokeInteractable')return assignPoke(x,args[0]);
        if(x&&x.$node?.reticleVisual===x)return S.rig.reticleCall(x,name,args[0]);
        if(name==='get_customReticle')return x.customReticle||null;
        if(name==='set_customReticle'){x.customReticle=args[0];return}
        if(name==='AttachCustomReticle'||name==='RemoveCustomReticle'){
            const on=name==='AttachCustomReticle';
            if(type===base+'Interactables.XRBaseInteractable')return S.rig?.customMarker(x,args[0],on);
            return S.rig?.provide(x,args[0],on)??0;
        }
        if(x&&x.$node?.interactorVisual===x&&['reticle','defaultReticle','blockedReticle'].includes(name.slice(4))){
            S.rig.markers(x);
            const field=name.endsWith('_blockedReticle')?'blockedReticle':'reticle';
            if(name.startsWith('set_'))return S.rig.markerProperty(x,field,args[0]);
            return x[field]||null;
        }
        if(name==='get_disableVisualsWhenBlockedInGroup')return +(x.config.disableVisualsWhenBlockedInGroup!==false);
        if(name==='set_disableVisualsWhenBlockedInGroup'){x.config={...x.config,disableVisualsWhenBlockedInGroup:!!args[0]};return}
        if(type===base+'InteractionLayerMask'){
            const names=S.doc.xr?.layers;
            const layer=i=>names?.[i]??(i===0?'Default':'');
            if(name==='LayerToName')return args[0]>=0&&args[0]<32?layer(args[0]):'';
            if(name==='NameToLayer'){
                for(let i=0;i<32;i++)if(layer(i)===args[0])return i;
                return -1;
            }
        }
        // The native reader/registration shell owns input enablement.
        // Derived interactors still run their full player lifecycle, trigger
        // callbacks and PreprocessInteractor implementation.
        if(type===base+'Interactors.XRBaseInputInteractor'||type===base+'Interactors.XRBaseInteractor'){
            if(name==='.ctor')return;
            if(name==='Awake'){targeting.awake(x);return}
            if(name==='OnEnable'||name==='OnDisable')return inputs();
        }
        if((name==='OnRegistered'||name==='OnUnregistered')&&x.config?.managedDirect&&
           type!==base+'Interactors.XRBaseInteractor')return custom(x,name,args);
        if(name==='OnRegistered'||name==='OnRegisteredInternal')return managers.transition(x,true,args[0]);
        if(name==='OnUnregistered'||name==='OnUnregisteredInternal')return managers.transition(x,false,args[0]);
        if(name==='add_registered'||name==='remove_registered'||name==='add_unregistered'||name==='remove_unregistered'){
            const key=name.slice(name.indexOf('_')+1);
            x[key]=S.combine(x[key],args[0],name.startsWith('remove_'));return;
        }
        if(x?.$role==='interactionGroup'&&managers.graph?.[name]!=null)
            return managers.groupCall(x,name,args);
        if(name==='OnRegisteringAsGroupMember'){x.group=args[0];return}
        if(name==='OnRegisteringAsNonGroupMember'){x.group=null;return}
        if(name==='set_activeInteractor'){x.active=args[0];return}
        if(name==='get_groupName')return x.m_GroupName||x.config.groupName||x.$node.name;
        if(name==='GetCustomReticle')return x.markers?.get(args[0])?.obj||null;
        if(name==='get_targetPriorityMode')return x.config.priority||0;
        if(name==='set_targetPriorityMode'){x.config={...x.config,priority:args[0]};return}
        if(name==='get_targetsForSelection')return x.targetsForSelection;
        if(name==='set_targetsForSelection'){x.targetsForSelection=args[0];return}
        if(name==='get_selectedInteractableMovementTypeOverride')return x.config.socket?2:null;
        if(name==='PreprocessInteractor'||name==='ProcessInteractor')return;
        if(x?.events&&/^(get_|set_)((first|last)?(Hover|Select|Focus)(Entered|Exited)|(hover|select|focus)(Entered|Exited)|activated|deactivated|uiHoverEntered|uiHoverExited)$/.test(name)){
            const key=name.slice(4);
            if(name.startsWith('set_')){x[key]=args[0];return}
            if(x[key]===undefined)x[key]={signals:x.events,key};
            return x[key];
        }
        if(name==='get_handedness')return x.config.handedness??x.config.source??0;
        if(name==='set_handedness'){
            x.config={...x.config,handedness:args[0],source:args[0]};
            return;
        }
        if(name==='get_autoFindParentInteractableInHierarchy')return +!!x.autoFindParentInteractableInHierarchy;
        if(name==='set_autoFindParentInteractableInHierarchy'){x.autoFindParentInteractableInHierarchy=!!args[0];return}
        if(name==='get_parentInteractable')return x.parentInteractable||null;
        if(name==='set_parentInteractable'){x.parentInteractable=args[0];return}
        if(name==='get_interactionLayers'){
            const value=x.config.layers|0;
            return {$type:base+'InteractionLayerMask',$struct:true,m_Mask:value,m_Bits:value>>>0};
        }
        if(name==='set_interactionLayers'){x.config={...x.config,layers:args[0].m_Mask|0};return}
        if(x?.config?.managedPoke&&type.startsWith(base+'Interactors.IXR')&&
           ['GetValidTargets','PreprocessInteractor','ProcessInteractor'].includes(name))
            return custom(x,name,args);
        if((x?.config?.managedDirect||x?.config?.managedRay)&&type.startsWith(base+'Interactors.IXR')&&
           ['GetValidTargets','PreprocessInteractor'].includes(name))
            return custom(x,name,args);
        if(name==='GetValidTargets'){
            const results=args[0];
            results.length=0;
            if(x.candidates){
                for(const hit of x.candidates)if(live(hit.x)&&!results.includes(hit.x))results.push(hit.x);
            }else if(x.hovered)results.push(x.hovered);
            return;
        }
        if(name==='OnBeforeUnregistered'){
            managers.group(x,false);
            return;
        }
        if(name==='get_interactionManager')return managers.resolve(x);
        if(name==='set_interactionManager')return managers.reassign(x,args[0]);
        if(type===base+'XRInteractionManager'&&managers.supports(name))return managers.call(name,x,args);
        if(type===base+'XRInteractionManager'&&!name.toLowerCase().includes('focus'))
            return manage(x,name,args[0],args[1]);
        if((x?.config?.managedRay||x?.config?.managedInput)&&type===base+'Interactors.XRBaseInteractor'){
            if(name==='get_isSelectActive')return +(x.config.select!==false);
            if(name==='get_isHoverActive')return +(x.config.hover!==false);
        }
        if(name==='get_isHoverActive'||name==='get_isSelectActive')return +activeInput(x,name==='get_isHoverActive'?'hover':'select');
        if(name==='IsHovered')return +x.hovers.includes(args[0]);
        if(name==='IsSelected')return +x.selectors.includes(args[0]);
        if(targeting.handles(type,name))return targeting.call(type,name,x,args,generic);
        if(name.includes('Focus')||name.includes('focus'))return focusCall(name,x,args);
        if(type===base+'Interactors.XRBaseInteractor'||type===base+'Interactors.XRSocketInteractor'){
            switch(name){
                case 'Awake':case 'OnEnable':case 'OnDisable':case 'OnDestroy':case 'ProcessInteractor':
                case 'OnHoverEntering':case 'OnHoverExiting':case 'OnSelectEntering':case 'OnSelectExiting':return;
                case 'OnHoverEntered':case 'OnHoverExited':case 'OnSelectEntered':case 'OnSelectExited':
                    return emit(x,name[2].toLowerCase()+name.slice(3),args[0]);
                case 'get_attachTransform':return S.component(S.map[x.attach]||x.$node,'Transform');
                case 'set_attachTransform':x.attach=args[0]?.$node?.id||0;return;
                case 'CanHoverSnap':case 'StartSocketSnapping':case 'EndSocketSnapping':
                case 'get_socketSnappingLimit':case 'get_ejectExistingSocketsWhenSnapping':
                case 'get_hoverSocketSnapping':case 'set_hoverSocketSnapping':
                case 'get_socketSnappingRadius':case 'set_socketSnappingRadius':
                case 'get_socketScaleMode':case 'set_socketScaleMode':
                case 'get_fixedScale':case 'set_fixedScale':
                case 'get_targetBoundsSize':case 'set_targetBoundsSize':
                    return pipeline.socketCall(x,name,args[0]);
                case 'get_socketActive':return +x.config.active;
                case 'set_socketActive':
                    // Eligibility changes now, but existing selections
                    // exit normally during the manager's next Dynamic pass.
                    if(pipeline)pipeline.set(x,'canProcess',+(!!args[0]&&live(x)));
                    x.config={...x.config,active:!!args[0]};
                    return;
                case 'get_recycleDelayTime':return x.config.delay;
                case 'set_recycleDelayTime':x.config={...x.config,delay:Math.max(0,args[0])};return;
                case 'get_interactableHoverMeshMaterial':case 'get_interactableCantHoverMeshMaterial':return x[name.slice(4)]||null;
                case 'set_interactableHoverMeshMaterial':case 'set_interactableCantHoverMeshMaterial':x[name.slice(4)]=args[0];return;
                case 'CanHover':case 'CanSelect':if(x.config.socket)return baseSocket(x,name,args[0]);break;
            }
        }
        if(name==='CanHover'||name==='CanSelect'){
            const kind=name==='CanHover'?'hover':'select';
            // The component's base virtual is a policy hook. The manager
            // separately tests registration, layers and activation.
            if(type===base+'Interactors.XRBaseInteractor')return 1;
            if(x.config.socket)return +socketAllows(x,name,args[0]);
            return +(live(x)&&live(args[0])&&x.config[kind]!==false&&!!(x.config.layers&args[0].config.layers));
        }
        if(type===base+'Interactables.XRBaseInteractable'||type===base+'Interactables.XRGrabInteractable'){
            // The grab override creates its attach point before the base
            // call, then consults the updated selection count on return.
            // Changing the roster before this call breaks the two-to-one
            // transition and captures a pose from the wrong transform.
            if(x.config.managedGrab){
                const p=args[0]?.interactorObject;
                if(name==='OnSelectEntering'){
                    if(!x.selectors.length)x.firstSelector=p;
                    if(!x.selectors.includes(p))join(x.selectors,p);
                    targeting.capture(x,p);
                    return;
                }
                if(name==='OnSelectExiting'){depart(x.selectors,p);return}
                if(name==='OnSelectExited'){
                    callback(x,name,args[0]);
                    if(!x.selectors.length)x.firstSelector=null;
                    return;
                }
                if(name==='GetAttachTransform'&&type===base+'Interactables.XRBaseInteractable')
                    return S.component(x.$node,'Transform');
            }
            // Manager membership and ownership are native bridge state. Base
            // Entered/Exited calls publish the corresponding UnityEvent.
            switch(name){
                case 'Awake':case 'OnEnable':case 'OnDisable':case 'OnDestroy':
                case 'OnHoverEntering':case 'OnHoverExiting':case 'OnSelectEntering':case 'OnSelectExiting':return;
                case 'OnHoverEntered':case 'OnHoverExited':case 'OnSelectEntered':case 'OnSelectExited':
                case 'OnActivated':case 'OnDeactivated':return callback(x,name,args[0]);
                case 'IsHoverableBy':case 'IsSelectableBy':return +gazeAllows(x,args[0],name==='IsSelectableBy'?'select':'hover');
            }
        }
        if(name==='IsHoverableBy'||name==='IsSelectableBy')
            return +(gazeAllows(x,args[0],name==='IsSelectableBy'?'select':'hover')&&
                targetAllows(x,args[0],name==='IsSelectableBy'?'select':'hover'));
        if(name==='GetAttachTransform'&&type.includes('.IXR')&&x.config?.custom)return targeting.attach(x,args[0]);
        if(name==='GetAttachTransform'&&x.config?.grab)return S.component(targeting.targetPoint(x,args[0]),'Transform');
        if(haptics&&(type===base+'Inputs.Haptics.HapticImpulsePlayer'||type===base+'Feedback.SimpleHapticFeedback'||
            type===base+'Feedback.HapticImpulseData'))return haptics.call(x,name,args);
        if(name==='GetAssistedVelocity'&&(type===base+'Gaze.IXRAimAssist'||type===base+'Gaze.XRGazeAssistance')){
            const id=x.$node?.gazeAssistance===x?S.doc.types.$assist?.['#'+args.length]:
                S.doc.types.$callbacks?.[x.$type]?.[type]?.[name+'#'+args.length];
            if(id==null)throw S.exception('No aim assist implementation for '+x.$type,'System.MissingMethodException');
            return S.run(id,[x,...args]);
        }
        if(type===base+'Gaze.XRGazeAssistance'||type===base+'Gaze.XRGazeAssistance+InteractorData'){
            const k=name.slice(4);
            if(name.startsWith('set_')){
                x[k]=args[0];
                if(k==='gazeInteractor')x.m_GazeInteractor=args[0];
                return;
            }
            return typeof x[k]==='boolean'?+x[k]:x[k];
        }
        if(x?.followKind&&S.rig?.follow)return S.rig.follow.call(x,name,args);
        if(x?.pipeline&&pipeline.handles(name))return pipeline.call(x,name,args);
        if(x?.motion&&grabs&&grabs.handles(name))return grabs.call(x,name,args[0]);
        if(S.rig&&type===base+'Interactables.XRInteractableSnapVolume'&&name!=='get_interactionManager')return S.rig.volumeCall(x,name,args);
        if(S.feedback&&S.feedback.handles(type,name))return S.feedback.call(type,name,x,args);
        if(type===base+'Transformers.DropEventArgs'&&name==='set_selectExitEventArgs'){x.selectExitEventArgs=args[0];return}
        if(type===base+'Transformers.IXRGrabTransformer'||type===base+'Transformers.IXRDropTransformer')
            return transformCall(x,name,args);
        if(type===base+'Transformers.XRBaseGrabTransformer'){
            if(name==='Process'){
                const hook=S.doc.types?.[x.$type]?.$Process;
                if(hook==null)throw S.exception('No Process implementation for '+x.$type,'System.MissingMethodException');
                return S.run(hook,[x,...args]);
            }
            return name==='get_canProcess'?+live(x):undefined;
        }
        if(name==='get_isActive')return +live(x);
        if(name==='get_hasValidSelect')return +!!x.selected;
        if(name==='get_curveOrigin')return S.rig?.casterCall(x.farCaster,'get_effectiveCastOrigin')||
            S.component(x.farCaster?.$node||x.$node,'Transform');
        if(name==='get_samplePoints')return S.rig?.casterCall(x.farCaster,'get_samplePoints',true);
        if(name==='get_lastSamplePoint'&&x.farCaster?.$record)return S.rig.casterCall(x.farCaster,'get_lastSamplePoint',true);
        if(name==='GetOrCreateRayOrigin')return S.rig?.casterCall(x.farCaster,'get_castOrigin')||S.component(x.rayOrigin||x.$node,'Transform');
        if(name==='SetRayOrigin'){
            if(x.farCaster)return S.rig?.casterCall(x.farCaster,'set_castOrigin',false,args[0]);
            x.rayOrigin=args[0]?.$node;return;
        }
        if(name==='TryGetCurveEndPoint'||name==='TryGetCurveEndNormal')
            return S.rig.endPoint(x,name==='TryGetCurveEndNormal',args);
        if(name==='get_hasOffset')return +(!!x.pointer?.selected&&!x.pointer.near);
        if(S.rig&&x?.$node?.pointer===x&&S.rig.paths.supports(name)){
            const slot=slotFor(x);
            return S.rig.paths.call(x,slot?.Tracked?slot.Ray:null,name,args);
        }
        if(name==='get_rayEndPoint'||name==='get_lastSamplePoint'){
            const ray=slotFor(x)?.Ray;
            const ui=S.ui?.slots[x.config.source];
            if(x.config.lineType&&S.rig&&ray){
                const curve=S.rig.paths.path(x,ray),end=curve.points[curve.points.length-1];
                return copy(name==='get_lastSamplePoint'?end:x.uiTarget&&ui?.hit?.point||x.currentHit?.point||end);
            }
            return copy(x.uiTarget&&ui?.hit?.point||x.hitPoint||((x.selected||x.hovered)&&x.pose?.position)||
                (ray?add(ray.origin,scale(ray.direction,x.config.distance||12)):v()));
        }
        if(type===base+'Filtering.XRPokeFilter'&&name==='get_canProcess')return +live(x);
        if(type===base+'Interactables.IXRActivateInteractable'&&(name==='OnActivated'||name==='OnDeactivated'))
            return notify(x,name,args[0]);
        if(type===base+'UI.UIHoverEventArgs'||type===base+'ActivateEventArgs'||type===base+'DeactivateEventArgs'){
            if(name.startsWith('set_')){x[name.slice(4)]=args[0];return}
            return x[name.slice(4)];
        }
        if(name==='get_isScrollable')return +!!x.isScrollable;
        if(name==='set_isScrollable'){x.isScrollable=!!args[0];return}
        if(['interactionAttachController','rotateReferenceFrame','manipulateAttachTransform','reticle',
            'rotateMode','rotateSpeed','translateSpeed','scaleMode','scaleValue',
            'manipulationXAxisMode','manipulationYAxisMode','combineManipulationAxes','manipulationTranslateSpeed',
            'manipulationRotateSpeed','manipulationRotateReferenceFrame',
            'useManipulationInput','manipulationInput','transformToFollow','pokeCollider','pokeInteractable','pokeConfiguration'].includes(name.slice(4))){
            if(name.startsWith('set_')){x[name.slice(4)]=args[0];return}
            return x[name.slice(4)]??null;
        }
        const prop=name.slice(4);
        if(readerNames.includes(prop)){
            if(name.startsWith('get_'))return x[prop]||null;
            if(S.readers&&x.inputActive&&x[prop])S.readers.direct(x[prop],false);
            x[prop]=args[0];x.inputActive=undefined;return;
        }
        if(['hoverToSelect','hoverTimeToSelect','autoDeselect','timeToAutoDeselect','selectActionTrigger',
            'allowGazeInteraction','allowGazeSelect','allowGazeAssistance','overrideGazeTimeToSelect','gazeTimeToSelect',
            'overrideTimeToAutoDeselectGaze','timeToAutoDeselectGaze'].includes(prop)){
            const number=['hoverTimeToSelect','timeToAutoDeselect','selectActionTrigger','gazeTimeToSelect','timeToAutoDeselectGaze'].includes(prop);
            if(name.startsWith('set_')){x.config={...x.config,[prop]:number?args[0]:!!args[0]};return}
            return number?x.config[prop]||0:+!!x.config[prop];
        }
        const option=pointerOptions[name.slice(4)];
        if(option&&x?.config){
            const flag=!['depth','width','selectWidth','radius','pokeRadius','nearOrder'].includes(option);
            if(name.startsWith('set_')){
                if(x.config===x.$node.raw.interactor)x.config=Object.assign({},x.config);
                if(option==='ui'&&x.config.ui!==!!args[0]){
                    x.config.ui=!!args[0];
                    S.ui?.xr?.toggle(x,x.config.ui);return;
                }
                x.config[option]=flag?!!args[0]:args[0];return;
            }
            return flag?+!!x.config[option]:x.config[option];
        }
        if(name==='IsBlockedByInteractionWithinGroup')return +!!(args[0]||x)?.blocked;
        if(name==='get_activeInteractor')return x.active||null;
        if(name==='get_containingGroup')return x.group||null;
        if(name==='ContainsGroupMember')return +x.items.includes(args[0]);
        if(name==='GetGroupMembers'){args[0].length=0;args[0].push(...x.items);return}
        if(name==='set_nearInteractionCaster'){x.nearCaster=args[0];x.$nearQuery=null;return}
        if(name==='set_farInteractionCaster'){x.farCaster=args[0];x.$farQuery=null;return}
        if(name==='get_nearInteractionCaster')return x.nearCaster||null;
        if(name==='get_farInteractionCaster')return x.farCaster||null;
        if(name==='get_farAttachMode')return x.config.forceGrab?0:1;
        if(name==='set_farAttachMode'){x.config={...x.config,forceGrab:args[0]===0};return}
        if(name==='get_Subsystem')return S.spatial.subsystem;
        if(name==='SetActivation'){x.activationInput=!!args[0];return}
        if(name==='GetActivateTargets'){
            const item=activationTarget(x);
            args[0].length=0;if(item)args[0].push(item);return;
        }
        if(name==='get_shouldActivate')return +(x.activateFrame===S.time.frameCount);
        if(name==='get_shouldDeactivate')return +(x.deactivateFrame===S.time.frameCount);
        if(name==='get_IsActivating')return +!!x.activated;
        if(name==='MatchesNow')return +matchesNow(x);
        if(name==='get_Recognized')return +x.recognized;
        if(name==='get_HoldProgress')return x.recognized?1:x.config.hold>0?clamp(x.elapsed/x.config.hold):0;
        if(name==='get_Source')return x.config.source;
        if(name==='get_CanAimFar')return +(x.config.mode===0||x.config.mode===2);
        if(name==='get_IsPressed')return +!!x.pressed;
        if(name==='TryGetAimPoint'){
            const ui=S.ui&&S.ui.slots[x.config.source];
            const point=live(x)&&((x.hovered||x.selected)?x.pose.position:x.uiTarget&&ui&&ui.hit&&ui.hit.point);
            S.write(args[0],point?copy(point):v());return +!!point;
        }
        if(name==='get_UITarget')return S.component(x.uiTarget,'GameObject');
        if(name==='get_IsDirectUI')return +!!x.uiNear;
        if(name==='get_IsDirect')return +!!x.near;
        if(name==='get_Target')return S.component(nodeOf(x.hovered),'GameObject');
        if(name==='get_transform')return S.component(x.$node,'Transform');
        if(name==='GetReticleDirection'&&x.config?.teleport)return S.locomotion.call(type,name,x,args);
        if(name==='GetAttachTransform'&&x.config?.teleport)return x.teleportAnchorTransform||x.destinationAnchor||S.component(x.$node,'Transform');
        if(name==='GetAttachTransform')return S.component(S.map[x.attach]||x.$node,'Transform');
        if(name.startsWith('get_')&&x.events)return {signals:x.events,key:name.slice(4)};
        if(name.startsWith('get_'))return x[name.slice(4)];
        throw Error('Unsupported XRI operation '+type+'.'+name);
    }
    return {trackedPose,managerFor:managers.resolve,attachTarget:targeting.targetPoint,prepareGroup:managers.prepare,dispatch:virtual,component,attach,tracked,hydrate,colliderIds,changeSnap:managers.changeSnap,awake:targeting.awake,activate,start,climbAssist,inputs,buttons,tick,fixed,late:()=>{S.rig?.follow?.late(pointers);process(2)},before,handEvents,addHandComponent,syncHandMesh,deactivate,detach,dispose,call};
}
