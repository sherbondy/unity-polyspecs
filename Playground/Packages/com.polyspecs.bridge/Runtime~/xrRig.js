// Optional XRI rig. A group owns at most one active interactor. Input poses
// refer to the XR tracking space; casts and visual positions use world space.
function polyXRRig(M,S){
    const {v,add,sub,scale,dot,len,unit,copy,look,color}=M;
    const manipulation=polyXRManipulation(M,S);
    const follow=typeof polyXRFollow==='function'&&S.doc.xr.follow?polyXRFollow(M,S):null;
    const groups=[],modalities=[],drivers=[],visuals=[],volumes=[],assists=[];
    const lists={interactionGroup:groups,modality:modalities,poseDriver:drivers,interactorVisual:visuals,snapVolume:volumes,gazeAssistance:assists};
    const live=c=>!!(c&&c.$enabled&&S.active(c.$node));
    function attach(n,raw){
        if(follow)follow.attach(n,raw);
        for(const key of ['sphereCaster','curveCaster',...Object.keys(lists)]){
            const data=raw[key];if(!data)continue;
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
            p.nearCaster=node(p.config.nearCaster)?.sphereCaster;
            p.farCaster=node(p.config.farCaster)?.curveCaster;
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
            a.gazeInteractor=node(a.config.gaze)?.pointer||null;
            a.fallbackDivergence=a.config.angle;
            a.hideCursorWithNoActiveRays=a.config.hide;
            a.rayInteractors=a.config.rays.map(([id,teleportRay])=>({interactor:node(id)?.pointer,teleportRay,fallback:false}));
        }
        const visual=n.interactorVisual;
        if(visual){
            visual.pointer=node(visual.config.pointer)?.pointer;
            visual.reticle=S.component(node(visual.config.reticle),'GameObject');
            visual.target=node(visual.config.line);
        }
    }
    function setSnap(c,collider){
        if(c.snapCollider?.snapVolume===c)c.snapCollider.snapVolume=null;
        c.snapCollider=collider;
        if(collider)collider.snapVolume=c;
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
            if(prop==='snapCollider')setSnap(x,args[0]);
            else x[prop]=args[0];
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
    function poses(){
        for(const c of drivers)if(live(c)){
            const cfg=c.config,p=pose(cfg.source,cfg.position),r=pose(cfg.source,cfg.rotation);
            c.hasPose=!!(p||r);
            if(p)S.move(c.$node,p.position);
            if(r)S.turn(c.$node,r.rotation);
        }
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
            let target=p.rayOrigin.stabilizer?.targetTransform?.$node||p.rayOrigin;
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
    function straight(p,ray,boxes,distance){
        const c=p.config,trigger=volumes.length&&c.snapVolumes!==undefined?2:c.triggers??2;
        const direct=S.physics.raycast(ray,distance,c.mask,trigger,boxes);
        if(!c.cast||direct&&c.cast===2)return direct;
        const slope=c.cast===2?Math.tan(Math.min(80,Math.max(0,c.coneAngle||0))*M.rad):0;
        const radius=c.cast===1?Math.max(0,c.sphereRadius||0):0;
        if(!radius&&!slope)return direct;
        if(radius&&S.physics.sweeps){
            const sweeps=S.physics.sweeps,shape=sweeps.capsule(ray.origin,ray.origin,radius);
            return sweeps.cast(shape,ray.direction,distance,c.mask,trigger,false,boxes)[0]||null;
        }
        const dir=unit(ray.direction);
        let best=direct,limit=best?best.distance:distance;
        for(const b of boxes){
            if(b.d2||!(c.mask&(1<<b.n.layer))||b.source.trigger&&(trigger===1||!trigger&&S.doc.queriesHitTriggers===false))continue;
            const delta=sub(b.center,ray.origin),depth=dot(delta,dir),bound=len(b.h)+radius;
            if(depth+bound<0||depth-bound>limit||len(sub(delta,scale(dir,depth)))>bound+limit*slope)continue;
            let d=0;
            for(let i=0;i<28&&d<=limit;i++){
                const center=add(ray.origin,scale(dir,d)),point=S.physics.closest(b,center);
                const gap=len(sub(center,point))-radius-slope*d;
                if(gap<1e-5){
                    if(d>0&&(!best||d<limit)){
                        limit=d;best={point,distance:d,collider:b.source.component,normal:unit(sub(center,point)),
                            transform:S.component(b.owner||b.n,'Transform'),rigidbody:S.component(b.owner,'Rigidbody')};
                    }
                    break;
                }
                d+=gap/(1+slope);
            }
        }
        return best;
    }
    function draw(){
        for(const visual of visuals){
            const p=visual.pointer,n=visual.target;
            if(!n||!n.line||n.dead)continue;
            const slot=p&&slotFor(p);
            const assisted=p?.assisted?.frame===S.time.frameCount?p.assisted:null;
            const shown=live(visual)&&live(p)&&!p.hideCursor&&!p.blocked&&slot&&slot.Tracked&&!slot.Canceled&&!p.near&&!p.uiNear&&far(p);
            if(!shown){n.visible=false;continue}
            const cfg=visual.config,origin=assisted?.hand.origin||slot.Ray.origin;
            const aim=p.uiTarget?S.ui?.slots[p.config.source]?.hit?.point:p.hovered||p.selected?p.pose.position:null;
            const max=cfg.length||p.config.distance||10;
            const end=aim||add(origin,scale(slot.Ray.direction,cfg.extend?max:Math.min(max,cfg.rest??.3)));
            const diff=sub(end,origin),span=Math.min(max,len(diff)),dir=unit(diff);
            const start=Math.max(0,cfg.start||0),finish=span-Math.max(0,cfg.end||0);
            if(!p.config.lineType&&finish<=start){n.visible=false;continue}
            const line=n.line;
            line.world=true;line.loop=false;line.localZ=false;
            const drawRay=assisted?{origin,direction:slot.Ray.direction}:slot.Ray;
            line.points=p.config.lineType?paths.render(p,drawRay,cfg,aim):[add(origin,scale(dir,start)),add(origin,scale(dir,finish))];
            n.visible=line.points.length>1;
            const key=p.uiTarget?(p.pressed?'press':'ui'):p.selected?'select':p.hovered?'hover':'idle';
            line.revision++;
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
        const g=n.interactionGroup;
        if(g&&(!component||component===g))g.active=null;
        if(n.pointer)for(let group=n.pointer.group;group;group=group.group)
            if(group.active===n.pointer)group.active=null;
        if(n.modality&&(!component||n.modality===component))n.modality.state=-1;
    }
    function dispose(n){
        if(follow)follow.dispose(n);
        if(n.snapVolume)setSnap(n.snapVolume,null);
        for(const c of [n.pointer,n.interactionGroup])if(c){
            if(c.group)c.group.items=c.group.items.filter(child=>child!==c);
            if(c.items)for(const child of c.items)child.group=null;
        }
        for(const [key,items] of Object.entries(lists)){
            const index=items.indexOf(n[key]);if(index>=0)items.splice(index,1);
        }
    }
    return {attach,hydrate,follow,manipulation,modalitiesChanged,poses,assist,slotFor,near,far,uiOrder,interact,paths,volumeCall,volumeFor,snapPoint,
        cast:(p,ray,boxes)=>paths.cast(p,ray,filterVolumes(p,boxes)),draw,deactivate,dispose};
}
