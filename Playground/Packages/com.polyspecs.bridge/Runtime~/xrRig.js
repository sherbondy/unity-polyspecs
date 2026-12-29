// Optional XRI rig. A group owns at most one active interactor. Input poses
// refer to the XR tracking space; casts and visual positions use world space.
function polyXRRig(M,S){
    const {v,add,sub,scale,dot,len,unit,copy,look,color}=M;
    const manipulation=polyXRManipulation(M,S);
    const follow=typeof polyXRFollow==='function'&&S.doc.xr.follow?polyXRFollow(M,S):null;
    const groups=[],modalities=[],drivers=[],visuals=[],reticles=[],volumes=[],assists=[];
    const lists={interactionGroup:groups,modality:modalities,poseDriver:drivers,interactorVisual:visuals,reticleVisual:reticles,snapVolume:volumes,gazeAssistance:assists};
    const live=c=>!!(c&&c.$enabled&&S.active(c.$node));
    function attach(n,raw){
        if(follow)follow.attach(n,raw);
        for(const key of ['sphereCaster','curveCaster',...Object.keys(lists)]){
            const data=raw[key];if(!data||data.managed)continue;
            const c=n[key]=S.attach(n,data.type);
            c.config=data;c.$enabled=data.enabled!==false;c.events=Object.create(null);
            if(lists[key])lists[key].push(c);
        }
    }
    function hydrate(n,remap){
        if(follow)follow.hydrate(n,remap);
        const node=id=>S.map[remap&&remap[id]||id],g=n.interactionGroup,m=n.modality;
        if(n.pointer){
            const p=n.pointer;
            p.rayOrigin=node(p.config.rayOrigin);
            p.nearCaster=caster(node(p.config.nearCaster),'sphereCaster');
            p.farCaster=caster(node(p.config.farCaster),'curveCaster');
        }
        if(g){
            g.items=[];g.overrides=[];g.active=null;
            for(const [id,group] of g.config.members){
                const member=node(id)?.[group?'interactionGroup':'pointer'];
                if(!member||member.group||member===g)continue;
                for(let p=g;p;p=p.group)if(p===member)throw Error('Cycle in XR interaction groups');
                g.items.push(member);member.group=g;
            }
            for(const [from,to] of g.config.overrides||[]){
                const a=node(from),b=node(to);
                if(a&&b)g.overrides.push([a,b]);
            }
            S.interaction.prepareGroup(g);
        }
        if(n.raw.controllerHands){
            const manager=n.scripts.find(s=>s.$type==='XR.Interaction.Toolkit.Inputs.XRInputModalityManager');
            if(manager)for(const side of ['Left','Right']){
                if(!(n.raw.controllerHands&(side==='Left'?1:2)))continue;
                const hand='m_'+side+'Hand',controller='m_'+side+'Controller';
                if(!manager[hand]&&manager[controller]){
                    manager[hand]=manager[controller];
                    manager[controller]=null;
                }
                // A clone can already have the adapted fields.
                if(manager[hand]&&!manager[controller])manager[hand].$node.controllerHand=true;
            }
        }
        if(m){
            m.hands=m.config.hands.map(node);m.controllers=m.config.controllers.map(node);
            m.state=-1;
            for(const name of Object.keys(m.config.events||{}))
                m.events[name]=S.listeners(m.config.events[name],remap);
        }
        if(n.snapVolume){
            const c=n.snapVolume;
            c.interactable=node(c.config.target)?.target||null;
            c.snapToCollider=S.decode(c.config.snapTo,remap);
            c.disableSnapColliderWhenSelected=c.config.disable;
            setSnap(c,S.decode(c.config.collider,remap));
        }
        if(n.gazeAssistance){
            const a=n.gazeAssistance;
            a.m_GazeInteractor=a.gazeInteractor=node(a.config.gaze)?.pointer||null;
            a.m_AimAssistRequiredAngle=a.config.angleLimit;
            a.m_AimAssistRequiredSpeed=a.config.speed;
            a.m_AimAssistPercent=a.config.percent;
            a.m_AimAssistMaxSpeedPercent=a.config.maxSpeed;
            a.fallbackDivergence=a.config.angle;
            a.hideCursorWithNoActiveRays=a.config.hide;
            a.rayInteractors=a.config.rays.map(([id,teleportRay])=>({interactor:node(id)?.pointer,teleportRay,fallback:false}));
        }
        if(n.reticleVisual){
            const c=n.reticleVisual;
            Object.assign(c,c.config,{reticlePrefab:S.decode(c.config.reticlePrefab,remap),reticleActive:false,
                endPoint:v(),endNormal:v()});
        }
        const visual=n.interactorVisual;
        if(visual){
            visual.pointer=node(visual.config.pointer)?.pointer;
            visual.reticle=visual.config.defaultCursor?S.decode(visual.config.defaultCursor,remap):S.component(node(visual.config.reticle),'GameObject');
            visual.blockedReticle=S.decode(visual.config.blockedCursor,remap)||null;
            for(const key of ['idle','hover','select','ui','press']){
                const obj=visual.config[key]?.reticle;
                if(obj)(visual.overrides??={})[key]=S.decode(obj,remap);
            }
            visual.target=node(visual.config.line);
        }
    }
    // Gaze interactors create a snap volume at runtime when none is
    // authored. Prefer an existing trigger, then the first eligible shape.
    function addVolume(n,type){
        if(n.snapVolume&&!n.snapVolume.$dead)return null;
        const shapes=(n.shapes||[]).filter(s=>!s.d2&&!s.component.$dead&&
            (['BoxCollider','SphereCollider','CapsuleCollider'].includes(s.kind)||s.kind==='MeshCollider'&&s.convex));
        const shape=shapes.find(s=>s.trigger)||shapes[0];
        const c=n.snapVolume=S.attach(n,type);
        c.$role='snapVolume';c.events=Object.create(null);
        c.config={type,enabled:true,disable:true};
        c.disableSnapColliderWhenSelected=true;
        c.interactable=null;
        c.snapToCollider=null;
        if(shape){shape.trigger=true;setSnap(c,shape.component)}
        volumes.push(c);
        if(S.active(n))S.interaction.activate(n);
        return c;
    }
    function setSnap(c,collider){
        if(c.snapCollider?.snapVolume===c)c.snapCollider.snapVolume=null;
        c.snapCollider=collider;
        if(collider)collider.snapVolume=c;
    }
    function updateSnap(c,enabled=live(c)){
        const col=c.snapCollider;
        if(!col?.shape||col.$dead)return;
        const show=!!enabled&&!(c.disableSnapColliderWhenSelected&&c.interactable?.selectors?.length);
        if(show!==col.shape.enabled)S.call('Collider','set_enabled',col,[+show]);
    }
    function bindVolume(c,enabled){
        if(!c||!!c.boundVolume===enabled)return;
        c.boundVolume=enabled;
        if(enabled){
            if(!c.interactable||c.interactable.$dead){
                for(let n=c.$node;n;n=S.map[n.parent])if(n.target&&!n.target.$dead){
                    c.interactable=n.target;break;
                }
            }
            if(c.snapCollider?.shape)c.snapCollider.shape.trigger=true;
        }
        updateSnap(c,enabled);
    }
    function selectedVolume(x){
        for(const c of volumes)if(c.boundVolume&&c.interactable===x&&c.disableSnapColliderWhenSelected)updateSnap(c);
    }
    function volumeFor(collider){
        const c=collider?.snapVolume;
        return live(c)&&live(c.interactable)&&(!c.disableSnapColliderWhenSelected||!c.interactable.selectors.length)?c:null;
    }
    function snapPoint(c,point,attach){
        const x=c.interactable,n=attach&&x?.attach&&S.map[x.attach]||x?.$node||c.$node;
        const source=c.snapToCollider;
        const center=S.world(n).p;
        if(!source?.shape?.enabled||!S.active(source.$node))return copy(center);
        return S.physics.closest(S.physics.shape(source.$node,source.shape),attach?center:point);
    }
    function volumeCall(x,name,args){
        if(name==='GetClosestPoint')return snapPoint(x,args[0],false);
        if(name==='GetClosestPointOfAttachTransform')return snapPoint(x,null,true);
        const prop=name.slice(4)==='interactableObject'?'interactable':name.slice(4);
        if(name.startsWith('set_')){
            if(prop==='snapCollider'){
                if(x.snapCollider===args[0])return;
                S.interaction.changeSnap(x,()=>{
                    setSnap(x,args[0]);
                    if(live(x)&&args[0]?.shape){
                        args[0].shape.trigger=true;updateSnap(x);
                    }
                });
            }
            else{
                x[prop]=prop==='disableSnapColliderWhenSelected'?!!args[0]:args[0];
                if(live(x)&&(prop==='disableSnapColliderWhenSelected'||prop==='interactable'))updateSnap(x);
            }
            return;
        }
        return typeof x[prop]==='boolean'?+x[prop]:x[prop]??null;
    }
    function filterVolumes(p,boxes){
        if(!volumes.length||p.config.snapVolumes===undefined)return boxes;
        const trigger=p.config.triggers??2,include=trigger===2||trigger===0&&S.doc.queriesHitTriggers!==false;
        return boxes.filter(b=>{
            const c=b.source.component;
            if(c?.snapVolume)return p.config.snapVolumes===1&&!!volumeFor(c);
            return !b.source.trigger||include;
        });
    }
    function modalitiesChanged(initial=false){
        for(const c of modalities){
            if(!live(c))continue;
            let state=0;
            for(let i=0;i<2;i++){
                const slot=S.spatial.slots[i+1];
                if(slot.Tracked&&!slot.Canceled)state|=1<<i;
            }
            if(state===c.state)continue;
            const old=c.state;c.state=state;
            function show(n,on){
                if(!n||n.dead||n===c.$node)return;
                if(initial)S.rawActive(n,on);
                else S.enable(n,on);
            }
            for(let i=0;i<2;i++){
                const tracked=!!(state&(1<<i));
                show(c.controllers[i],tracked&&!c.hands[i]);
                show(c.hands[i],tracked);
            }
            if(old<=0&&state)S.signal(c,'trackedHandModeStarted');
            else if(old>0&&!state)S.signal(c,'trackedHandModeEnded');
        }
    }
    function pose(side,role){
        if(!role)return null;
        if(side===-1){
            const gaze=S.actions?.gaze();
            if(role==='gaze'||role==='gazeOrHead'&&gaze)return gaze;
            const viewer=S.map[S.doc.camera];
            if(!viewer)return null;
            const w=S.world(viewer);return {position:w.p,rotation:w.q};
        }
        const raw=i=>S.spatial.pose(side,i);
        if(role==='wrist')return raw(0);
        if(role==='poke')return raw(10);
        if(role==='grip')return raw(1);
        if(role==='pinch'){
            const a=raw(5),b=raw(10);
            return a&&b?{position:scale(add(a.position,b.position),.5),rotation:b.rotation}:null;
        }
        const slot=S.spatial.slots[side];
        return slot.Tracked?{position:slot.Ray.origin,rotation:look(slot.Ray.direction)}:null;
    }
    function drive(c){
        if(!live(c))return;
        const cfg=c.config,p=pose(cfg.source,cfg.position),r=pose(cfg.source,cfg.rotation);
        c.hasPose=!!(p||r);
        if(p)S.move(c.$node,p.position);
        if(r)S.turn(c.$node,r.rotation);
    }
    function poses(){
        for(const c of drivers)drive(c);
        if(follow)follow.poses();
    }
    // Resolve a single assisted pose per source and frame before UI or
    // physics queries. Never manufacture a tracked hand from a head pose.
    function assist(){
        for(const a of assists){
            const gaze=live(a)&&live(a.gazeInteractor)?unassisted(a.gazeInteractor):null;
            let lock=a.rayInteractors.find(r=>r.fallback&&!r.teleportRay&&live(r.interactor)&&r.interactor.selected);
            let any=false;
            for(const row of a.rayInteractors){
                const p=row.interactor,slot=live(p)&&unassisted(p);
                if(!gaze||!slot||!slot.Tracked||slot.Canceled||p===a.gazeInteractor){row.fallback=false;continue}
                const pressed=p.buttons?.press??slot.Held;
                if(!pressed&&!p.selected){
                    row.fallback=(!lock||row===lock)&&dot(unit(slot.Ray.direction),unit(gaze.Ray.direction))<
                        Math.cos(M.clamp(a.fallbackDivergence,0,90)*M.rad);
                }
                if(!row.fallback||lock&&lock!==row)continue;
                const selected=!row.teleportRay&&p.selected;
                if(selected)lock=row;
                let origin=gaze.Ray.origin,rotation=gaze.Rotation;
                if(selected){
                    const weight=M.clamp(len(sub(p.pose.position,origin))/.5);
                    origin=add(slot.Ray.origin,scale(sub(origin,slot.Ray.origin),weight));
                    const start=slot.Rotation,sign=M.dot(start,rotation)+start.w*rotation.w<0?-1:1;
                    const blend=k=>(1-weight)*start[k]+weight*sign*rotation[k];
                    rotation=M.qnorm(M.q(blend('x'),blend('y'),blend('z'),blend('w')));
                }
                const direction=M.rotate(rotation,v(0,0,1));
                p.assisted={frame:S.time.frameCount,teleport:row.teleportRay,hand:slot.Ray,
                    slot:{...slot,Ray:{origin,direction},Rotation:rotation,Point:add(origin,direction)}};
                any=true;
            }
            if(a.gazeInteractor)a.gazeInteractor.hideCursor=live(a)&&a.hideCursorWithNoActiveRays&&(!any||!!lock);
        }
    }
    function slotFor(p){return p.assisted?.frame===S.time.frameCount?p.assisted.slot:unassisted(p)}
    function unassisted(p){
        const slot=S.spatial.slots[p.config.source];
        if(p.rayOrigin&&S.active(p.rayOrigin)&&(p.config.gaze||slot?.Tracked)){
            // A ray-only sample may lack wrist joints. Only replace its
            // measured ray when a driver actually supplied the authored pose.
            const filter=p.rayOrigin.raw.managedStabilizer;
            let target=p.rayOrigin.stabilizer?.targetTransform?.$node||
                filter&&p.rayOrigin.scripts.find(c=>c.$type===filter)?.m_Target?.$node||p.rayOrigin;
            while(target&&!target.poseDriver)target=S.map[target.parent];
            if(target?.poseDriver?.hasPose&&live(target.poseDriver)){
                const w=S.world(p.rayOrigin),direction=M.rotate(w.q,v(0,0,1));
                return {...slot,Tracked:true,Ray:{origin:w.p,direction},Point:add(w.p,direction),Rotation:w.q};
            }
        }
        if(!p.config.gaze)return slot;
        const driver=p.$node.poseDriver;
        const role=driver?.config?.rotation||'gazeOrHead';
        const poseValue=pose(-1,role);
        if(!poseValue)return null;
        const origin=poseValue.position,direction=M.rotate(poseValue.rotation,v(0,0,1));
        const ray={origin,direction};
        return {Tracked:true,Held:false,Down:false,Ray:ray,Rotation:poseValue.rotation,Point:add(origin,direction)};
    }
    function near(p){return p.config.near!==false&&(!p.nearCaster||live(p.nearCaster))}
    function far(p){return p.config.far!==false&&(!p.farCaster||live(p.farCaster))}
    function owner(p){return live(p.group)?p.group:null}
    function root(p){
        let c=p;
        while(owner(c))c=c.group;
        return c;
    }
    function uiOrder(items){
        if(!groups.length)return items;
        const ordered=[],seen=new Set();
        function walk(member){
            if(member.items){if(live(member))for(const child of member.items)walk(child)}
            else if(items.includes(member))ordered.push(member);
        }
        for(const p of items){
            const top=root(p);
            if(!seen.has(top)){seen.add(top);walk(top)}
        }
        return ordered;
    }
    function selected(member){
        const p=member.active||member;
        if(!live(p)||!p.config||p.items)return false;
        if(p.config.socket)return !!(p.config.active&&p.selected);
        if(p.config.managedDirect||p.config.managedRay)return p.directReady&&!!(p.selected||p.hovered&&p.pressed);
        const slot=slotFor(p);
        return !!(slot&&slot.Tracked&&!slot.Canceled&&(p.selected||p.hovered&&
            (p.selectGesture?p.selectGesture.recognized:p.buttons?p.buttons.press:slot.Held||slot.Down)));
    }
    function interact(pointers,run,cancel,canOverride){
        const visited=new Set();
        function visit(c,blocked){
            if(!c.items){
                c.blocked=blocked;
                if(blocked)cancel(c);
                else run(c);
                return !blocked&&(c.selected||c.hovered||c.uiTarget)?c:null;
            }
            const items=c.items.slice();
            const previous=c.active;
            let preferred=previous&&items.find(child=>(child===previous||child.active===previous)&&selected(child));
            const target=previous&&(previous.selected||previous.hovered);
            if(!blocked&&target&&c.overrides.length){
                const last=items.find(child=>child===previous||child.active===previous);
                const preempt=items.find(child=>c.overrides.some(pair=>pair[0]===last?.$node&&pair[1]===child.$node)&&
                    canOverride(child,target));
                if(preempt){
                    if(previous)cancel(previous);
                    preferred=preempt;
                }
            }
            if(preferred&&items[0]!==preferred)items.unshift(items.splice(items.indexOf(preferred),1)[0]);
            let current=null;
            for(const child of items){
                if(child.$node.dead||owner(child)!==c)continue;
                const hit=visit(child,blocked||!!current);
                if(hit&&!current)current=hit;
            }
            c.active=current;
            return current;
        }
        for(const p of pointers){
            const top=root(p);
            if(visited.has(top))continue;
            visited.add(top);visit(top,false);
        }
    }
    // Conservative advancement against the same oriented geometry as raycasts.
    // A cone uses a radius that increases with distance. Always prefer a
    // straight hit and never acquire a target behind a direct occluder.
    const paths=polyXRPaths(M,S,straight);
    const castContract='XR.Interaction.Toolkit.Interactors.Casters.IInteractionCaster';
    const curveContract='XR.Interaction.Toolkit.Interactors.Casters.ICurveInteractionCaster';
    function caster(n,key){
        if(!n)return null;
        const settings=n.raw[key];
        if(!settings?.managed)return n[key]||null;
        return n.scripts.find(c=>c.$type===settings.type&&!c.$dead)||null;
    }
    function method(c,op,curve=false){
        return S.doc.types?.$callbacks?.[c?.$type]?.[curve?curveContract:castContract]?.[op];
    }
    function invoke(c,name,curve=false,...args){
        const id=method(c,name,curve);
        if(id!=null)return S.run(id,[c,...args]);
    }
    function authored(n){
        for(let root=n;root;root=S.map[root.parent]){
            if(root.raw.managedStabilizer||root.stabilizer)return true;
            // A controller root supplies one pose. A tracked hand can aim
            // independently of the pinch. Preserve any more specific driver.
            if(root.controllerHand)return false;
            const driver=root.poseDriver;
            if(driver&&driver.hasPose&&live(driver))return true;
        }
        return false;
    }
    // A SPECS source may provide a pinch and an aim ray without a
    // TrackedPoseDriver. Give each caster its own fallback pose. Never
    // move the user's rig or overwrite an explicit origin.
    function aim(p,slot,center){
        if(!authored(p.$node)){
            S.move(p.$node,center||slot.Ray.origin);
            S.turn(p.$node,slot.Rotation||look(slot.Ray.direction));
        }
        // A single SPECS hand provides two distinct transforms. Preserve
        // assigned origins and let the installed caster handle stabilization.
        const c=p.farCaster;
        if(!c||!live(c)||authored(c.$node))return;
        const origin=invoke(c,'get_castOrigin')?.$node;
        if(origin!==c.$node&&origin!==p.aimOrigin)return;
        if(!p.aimOrigin||p.aimOrigin.dead)
            p.aimOrigin=S.makeNode({name:'Aim pose',parent:p.$node.id,generated:true,xrAttach:true});
        S.move(p.aimOrigin,slot.Ray.origin);
        S.turn(p.aimOrigin,look(slot.Ray.direction));
        if(origin!==p.aimOrigin)invoke(c,'set_castOrigin',false,S.component(p.aimOrigin,'Transform'));
    }
    function query(p,far,position,direction){
        const c=far?p.farCaster:p.nearCaster;
        if(!c||method(c,'TryGetColliderTargets',far)==null)return null;
        const key=far?'$farQuery':'$nearQuery';
        const result=p[key]??={colliders:[],hits:[]};
        if(result.frame===S.time.frameCount&&result.caster===c)return result;
        result.caster=c;result.frame=S.time.frameCount;
        const origin=invoke(c,'get_castOrigin');
        const auto=position&&origin?.$node===c.$node&&!authored(c.$node);
        if(auto){
            if(!result.source||result.source.dead)
                result.source=S.makeNode({name:far?'Aim pose':'Pinch pose',parent:p.$node.id,generated:true,xrAttach:true});
            S.move(result.source,position);
            S.turn(result.source,direction?look(direction):S.world(origin.$node).q);
            invoke(c,'set_castOrigin',false,S.component(result.source,'Transform'));
        }
        try{
            result.colliders.length=0;result.hits.length=0;
            const manager=S.interaction.managerFor(p);
            const valid=far?invoke(c,'TryGetColliderTargets',true,manager,result.colliders,result.hits):
                invoke(c,'TryGetColliderTargets',false,manager,result.colliders);
            if(!valid){result.colliders.length=0;result.hits.length=0}
            const t=invoke(c,'get_effectiveCastOrigin');
            result.origin=t&&S.world(t.$node).p||position;
            if(far){
                result.end=invoke(c,'get_lastSamplePoint',true);
                for(const hit of result.hits){
                    hit.travel=len(sub(hit.point,result.origin));
                    hit.endpoint=1;
                }
            }
        }finally{
            if(auto)invoke(c,'set_castOrigin',false,origin);
        }
        return result;
    }
    function cast(p,ray,boxes,many=false){
        const data=query(p,true,ray.origin,ray.direction);
        if(data)return many?data.hits:data.hits[0]||null;
        return paths.cast(p,ray,filterVolumes(p,boxes),many);
    }
    function endPoint(p,normal,args){
        const ui=p.uiTarget&&S.ui?.slots[p.config.source]?.hit;
        const hit=p.currentHit;
        const far=!p.near&&p.selected;
        const snap=hit?.collider&&volumeFor(hit.collider);
        const attach=args[1]&&far||!normal&&args[2]&&snap?.interactable;
        if(attach){
            const tr=S.interaction.attachTarget(attach,p);
            const w=S.world(tr);
            S.write(args[0],normal?M.rotate(w.q,p.localEndNormal||v(0,1)):copy(w.p));
            return 3;
        }
        const data=ui||hit;
        const node=data?.transform?.$node;
        if(!ui&&node&&data.normal)p.localEndNormal=M.rotate(M.inv(S.world(node).q),data.normal);
        S.write(args[0],copy(normal?data?.normal||v():data?.point||p.hitPoint||v()));
        return !data?0:ui?4:far||p.candidates?.length?2:1;
    }
    function straight(p,ray,boxes,distance,many=false){
        const c=p.config,trigger=volumes.length&&c.snapVolumes!==undefined?2:c.triggers??2;
        const rays=S.physics.cast(ray,distance,c.mask,trigger,false,-Infinity,Infinity,boxes);
        const direct=rays[0]||null;
        if(!c.cast||direct&&c.cast===2)return many?rays:direct;
        const slope=c.cast===2?Math.tan(Math.min(80,Math.max(0,c.coneAngle||0))*M.rad):0;
        const radius=c.cast===1?Math.max(0,c.sphereRadius||0):0;
        if(!radius&&!slope)return many?rays:direct;
        if(radius&&S.physics.sweeps){
            const sweeps=S.physics.sweeps,shape=sweeps.capsule(ray.origin,ray.origin,radius);
            const hits=sweeps.cast(shape,ray.direction,distance,c.mask,trigger,false,boxes);
            return many?hits:hits[0]||null;
        }
        const dir=unit(ray.direction);
        const results=[];
        let best=direct,limit=many?distance:best?best.distance:distance;
        for(const b of boxes){
            if(b.d2||!(c.mask&(1<<b.n.layer))||b.source.trigger&&(trigger===1||!trigger&&S.doc.queriesHitTriggers===false))continue;
            const delta=sub(b.center,ray.origin),depth=dot(delta,dir),bound=len(b.h)+radius;
            if(depth+bound<0||depth-bound>limit||len(sub(delta,scale(dir,depth)))>bound+limit*slope)continue;
            let d=0;
            for(let i=0;i<28&&d<=limit;i++){
                const center=add(ray.origin,scale(dir,d)),point=S.physics.closest(b,center);
                const gap=len(sub(center,point))-radius-slope*d;
                if(gap<1e-5){
                    if(d>0&&(many||!best||d<limit)){
                        if(!many)limit=d;
                        best={point,distance:d,collider:b.source.component,normal:unit(sub(center,point)),
                            transform:S.component(b.owner||b.n,'Transform'),rigidbody:S.component(b.owner,'Rigidbody')};
                        if(many)results.push(best);
                    }
                    break;
                }
                d+=gap/(1+slope);
            }
        }
        return many?results.sort((a,b)=>a.distance-b.distance):best;
    }
    // Unity's reticle is a separate root instance, not a point on the line
    // renderer. Keep its activation independent of the source prefab.
    const customProvider='XR.Interaction.Toolkit.Interactors.Visuals.IXRCustomReticleProvider';
    const customView='XR.Interaction.Toolkit.Interactables.Visuals.IXRInteractableCustomReticle';
    const alive=o=>o?.$node&&!o.$node.dead;
    function script(n,contract,method){
        return n.scripts?.find(item=>!item.$dead&&S.serviceMethod(contract,item,method)!=null);
    }
    function providerBelow(n){
        if(!n||n.dead)return null;
        const value=n.interactorVisual||script(n,customProvider,'AttachCustomReticle');
        if(value)return value;
        for(const child of S.childNodes(n)){
            const result=providerBelow(child);
            if(result)return result;
        }
        return null;
    }
    function activeMarker(obj,on){
        if(alive(obj)&&obj.$node.active!==on)S.enable(obj.$node,on);
    }
    function useMarker(v,obj){
        if(v.displayed!==obj){
            activeMarker(v.displayed,false);
            v.displayed=obj;
        }
        activeMarker(obj,true);
    }
    function provide(v,instance,attach){
        const method=attach?'AttachCustomReticle':'RemoveCustomReticle';
        const id=S.serviceMethod(customProvider,v,method);
        if(id!=null)return S.run(id,attach?[v,instance]:[v]);
        if(!v||v.$node.interactorVisual!==v)return 0;
        v.preferCustom=!!attach;
        v.customInstance=attach?instance:null;
        if(!attach)useMarker(v,null);
        return 1;
    }
    function removeMarker(x,p){
        const cache=x.markers,item=cache?.get(p);
        if(!item)return;
        cache.delete(p);
        const {obj,provider}=item;
        if(alive(obj)){
            const handler=script(obj.$node,customView,'OnReticleDetaching');
            if(handler)S.run(S.serviceMethod(customView,handler,'OnReticleDetaching'),[handler]);
            if(alive(obj))S.destroyObject(obj);
        }
        if(alive(provider)&&!cache.has(p))provide(provider,null,false);
    }
    function customMarker(x,p,on){
        removeMarker(x,p);
        if(!on||!alive(x.customReticle))return;
        const provider=providerBelow(p?.$node);
        if(!provider)return;
        const prefab=x.customReticle;
        if(prefab.$node===p.$node||prefab.$node===x.$node)
            throw S.exception('A reticle cannot clone its owner.','System.InvalidOperationException');
        // One prefab instance per interactor. Both hands may point at the
        // same target and each must release its own event subscriptions.
        const obj=S.duplicate(prefab.$node,[],null,prefab);
        if(!obj)return;
        (x.markers??=new Map()).set(p,{obj,provider});
        provide(provider,obj,true);
        const handler=script(obj.$node,customView,'OnReticleAttached');
        if(handler)S.run(S.serviceMethod(customView,handler,'OnReticleAttached'),[handler,x,provider]);
    }
    function forgetMarkers(x){
        if(x.markers)for(const p of Array.from(x.markers.keys()))removeMarker(x,p);
    }
    function prepareMarker(c,obj){
        if(!alive(obj))return null;
        if(obj.$node.prefab){
            if(!c.instances)c.instances=new Map();
            if(alive(c.instances.get(obj)))return c.instances.get(obj);
            const source=obj;
            obj=S.duplicate(obj.$node,[],null,obj);
            c.instances.set(source,obj);
        }
        activeMarker(obj,false);
        return obj;
    }
    function markerProperty(c,key,source){
        if(c[key]===source)return;
        if(c.displayed===c[key])useMarker(c,null);
        c[key]=prepareMarker(c,source);
    }
    function markers(c){
        if(c.hasMarkers)return;
        c.hasMarkers=true;
        for(const k of ['reticle','blockedReticle'])c[k]=prepareMarker(c,c[k]);
        if(c.overrides)for(const k of Object.keys(c.overrides))
            c.overrides[k]=prepareMarker(c,c.overrides[k]);
    }
    function updateMarker(c,key,point,normal){
        if(key==='idle'||!point){useMarker(c,null);return}
        const target=c.pointer?.hovered;
        const blocked=target&&target.selectors.length&&!target.config.multiple&&!target.selectors.includes(c.pointer);
        const obj=c.preferCustom?c.customInstance:blocked?c.blockedReticle:c.overrides?.[key]||c.reticle;
        if(!alive(obj)){useMarker(c,null);return}
        S.move(obj.$node,point);
        if(normal&&len(normal)>1e-6)S.turn(obj.$node,look(scale(normal,-1),v(0,1,0)));
        useMarker(c,obj);
    }
    function freeMarkers(c){
        useMarker(c,null);
        if(c.instances)for(const item of c.instances.values())if(alive(item))S.destroyObject(item);
        c.instances=null;
    }
    function show(c,on){
        c.reticleActive=!!on;
        const n=c.instance?.$node;
        if(n&&!n.dead&&n.active!==c.reticleActive)S.enable(n,c.reticleActive);
    }
    function clearInstance(c){
        if(!c.instance)return;
        const owned=c.instance;
        c.instance=null;
        if(!owned.$node.dead)S.destroyObject(owned);
    }
    function instantiate(c){
        clearInstance(c);
        const source=c.reticlePrefab;
        if(source&&!source.$node.dead){
            if(source.$node===c.$node)throw S.exception('A reticle cannot instantiate its own interactor.','System.InvalidOperationException');
            c.instance=S.duplicate(source.$node,[],null,source);
        }
        show(c,false);
    }
    function awake(c){
        if(c.created||!S.active(c.$node))return;
        c.created=true;
        instantiate(c);
    }
    function reticleCall(c,name,a){
        const key=name.slice(4);
        if(name.startsWith('get_'))return typeof c[key]==='boolean'?+c[key]:c[key];
        if(key==='reticleActive'){show(c,a);return}
        c[key]=typeof c[key]==='boolean'?!!a:a;
        if(key==='reticlePrefab'&&c.created)instantiate(c);
    }
    function reticle(c){
        const p=c.$node.pointer;
        if(!live(c)||!live(p)||p.hideCursor||p.selected&&!c.drawWhileSelecting||
            p.blocked&&p.config.disableVisualsWhenBlockedInGroup!==false)return show(c,false);
        const slot=slotFor(p);
        if(!p.config.socket&&(!slot?.Tracked||slot.Canceled))return show(c,false);
        const n=c.instance?.$node;
        if(!n||n.dead)return show(c,false);
        const at=S.world(S.map[p.attach]||p.$node);
        let point=v(),normal=v(),hit;
        if(p.config.mode===2){
            const ui=p.uiTarget&&S.ui?.slots[p.config.source]?.hit;
            hit=ui||p.currentHit;
            if(hit){
                point=hit.point;normal=hit.normal||normal;
                if(ui&&dot(slot.Ray.direction,normal)>0)normal=scale(normal,-1);
            }else if(c.drawOnNoHit){
                const curve=paths.path(p,slot.Ray);
                point=curve.points[curve.points.length-1]||point;
            }
        }else{
            const ray={origin:at.p,direction:M.rotate(at.q,v(0,0,1))};
            hit=S.physics.raycast(ray,c.maxRaycastDistance,c.raycastMask,0,S.physics.all());
            if(hit){point=hit.point;normal=hit.normal}
        }
        if(!hit&&!c.drawOnNoHit)return show(c,false);
        // XRI resets the velocity once per frame, then reuses it for the
        // normal after smoothing the endpoint.
        const ref=S.ref({},'velocity',v());
        const smooth=(a,b)=>S.call('Vector3','SmoothDamp',null,[a,b,ref,c.endpointSmoothingTime]);
        c.endPoint=smooth(c.endPoint,point);c.endNormal=smooth(c.endNormal,normal);
        S.move(n,c.endPoint);
        const origin=S.map[S.doc.xr.space],up=origin?M.rotate(S.world(origin).q,v(0,1,0)):v(0,1,0);
        if(c.alignPrefabWithSurfaceNormal&&hit){
            const d=dot(c.endNormal,up);
            const axis=Math.abs(Math.abs(d)-1)<1e-6?scale(M.rotate(S.world(c.$node).q,v(0,0,1)),d):up;
            const normal=unit(c.endNormal),forward=sub(axis,scale(normal,dot(axis,normal)));
            if(len(forward)>1e-5)S.turn(n,look(forward,normal));
        }else S.turn(n,look(up,unit(sub(at.p,c.endPoint))));
        const factor=c.prefabScalingFactor*(c.undoDistanceScaling?len(sub(at.p,c.endPoint)):1);
        S.setLocalScale(n,v(factor,factor,factor));
        show(c,true);
    }
    function detachReticle(c){
        if(!c)return;
        clearInstance(c);
        const i=reticles.indexOf(c);
        if(i>=0)reticles.splice(i,1);
        if(c.$node.reticleVisual===c)c.$node.reticleVisual=null;
    }
    function draw(){
        for(const c of reticles)reticle(c);
        for(const visual of visuals){
            const p=visual.pointer,n=visual.target;
            if(!n||!n.line||n.dead){useMarker(visual,null);continue}
            markers(visual);
            const slot=p&&slotFor(p);
            const assisted=p?.assisted?.frame===S.time.frameCount?p.assisted:null;
            const shown=live(visual)&&live(p)&&!p.hideCursor&&!p.blocked&&slot&&slot.Tracked&&!slot.Canceled&&!p.near&&!p.uiNear&&far(p);
            if(!shown){n.visible=false;useMarker(visual,null);continue}
            const cfg=visual.config,origin=assisted?.hand.origin||slot.Ray.origin;
            const aim=p.uiTarget?S.ui?.slots[p.config.source]?.hit?.point:p.hovered||p.selected?p.pose.position:null;
            const max=cfg.length||p.config.distance||10;
            const end=aim||add(origin,scale(slot.Ray.direction,cfg.extend?max:Math.min(max,cfg.rest??.3)));
            const diff=sub(end,origin),span=Math.min(max,len(diff)),dir=unit(diff);
            const start=Math.max(0,cfg.start||0),finish=span-Math.max(0,cfg.end||0);
            if(!p.config.lineType&&finish<=start){n.visible=false;useMarker(visual,null);continue}
            const line=n.line;
            line.world=true;line.loop=false;line.localZ=false;
            const drawRay=assisted?{origin,direction:slot.Ray.direction}:slot.Ray;
            line.points=p.config.lineType?paths.render(p,drawRay,cfg,aim):[add(origin,scale(dir,start)),add(origin,scale(dir,finish))];
            n.visible=line.points.length>1;
            const key=p.uiTarget?(p.pressed?'press':'ui'):p.selected?'select':p.hovered?'hover':'idle';
            line.revision++;
            const hit=p.uiTarget?S.ui?.slots[p.config.source]?.hit:p.currentHit;
            updateMarker(visual,key,aim,hit?.normal||scale(dir,-1));
            if(key===visual.key)continue;
            visual.key=key;
            const style=cfg[key],base=n.raw.line;
            line.colors=(style?.colors||base.colors).map(a=>color(...a));
            line.widths=style?.widths||base.widths;
            line.width=style?.widths?1:base.width;
            S.lines.profile(line,base,style);
        }
    }
    function deactivate(n,component){
        if(n.interactorVisual&&(!component||component===n.interactorVisual||component===n.pointer))useMarker(n.interactorVisual,null);
        if(n.reticleVisual&&(!component||component===n.reticleVisual||component===n.pointer))show(n.reticleVisual,false);
        const g=n.interactionGroup;
        if(g&&(!component||component===g))g.active=null;
        if(n.pointer)for(let group=n.pointer.group;group;group=group.group)
            if(group.active===n.pointer)group.active=null;
        if(n.modality&&(!component||n.modality===component))n.modality.state=-1;
    }
    function detach(n,component=null){
        if(n.interactorVisual&&(!component||component===n.interactorVisual))freeMarkers(n.interactorVisual);
        if(n.reticleVisual&&(!component||component===n.reticleVisual))detachReticle(n.reticleVisual);
        if(n.snapVolume&&(!component||component===n.snapVolume))setSnap(n.snapVolume,null);
        for(const c of [n.pointer,n.interactionGroup])if(c&&(!component||component===c)){
            if(c.group)c.group.items=c.group.items.filter(child=>child!==c);
            if(c.items)for(const child of c.items)child.group=null;
        }
        for(const [key,items] of Object.entries(lists)){
            if(!n[key]||component&&n[key]!==component)continue;
            const index=items.indexOf(n[key]);if(index>=0)items.splice(index,1);
            if(component)n[key]=null;
        }
    }
    function dispose(n){
        if(follow)follow.dispose(n);
        detach(n);
    }
    return {attach,hydrate,awake,aim,drive,addVolume,bindVolume,selectedVolume,reticleCall,detach,show,provide,customMarker,forgetMarkers,markerProperty,markers,follow,manipulation,modalitiesChanged,poses,assist,slotFor,near,far,uiOrder,interact,paths,volumeCall,volumeFor,snapPoint,
        cast,query,endPoint,casterCall:invoke,draw,deactivate,dispose};
}
