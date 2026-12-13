// Standalone XRI contract. Touch/hand data are consumed once at the start of
// a tick. Hover, select and socket ownership are tracked independently.
function polyInteraction(M,S){
    const {v,q,sub,add,scale,div,mul,unit,len,dot,cross,inv,product,rotate,clamp,axisAngle,deg,copy}=M;
    const base='XR.Interaction.Toolkit.', targets=[],pointers=[],gestures=[],trackers=[],skeletons=[],meshes=[];
    let manager=null;
    function nodeOf(c){return c&&c.$node}
    function live(c){return !!(c&&c.$enabled&&S.active(c.$node))}
    function component(n,type){
        if(type===base+'Filtering.IPokeStateDataProvider')return n.pokeProvider||n.raycaster||(n.pointer?.config.nativePoke?n.pointer:null);
        if(type===base+'Filtering.IMultiPokeStateDataProvider')return n.raycaster||null;
        if(type===base+'Attachment.IInteractionAttachController')return n.attachController||null;
        if(type===base+'Interactors.IXRRayProvider'||type===base+'Interactors.Visuals.ICurveInteractionDataProvider')
            return n.pointer&&(n.pointer.config.mode===2||n.pointer.config.nearFar)?n.pointer:null;
        if(type===base+'XRInteractionManager')return n.manager;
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
    function attach(n,raw){
        if(raw.manager)manager=n.manager=S.attach(n,base+'XRInteractionManager');
        if(raw.handDriver)S.attach(n,'PolySpecs.XR.PolyHands');
        if(raw.pokeProvider)n.pokeProvider=init(n,raw.pokeProvider);
        if(raw.trackedRaycaster!==undefined)n.raycaster=init(n,{type:base+'UI.TrackedDeviceGraphicRaycaster',enabled:raw.trackedRaycaster});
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
        if(raw.interactable){
            const c=n.target=init(n,raw.interactable);
            c.selectors=[];c.hovers=[];c.velocity=v();
            targets.push(c);
        }
        if(raw.interactor){
            const c=n.pointer=init(n,raw.interactor);
            c.pose={position:v(),rotation:q()};c.reach=0;c.selected=null;c.hovered=null;c.cooldown=0;
            pointers.push(c);
        }
        for(const data of raw.gestures||[]){
            const c=init(n,Object.assign({type:'PolySpecs.XR.SpecsGesture'},data));
            c.elapsed=0;c.recognized=false;
            (n.gestures||(n.gestures=[])).push(c);gestures.push(c);
        }
    }
    function hydrate(n,remap){
        const map=id=>remap&&remap[id]||id;
        if(n.pokeProvider){
            n.pokeProvider.pokeCollider=S.decode(n.raw.pokeProvider.collider,remap);
            n.pokeProvider.pokeInteractable=S.decode(n.raw.pokeProvider.owner,remap)||n.target||null;
        }
        if(n.attachController)Object.assign(n.attachController,S.decode(n.raw.attachController,remap));
        if(n.pointer){
            const p=n.pointer,c=p.config;
            p.interactionAttachController=S.map[map(c.attachController)]?.attachController||null;
            p.rotateReferenceFrame=S.component(S.map[map(c.rotateReferenceFrame)],'Transform');
            p.manipulateAttachTransform=!!c.manipulate;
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
            if(c.config.single||c.config.multi){
                c.single=S.decode(c.config.single||[],remap).filter(Boolean);
                c.multi=S.decode(c.config.multi||[],remap).filter(Boolean);
                c.transformers=[...new Set([...c.single,...c.multi])];
            }
            if(c.config.pokeFilter){
                const f=c.config.pokeFilter;
                c.provider=S.map[map(c.config.filterId)]?.pokeProvider;
                if(c.provider)c.provider.pokeInteractable=c;
                c.filter=Object.assign({},f,{collider:map(f.collider),attach:map(f.attach)});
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
    }
    function emit(c,name,args){
        if(!c)return;
        S.signal(c,name,args===undefined?[]:[args]);
        if(S.adapter.interaction)S.adapter.interaction(c.$node.id,name,args);
    }
    function dispatch(p,x,kind,on,canceled=false){
        const people=kind==='select'?x.selectors:x.hovers;
        const name=kind+(on?'Entered':'Exited');
        const args={interactorObject:p,interactableObject:x,manager,isCanceled:+canceled};
        if(on&&people.length===1)emit(x,'first'+(kind==='select'?'Select':'Hover')+'Entered',args);
        if(!on&&!people.length)emit(x,'last'+(kind==='select'?'Select':'Hover')+'Exited',args);
        emit(p,name,args);emit(x,name,args);
        if((x.config.teleport||x.config.climb)&&S.locomotion)S.locomotion.event(x,name,p,canceled);
    }
    function remove(items,c){const i=items.indexOf(c);if(i>=0)items.splice(i,1)}
    function activationTarget(p){return p.selected||p.config.hoverActivate&&p.hovered||null}
    function changeActivation(p,next,canceled=false){
        if(p.activated===next)return;
        const old=p.activated;
        p.activated=null;
        if(old){
            p.deactivateFrame=S.time.frameCount;
            emit(old,'deactivated',{interactorObject:p,interactableObject:old});
            if(old.config.teleport&&S.locomotion)S.locomotion.event(old,'deactivated',p,canceled);
        }
        if(next&&live(p)&&live(next)&&next===activationTarget(p)){
            p.activated=next;
            p.activateFrame=S.time.frameCount;
            emit(next,'activated',{interactorObject:p,interactableObject:next});
            if(next.config.teleport&&S.locomotion)S.locomotion.event(next,'activated',p,false);
        }
    }
    function hover(p,x,canceled=false){
        if(p.hovered===x)return;
        const prev=p.hovered;p.hovered=null;
        if(prev&&!p.selected&&p.activated===prev)changeActivation(p,null);
        if(prev){remove(prev.hovers,p);dispatch(p,prev,'hover',false,canceled)}
        if(x&&live(x)&&live(p)){
            p.hovered=x;x.hovers.push(p);dispatch(p,x,'hover',true);
        }
    }
    function transformCall(t,name,args){
        const id=S.doc.types?.[t.$type]?.['$'+name];
        if(id!=null&&!t.$node.dead)return S.run(id,[t,...args]);
        if(name==='get_canProcess')return live(t);
    }
    function link(x){
        if(x.linked)return;
        x.linked=true;
        for(const t of x.transformers)transformCall(t,'OnLink',[x]);
    }
    function beginGrab(x){
        if(!x.config.grab||x.selectors.length===0)return;
        const n=x.$node,w=S.world(n),a=x.selectors[0],b=x.selectors[1];
        if(!x.restore){
            x.restore=n.body?{kinematic:n.body.kinematic,gravity:n.body.gravity}:{};x.velocity=v();
            if(n.body){n.body.kinematic=true;n.body.velocity=v();n.body.angular=v()}
            x.originalScale=copy(n.s);
            if(x.transformers){
                link(x);
                for(const t of x.transformers)transformCall(t,'OnGrab',[x]);
            }
        }
        if(x.transformers)for(const t of x.transformers)transformCall(t,'OnGrabCountChanged',
            [x,{position:copy(w.p),rotation:copy(w.q)},copy(n.s)]);
        if(b){
            const delta=sub(b.pose.position,a.pose.position);
            x.start={axis:unit(delta),distance:Math.max(.0001,len(delta)),center:scale(add(a.pose.position,b.pose.position),.5),
                p:copy(w.p),q:copy(w.q),s:copy(n.s)};
        }else{
            const hand=a.pose,at=x.attach&&S.map[x.attach],target=at?S.world(at):w;
            const preserve=x.config.dynamic&&!a.config.socket;
            const qinv=inv(preserve?hand.rotation:target.q);
            x.start={p:rotate(qinv,sub(w.p,preserve?hand.position:target.p)),q:product(qinv,w.q)};
        }
    }
    function select(p,x,canceled=false){
        if(p.selected===x)return;
        const old=p.selected;
        if(old){
            p.selected=null;
            if(p.activated===old)changeActivation(p,null,canceled);
            remove(old.selectors,p);
            if(old.selectors.length)beginGrab(old);
            else if(old.restore){
                const body=old.$node.body;
                if(body){
                    body.kinematic=old.restore.kinematic;
                    body.gravity=old.config.forceGravity?1:old.restore.gravity;
                    if(!canceled&&!body.kinematic&&old.config.throw)body.velocity=scale(old.velocity,old.config.velocityScale||1);
                }
                old.restore=null;
            }
            if(p.config.socket)p.cooldown=S.time.unscaledTime+(p.config.delay||0);
            dispatch(p,old,'select',false,canceled);
        }
        if(!x||!live(x)||!live(p)||p.config.select===false)return;
        if((x.config.teleport||x.config.climb)&&S.locomotion&&!S.locomotion.selectable(x,p))return;
        if(!p.config.socket&&x.selectors.length===1&&x.selectors[0].config.socket)select(x.selectors[0],null);
        if((!x.config.multiple&&x.selectors.length)||x.selectors.length>=2)return;
        p.selected=x;x.selectors.push(p);
        beginGrab(x);
        dispatch(p,x,'select',true);
    }
    function between(a,b){
        const d=clamp(dot(a,b),-1,1);
        if(d>.999999)return q();
        let axis=cross(a,b);
        if(len(axis)<1e-6)axis=cross(a,Math.abs(a.x)<.9?v(1):v(0,1));
        return axisAngle(Math.acos(d)*deg,axis);
    }
    function moveGrab(x){
        if(!live(x)||!x.restore||!x.selectors.length)return;
        const a=x.selectors[0].pose,b=x.selectors[1]&&x.selectors[1].pose,n=x.$node,w=S.world(n),cfg=x.config,from=x.start;
        let position,rotation;
        if(!b){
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
        if(cfg.position!==false)S.move(n,position);
        if(cfg.rotation!==false)S.turn(n,rotation);
        if(S.time.deltaTime>0)x.velocity=scale(sub(S.world(n).p,w.p),1/S.time.deltaTime);
    }
    function distance(point,b){
        return len(sub(point,S.physics.closest(b,point)));
    }
    function targetFor(p,n){
        for(const x of targets)if(live(x)&&x.colliderIds.includes(n.id)&&(x.config.layers&p.config.layers))return x;
        return null;
    }
    function uiHover(p,next){
        if(p.uiTarget===next)return;
        const old=p.uiTarget;p.uiTarget=next;
        if(old)emit(p,'uiHoverExited',{interactorObject:p,uiObject:S.component(old,'GameObject'),deviceModel:{isScrollable:0}});
        if(next){
            let t=next;
            while(t&&!t.scroll)t=S.map[t.parent];
            emit(p,'uiHoverEntered',{interactorObject:p,uiObject:S.component(next,'GameObject'),deviceModel:{isScrollable:+!!t}});
        }
    }
    function release(p,reason){
        p.activationInput=p.pressed=false;p.prevTip=p.armed=null;uiHover(p,null);p.uiNear=false;changeActivation(p,null,reason);p.teleHit=null;
        select(p,null,reason);hover(p,null,reason);p.near=p.poke=false;
    }
    // XRPokeFilter uses the pokable's attach transform, with a positive
    // poke axis pointing into the object. Latch a valid front-side approach
    // until the contact releases. A hand appearing behind the plane cannot fire.
    function nativeContact(p,x,box,tip){
        const f=x.filter;
        if(!f)return !p.config.needsFilter;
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
        if(S.feedback)p.pokeSample=S.feedback.contact(x,tip,axis,attach.p,distance,depth,p.armed===x,pressed);
        if(!pressed&&p.selected===x)p.armed=null;
        return pressed;
    }
    function nearTarget(p,boxes,point){
        const c=p.config,mask=c.nearMask??c.mask,trigger=c.nearTriggers??c.triggers??2;
        let hit=null,x=null,nearest=Infinity;
        for(const b of boxes){
            if(b.d2||!(mask&(1<<b.n.layer))||b.source.trigger&&(trigger===1||
               trigger===0&&S.doc.queriesHitTriggers===false))continue;
            const item=targetFor(p,b.n);
            if(!item||c.needsFilter&&!item.filter||c.mode===3&&!c.nativePoke&&item.config.grab)continue;
            const d=distance(point,b);
            if(d>c.radius||d>=nearest)continue;
            nearest=d;x=item;hit=b;
        }
        return {x,hit,nearest};
    }
    function nativePoke(p,boxes,tip){
        const c=p.config;
        if(!tip){release(p,true);return}
        const {x,hit}=nearTarget(p,boxes,tip.position);
        p.pokeSample=null;
        p.pose=copy(tip);
        const follow=S.map[p.attach]||p.$node;
        S.move(follow,tip.position);S.turn(follow,tip.rotation);
        if(!x)p.armed=null;
        p.pressed=p.poke=!!(x&&nativeContact(p,x,hit,tip.position));
        p.prevTip=copy(tip.position);p.near=!!x;
        if(p.selected&&(p.selected!==x||!p.pressed))select(p,null);
        hover(p,c.hover===false?null:x);
        if(p.pressed&&!p.selected)select(p,x);
    }
    function pick(p,boxes,slot,tip,pinch){
        const c=p.config;
        if(tip&&c.mode!==2&&(!S.rig||S.rig.near(p))){
            const result=nearTarget(p,boxes,c.nearFar?pinch:tip.position);
            if(result.x){result.near=true;return result}
        }
        if((c.mode===0||c.mode===2)&&(!S.rig||S.rig.far(p))){
            const hit=c.cast&&S.rig?S.rig.cast(p,slot.Ray,boxes):
                S.physics.raycast(slot.Ray,c.distance,c.mask,c.triggers??2,boxes);
            if(hit)return {x:targetFor(p,hit.collider.$node),hit};
        }
        return {x:null};
    }
    function canOverride(p,boxes,target){
        if(!live(p))return false;
        if(p.items)return p.items.some(c=>canOverride(c,boxes,target));
        const c=p.config,slot=S.spatial.slots[c.source];
        if(!slot||!slot.Tracked||slot.Canceled||c.select===false||c.socket)return false;
        const tip=S.spatial.pose(c.source,10),thumb=S.spatial.pose(c.source,5);
        const result=pick(p,boxes,slot,tip,tip&&thumb?scale(add(tip.position,thumb.position),.5):tip?.position);
        if(result.x!==target)return false;
        if(c.nativePoke){
            const armed=p.armed,pressed=nativeContact(p,target,result.hit,tip.position);
            p.armed=armed;
            return pressed;
        }
        return p.selectGesture?p.selectGesture.recognized:!!(slot.Down||slot.Held);
    }
    function sample(p,boxes){
        const c=p.config,slot=S.spatial.slots[c.source];
        if(!live(p)||!slot||!slot.Tracked||slot.Canceled){release(p,true);return}
        const tip=S.spatial.pose(c.source,10),thumb=S.spatial.pose(c.source,5),palm=S.spatial.pose(c.source,1);
        const ui=S.ui&&S.ui.slots[c.source];
        const uiOwner=c.ui!==false&&ui&&ui.owner===p;
        uiHover(p,uiOwner&&ui.hit?ui.hit.n:null);
        p.uiNear=!!(uiOwner&&ui.direct);
        if(!p.selected&&c.ui!==false&&ui&&(ui.capture||ui.scroll||ui.hit)){
            if(c.nativePoke&&tip){
                const follow=S.map[p.attach]||p.$node;
                S.move(follow,tip.position);S.turn(follow,tip.rotation);
                p.armed=null;p.prevTip=copy(tip.position);
            }
            p.pressed=!!ui.held;
            changeActivation(p,null);hover(p,null);p.near=p.poke=false;return;
        }
        if(c.nativePoke){nativePoke(p,boxes,tip);return}
        let x=p.selected,press=p.selectGesture?p.selectGesture.recognized:slot.Held||slot.Down;
        const pinch=tip&&thumb?scale(add(tip.position,thumb.position),.5):tip?.position;
        p.hitPoint=p.teleHit=null;
        if(x&&(!live(x)||p.near&&!tip)){release(p,true);return}
        if(x&&(c.keep===false||x.config.teleport)){
            const matched=pick(p,boxes,slot,tip,pinch);
            if(x.config.teleport&&matched.x===x&&!matched.near){
                p.teleHit=matched.hit;p.reach=matched.hit.distance;p.hitPoint=matched.hit.point;
            }
            if(matched.x!==x){select(p,null,!!x.config.teleport);x=null}
        }
        if(x){
            if(p.poke)press=boxes.some(box=>x.colliderIds.includes(box.n.id)&&distance(tip.position,box)<=c.pokeRadius*1.45);
        }else{
            p.near=p.poke=false;
            const pickInfo=pick(p,boxes,slot,tip,pinch);
            x=pickInfo.x;
            if(pickInfo.near){
                p.near=true;
                p.poke=!!((c.poke||c.mode===3)&&!x.config.grab&&pickInfo.nearest<=c.pokeRadius);
                if(p.poke||c.mode===3)press=p.poke;
            }else if(x){
                p.reach=pickInfo.hit.distance;p.hitPoint=pickInfo.hit.point;
                if(x.config.teleport)p.teleHit=pickInfo.hit;
            }
        }
        const snap=x&&!p.near&&press&&pinch&&(x.config.farAttach===1||!x.config.farAttach&&c.forceGrab);
        const at=p.near?(p.poke?tip.position:pinch):snap?pinch:
            x?p.hitPoint||add(slot.Ray.origin,scale(slot.Ray.direction,p.reach)):slot.Point;
        p.pose={position:copy(at),rotation:copy(p.near&&palm?palm.rotation:slot.Rotation)};
        const follow=S.map[p.attach]||p.$node;
        S.move(follow,p.pose.position);S.turn(follow,p.pose.rotation);
        p.pressed=c.select!==false&&!!press;
        hover(p,c.hover===false?null:x||null);
        if(!press&&p.selected)select(p,null);
        if(press&&!p.selected&&x)select(p,x);
        const request=p.activationInput||p.activateGesture&&p.activateGesture.recognized;
        changeActivation(p,request?activationTarget(p):null);
    }
    function socket(p,boxes){
        if(!live(p)||!p.config.active){release(p,true);return}
        const w=S.world(S.map[p.attach]||p.$node);
        p.pose={position:w.p,rotation:w.q};
        if(p.selected){if(!live(p.selected))release(p,true);return}
        if(p.cooldown>S.time.unscaledTime)return;
        const triggers=boxes.filter(b=>b.n===p.$node);
        let best=null,d=Infinity;
        for(const x of targets){
            if(!live(x)||!x.config.grab||x.selectors.length||!(x.config.layers&p.config.layers))continue;
            const point=S.world(x.$node).p,dist=len(sub(w.p,point));
            if(dist<d&&(triggers.length?triggers.some(b=>distance(point,b)<1e-6):dist<=p.config.radius)){
                d=dist;best=x;
            }
        }
        hover(p,best);if(best)select(p,best);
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
        if(!on&&!g.recognized&&g.elapsed>0&&live(g)&&S.spatial.tracked(c.source)){
            g.missed=(g.missed||0)+S.time.unscaledDeltaTime;
            if(g.missed<=(c.dropout||0))return;
        }
        g.missed=0;
        if(on===g.recognized){g.elapsed=0;return}
        g.elapsed+=S.time.unscaledDeltaTime;
        if(live(g)&&S.spatial.tracked(c.source)&&g.elapsed<(on?c.hold:c.release))return;
        g.recognized=on;g.elapsed=0;emit(g,on?'entered':'exited');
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
        const tracked=!!(live(m.tracker)&&S.spatial.tracked(m.tracker.config.side));
        if(tracked===m.tracked)return;
        m.tracked=tracked;
        if(tracked?m.show:m.hide)m.renderer.$node.visible=tracked;
    }
    function applySkeleton(rig,source){
        const wrist=S.spatial.trackingPose(source,0);
        if(!wrist)return;
        let base=wrist;
        // Palm and each metacarpal start a chain at the wrist. Missing input
        // joints leave their transform untouched, as in XRHandSkeletonDriver.
        for(let id=0;id<26;id++){
            if(id===1||id===2||id%5===1)base=wrist;
            const t=S.spatial.trackingPose(source,id);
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
            const tracked=S.spatial.tracked(source);
            if(c.tracked!==tracked){
                c.tracked=tracked;
                emit(c,tracked?'trackingAcquired':'trackingLost');
                emit(c,'trackingChanged',+tracked);
            }
            // XR Hands coalesces Dynamic + BeforeRender into one notification
            // at BeforeRender when the subscriber requested both phases.
            if(!live(c)||!tracked||!(c.config.phases&(1<<phase))||phase===0&&(c.config.phases&3)===3)continue;
            for(const rig of skeletons)if(live(rig)&&rig.tracker===c)applySkeleton(rig,source);
            emit(c,'jointsUpdated',{hand,subsystem:system});
            emit(c,'poseUpdated',S.spatial.trackingPose(source,0));
        }
        for(const m of meshes)syncHandMesh(m);
    }
    function tick(){
        for(const x of targets)if(x.transformers&&!x.linked&&live(x))link(x);
        for(const g of gestures.slice())updateGesture(g);
        if(!pointers.length){if(S.feedback)S.feedback.update(pointers);return}
        const boxes=S.physics.all();
        if(S.rig){
            // Grouped sockets participate in the same arbitration as rays
            // and pokes. Standalone sockets get the remaining objects last.
            const inputs=pointers.filter(p=>!p.config.socket||live(p.group));
            S.rig.interact(inputs,p=>p.config.socket?socket(p,boxes):sample(p,boxes),p=>{
                release(p,true);
                // Keep approach history without pressing while a sibling owns
                // the group. A hand already behind a button cannot arm it.
                if(p.config.nativePoke)p.prevTip=copy(S.spatial.pose(p.config.source,10)?.position||null);
            },(p,target)=>canOverride(p,boxes,target));
        }else for(const p of pointers.slice())if(!p.config.socket)sample(p,boxes);
        for(const p of pointers.slice())if(p.config.socket&&!live(p.group))socket(p,boxes);
        if(S.feedback)S.feedback.update(pointers,targets);
        for(const x of targets)moveGrab(x);
    }
    // Setting a socket inactive then active within a callback must release
    // immediately. Waiting for the next tick keeps a stale grab transform.
    function deactivate(n,component=null){
        if(S.rig)S.rig.deactivate(n,component);
        if(n.tracker&&(!component||component===n.tracker))n.tracker.tracked=null;
        if(n.handMesh&&(!component||component===n.handMesh))n.handMesh.tracked=null;
        if(n.pointer&&(!component||component===n.pointer))release(n.pointer,true);
        if(n.target&&(!component||component===n.target)){
            for(const p of pointers.slice()){
                if(p.selected===n.target)select(p,null,true);
                if(p.hovered===n.target)hover(p,null,true);
            }
        }
        for(const g of n.gestures||[])if(!component||component===g){
            if(g.recognized){g.recognized=false;emit(g,'exited')}
            g.elapsed=g.missed=0;
        }
    }
    function dispose(n){
        deactivate(n);
        if(n.tracker)remove(trackers,n.tracker);
        if(n.pointer)remove(pointers,n.pointer);
        if(n.target){
            if(n.target.linked)for(const t of n.target.transformers)transformCall(t,'OnUnlink',[n.target]);
            remove(targets,n.target);
        }
        if(n.skeleton)remove(skeletons,n.skeleton);
        if(n.handMesh)remove(meshes,n.handMesh);
        for(const g of n.gestures||[])remove(gestures,g);
    }
    const pointerOptions={enableUIInteraction:'ui',clickUIOnDown:'clickDown',pokeDepth:'depth',
        pokeWidth:'width',pokeSelectWidth:'selectWidth',pokeHoverRadius:'radius',
        pokeInteractionOffset:'pokeRadius',requirePokeFilter:'needsFilter',enableNearCasting:'near',enableFarCasting:'far',
        blockUIOnInteractableSelection:'blockUI',allowHover:'hover',allowSelect:'select',keepSelectedTargetValid:'keep',
        useForceGrab:'forceGrab',allowHoveredActivate:'hoverActivate'};
    function call(type,name,x,args){
        if(S.feedback&&S.feedback.handles(type,name))return S.feedback.call(type,name,x,args);
        if(type===base+'Transformers.XRBaseGrabTransformer')return name==='get_canProcess'?+live(x):undefined;
        if(name==='get_isActive')return +live(x);
        if(name==='get_hasValidSelect')return +!!x.selected;
        if(name==='get_curveOrigin')return S.component(x.farCaster?.$node||x.$node,'Transform');
        if(name==='get_hasOffset')return +(!!x.pointer?.selected&&!x.pointer.near);
        if(name==='get_rayEndPoint'||name==='get_lastSamplePoint'){
            const ray=S.spatial.slots[x.config.source]?.Ray;
            const ui=S.ui?.slots[x.config.source];
            return copy(x.uiTarget&&ui?.hit?.point||x.hitPoint||((x.selected||x.hovered)&&x.pose?.position)||
                (ray?add(ray.origin,scale(ray.direction,x.config.distance||12)):v()));
        }
        if(name==='get_deviceModel')return x.deviceModel;
        if(name==='get_isScrollable')return +!!x.isScrollable;
        if(name==='set_isScrollable'){x.isScrollable=!!args[0];return}
        if(['interactionAttachController','rotateReferenceFrame','manipulateAttachTransform','reticle',
            'useManipulationInput','manipulationInput','transformToFollow','pokeCollider','pokeInteractable'].includes(name.slice(4))){
            if(name.startsWith('set_')){x[name.slice(4)]=args[0];return}
            return x[name.slice(4)]??null;
        }
        const option=pointerOptions[name.slice(4)];
        if(option&&x?.config){
            const flag=!['depth','width','selectWidth','radius','pokeRadius'].includes(option);
            if(name.startsWith('set_')){
                if(x.config===x.$node.raw.interactor)x.config=Object.assign({},x.config);
                x.config[option]=flag?!!args[0]:args[0];return;
            }
            return flag?+!!x.config[option]:x.config[option];
        }
        if(name==='IsBlockedByInteractionWithinGroup')return +!!a?.blocked;
        if(name==='get_activeInteractor')return x.active||null;
        if(name==='get_containingGroup')return x.group||null;
        if(name==='ContainsGroupMember')return +x.items.includes(args[0]);
        if(name==='GetGroupMembers'){args[0].length=0;args[0].push(...x.items);return}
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
        if(name==='get_isSelected')return +(x.selectors.length>0);
        if(name==='get_isHovered')return +(x.hovers.length>0);
        if(name==='get_hasSelection')return +!!x.selected;
        if(name==='get_hasHover')return +!!x.hovered;
        if(name==='get_firstInteractorSelecting')return x.selectors[0]||null;
        if(name==='get_firstInteractableSelected')return x.selected;
        if(name==='get_interactorsSelecting')return x.selectors.slice();
        if(name==='get_interactorsHovering')return x.hovers.slice();
        if(name==='get_interactablesSelected')return x.selected?[x.selected]:[];
        if(name==='get_interactablesHovered')return x.hovered?[x.hovered]:[];
        if(name==='get_interactionManager')return manager;
        if(name==='get_transform')return S.component(x.$node,'Transform');
        if(name==='GetAttachTransform'&&x.config?.teleport)return x.teleportAnchorTransform||x.destinationAnchor||S.component(x.$node,'Transform');
        if(name==='GetAttachTransform')return S.component(S.map[x.attach]||x.$node,'Transform');
        if(name==='SelectEnter')return select(args[0],args[1]);
        if(name==='SelectExit'||name==='SelectCancel')return select(args[0],null,name==='SelectCancel');
        if(name==='HoverEnter')return hover(args[0],args[1]);
        if(name==='HoverExit'||name==='HoverCancel')return hover(args[0],null,name==='HoverCancel');
        if(name.startsWith('get_')&&x.events)return {signals:x.events,key:name.slice(4)};
        if(name.startsWith('get_'))return x[name.slice(4)];
        throw Error('Unsupported XRI operation '+type+'.'+name);
    }
    return {component,attach,hydrate,tick,handEvents,addHandComponent,syncHandMesh,deactivate,dispose,call};
}
