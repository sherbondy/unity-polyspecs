// Body motion is virtual. Keep the physical viewer pose and the Unity
// camera's initial offset independent of travel through the authored scene.
function polyLocomotion(M,S){
    const {v,q,vec,copy,add,sub,scale,dot,len,unit,rotate,product,inv,fromTo,look,axisAngle,qnorm,clamp,deg}=M;
    const U=v(0,1,0),F=v(0,0,1),providers=new Set(),volumes=new Set();
    const rootType='Unity.XR.CoreUtils.XROrigin';
    const main=()=>S.map[S.doc.xr?.space],head=()=>S.doc.xr?.head===null?null:S.map[S.doc.xr?.head]||S.map[S.doc.camera];
    const at=c=>c?.$node&&!c.$dead&&!c.$node.dead?c.$node:null;
    const live=c=>at(c)&&c.$enabled&&S.active(c.$node);
    const position=n=>S.world(n).p;
    const up=n=>rotate(S.world(n).q,U),forward=n=>rotate(S.world(n).q,F);
    const horizontal=(a,u)=>sub(a,scale(u,dot(a,u)));
    const component=(n,type='Transform')=>n?S.component(n,type):null;
    let origin=null,mediator=null,previous=null,reference=null,neutral=null;
    // A provider captured as a managed component owns its own timing,
    // input readers and XRBodyTransformer. Never advance it a second time
    // during the interaction pass. Native selections enter through the
    // exact methods retained by the player compiler.
    function register(c,callbacks){
        c.$provider=callbacks;
        c.role=callbacks.role;
        providers.add(c);
    }
    function attach(n,raw){
        if(raw.xrSpace){
            origin=S.component(n,rootType)||S.attach(n,rootType);
            origin.$enabled=raw.xrSpace.enabled!==false;
            origin.CameraYOffset=raw.xrSpace.height||0;
            requested(origin,raw.xrSpace.mode||0);
        }
        if(raw.motion)n.motion=raw.motion.map(data=>{
            const c=S.attach(n,data.type);
            c.role=data.role;c.$enabled=data.enabled!==false;
            if(c.role==='mediator')mediator=c;
            else if(c.role!=='body'){
                c.locomotionState=0;
                providers.add(c);
            }
            return c;
        });
    }
    function hydrate(n,remap){
        if(n.motion)for(let i=0;i<n.motion.length;i++)Object.assign(n.motion[i],S.decode(n.raw.motion[i],remap));
        if(n.target?.config.climb)Object.assign(n.target,S.decode(n.target.config.climb,remap));
        if(n.target?.config.teleport){
            const x=n.target;
            Object.assign(x,S.decode(x.config.teleport,remap));
            if(x.anchorTransforms){
                x.destinationEvaluationSettings=x.profile?.value||null;
                x.destinationAnchor=null;x.destinationEvaluationProgress=0;
                volumes.add(x);
            }
        }
    }
    // XR Core Utils parents trackables to the origin object, then places
    // that child at the pose of the camera's parent. Only the latter moves
    // with a floor offset. Physical head motion must never move the table.
    const changeType='Unity.XR.CoreUtils.ARTrackablesParentTransformChangedEventArgs';
    let holder=null;
    function trackingRoot(){
        const eye=head();
        return S.doc.xr?.trackedCamera!==undefined&&eye&&S.map[eye.parent]||main();
    }
    function trackables(node){
        if(!origin||node!==origin.$node||node.dead)return;
        if(!holder||holder.dead){
            holder=S.makeNode({name:'Trackables',parent:node.id,generated:true});
            align();
        }
        return holder;
    }
    function align(){
        if(!holder||holder.dead||!origin?.$enabled||!S.active(origin.$node))return;
        const camera=head();
        if(!camera||camera.dead)return;
        const parent=S.map[camera.parent],wanted=parent?S.unityWorld(parent):{p:v(),q:q()};
        const pose=S.unityWorld(holder);
        const a=pose.q,b=wanted.q,sgn=dot(a,b)+a.w*b.w<0?-1:1;
        if(len(sub(wanted.p,pose.p))>1e-6||
            Math.max(Math.abs(a.x-b.x*sgn),Math.abs(a.y-b.y*sgn),Math.abs(a.z-b.z*sgn),Math.abs(a.w-b.w*sgn))>1e-6){
            S.unityMove(holder,wanted.p);
            S.unityTurn(holder,wanted.q);
        }
    }
    function beforeRender(){
        if(!holder||holder.dead||!origin?.$enabled||!S.active(origin.$node))return;
        align();
        const transform=component(holder);
        if(S.call('Transform','get_hasChanged',transform,[])){
            if(origin.parentChanged)S.broadcast(origin.parentChanged,[eventArgs(origin,transform)]);
            if(holder&&!holder.dead)S.call('Transform','set_hasChanged',transform,[false]);
        }
    }
    function eventArgs(source,parent){
        if(!source||!parent)throw S.exception('Expected a live XR Origin and trackables parent','System.ArgumentNullException');
        return {$type:changeType,$struct:true,Origin:source,TrackablesParent:parent};
    }
    function changed(name,target,a,b){
        const x=S.get(target);
        const equal=(v,w)=>{
            if(w?.$box)w=w.value;
            return w?.$type===changeType&&v.Origin===w.Origin&&v.TrackablesParent===w.TrackablesParent;
        };
        const hash=o=>o?S.call('Object','GetHashCode',o,[]):0;
        switch(name){
            case '.ctor':{
                const value=eventArgs(a,b);
                if(target?.$ref)S.write(target,value);
                return value;
            }
            case 'get_Origin':return x.Origin;
            case 'get_TrackablesParent':return x.TrackablesParent;
            case 'Equals':return +equal(x,a);
            case 'GetHashCode':return Math.imul(hash(x.Origin),486187739)+hash(x.TrackablesParent)|0;
            case 'op_Equality':return +equal(a,b);
            case 'op_Inequality':return +!equal(a,b);
        }
        throw Error(changeType+'.'+name);
    }
    function offset(floor,root,c){
        if(!floor||floor===root||c.CurrentTrackingOriginMode!==1)return;
        floor.p.y=c.CameraYOffset;
        align();
    }
    function requested(c,mode){
        // The Lens world tracker starts at the viewer. No measured floor
        // transform is available from a device-relative session.
        c.RequestedTrackingOriginMode=mode===1?1:0;
        c.CurrentTrackingOriginMode=1;
    }
    function start(){
        if(origin&&S.ar)trackables(origin.$node);
        const n=trackingRoot();
        if(!n||S.doc.display||S.doc.followCamera)return;
        previous=reference=S.world(n);
        neutral={p:vec(S.doc.origin),q:vec(S.doc.rotation)};
    }
    function rebase(){
        beforeRender();
        const n=trackingRoot();
        if(!previous||!n||n.dead)return;
        const w=S.world(n);
        if(w===previous)return;
        S.spatial?.rebase(previous,w);
        previous=w;
    }
    function placement(){
        const n=trackingRoot();
        if(!reference||!n||n.dead||S.doc.display)return null;
        const w=S.world(n);
        if(w===reference)return null;
        const delta=product(w.q,inv(reference.q));
        return {p:add(w.p,rotate(delta,sub(neutral.p,reference.p))),q:product(delta,neutral.q)};
    }
    function dispose(n){
        if(n.target)volumes.delete(n.target);
        for(const c of n.motion||[]){
            if(S.movement)S.movement.enable(c,false);
            providers.delete(c);
            if(mediator===c)mediator=null;
        }
        if(origin?.$node===n){origin=null;previous=reference=holder=null}
    }
    function ground(){
        const r=main(),eye=head();
        if(!r||!eye)return v();
        return add(position(r),horizontal(sub(position(eye),position(r)),up(r)));
    }
    function rotateBody(rotation,pivot){
        const body=main(),w=S.world(body);
        S.turn(body,qnorm(product(rotation,w.q)));
        if(pivot)S.move(body,add(pivot,rotate(rotation,sub(w.p,pivot))));
    }
    function match(upAxis,target,view=true){
        const body=main(),eye=head(),axis=unit(upAxis);
        if(!body||!eye||!len(axis))return false;
        rotateBody(fromTo(up(body),axis));
        if(target){
            const facing=horizontal(forward(view?eye:body),axis);
            const desired=horizontal(target,axis);
            if(len(facing)<1e-7||len(desired)<1e-7)return false;
            const angle=Math.atan2(dot(axis,M.cross(facing,desired)),dot(facing,desired))*deg;
            rotateBody(axisAngle(angle,axis),position(eye));
        }
        return true;
    }
    function transport(request){
        const r=main(),eye=head();
        if(!r||!eye||r.dead||eye.dead)return false;
        const mode=request.matchOrientation||0,rotation=request.destinationRotation;
        if(mode===0)match(U);
        else if(mode===1||mode===2)match(rotate(rotation,U),mode===2?rotate(rotation,F):null);
        S.move(r,add(position(r),sub(request.destinationPosition,ground())));
        return true;
    }
    function queue(c,request){
        if(c.$provider)return c.$provider.queue!=null&&S.run(c.$provider.queue,[c,request]);
        const dest=request?.destinationPosition;
        if(!dest||![dest.x,dest.y,dest.z].every(Number.isFinite))return 0;
        const rot=request.destinationRotation||q();
        if(![rot.x,rot.y,rot.z,rot.w].every(Number.isFinite))return 0;
        c.request={...request,destinationPosition:copy(dest),destinationRotation:qnorm(rot)};
        return 1;
    }
    function state(c,value){
        if(c.locomotionState===value)return;
        c.locomotionState=value;
        if(value===2)c.motionFrame=S.time.frameCount;
        S.broadcast(c.locomotionStateChanged,[c,value]);
        if(value===2)S.broadcast(c.locomotionStarted,[c]);
        if(value===3)S.broadcast(c.locomotionEnded,[c]);
    }
    function execute(c){
        if(c.locomotionState===3)state(c,0);
        if(!c.request)return;
        if(c.locomotionState===0){
            c.ready=S.time.time+Math.max(0,c.delayTime||0);
            if(c.ready>S.time.time)state(c,1);
        }
        if(S.time.time+1e-7<c.ready)return;
        const request=c.request;c.request=null;
        state(c,2);
        S.broadcast(c.beforeStepLocomotion,[c]);
        transport(request);
        S.broadcast(c.afterStepLocomotion,[c]);
        state(c,3);
    }
    const volumeService='XR.Interaction.Toolkit.Locomotion.Teleportation.ITeleportationVolumeAnchorFilter';
    function volumeSettings(x){
        if(!x.profile)return null;
        return S.settingsValue(x.profile,x.destinationEvaluationSettings);
    }
    function anchorFilter(x,profile=volumeSettings(x)){
        return profile?.destinationEvaluationFilter||x.defaultFilter;
    }
    function anchorIndex(filter,x){
        if(!filter||!x)S.nullCall();
        const id=S.serviceMethod(volumeService,filter,'GetDestinationAnchorIndex');
        if(id==null)throw S.exception('No anchor selection method on '+filter.$type,'System.MissingMethodException');
        return S.run(id,[filter,x]);
    }
    function destination(x,profile){
        if(x.profile){
            const slot=anchorIndex(anchorFilter(x,profile),x);
            return Number.isInteger(slot)&&slot>=0&&slot<x.anchorTransforms.length?x.anchorTransforms[slot]:null;
        }
        // Exports without a profile carry the original scalar policy.
        const anchors=x.anchorTransforms.filter(a=>at(a)&&S.active(a.$node));
        if(!anchors.length)return null;
        const foot=ground(),eye=head(),dist=anchors.map(a=>{
            const d=sub(position(at(a)),foot);return dot(d,d);
        });
        const lo=Math.min(...dist),span=Math.max(...dist)-lo;
        let score=x.angle===undefined?-1:0,result=null;
        for(let i=0;i<anchors.length;i++){
            const anchor=anchors[i];
            let value=dist[i];
            if(x.angle!==undefined){
                if(!eye)continue;
                const delta=unit(sub(position(at(anchor)),position(eye)));
                const angle=Math.acos(clamp(dot(forward(eye),delta),-1,1))*deg;
                if(angle>x.angle)continue;
                const t=angle/Math.max(1e-6,x.angle);
                const factor=x.distance&&span>1e-7?S.curves.evaluate(x.distance,(value-lo)/span):1;
                value=factor*(x.gaze?S.curves.evaluate(x.gaze,t):1-t);
            }
            if(value>score){score=value;result=anchor}
        }
        return result;
    }
    function setDestination(x,anchor){
        x.destinationAnchor=anchor;
        if(!anchor)x.destinationEvaluationProgress=0;
        S.broadcast(x.destinationAnchorChanged,[x]);
    }
    function evaluate(x){
        if(!x.hovers.length||!live(x)){
            if(x.evaluating){
                x.evaluating=false;x.began=null;setDestination(x,null);
            }
            return;
        }
        const now=S.time.time,policy=volumeSettings(x);
        const delay=policy&&!x.assisted?(policy.enableDestinationEvaluationDelay?policy.destinationEvaluationDelayTime:0):x.delay;
        const poll=policy&&!x.assisted?(policy.pollForDestinationChange?policy.destinationPollFrequency:null):x.poll>0?x.poll:null;
        const accept=choice=>{
            x.began=null;x.lastEvaluation=now;x.destinationEvaluationProgress=1;
            if(choice)setDestination(x,choice);
        };
        if(!x.evaluating){
            x.evaluating=true;setDestination(x,null);
            if(!x.evaluating)return;
            if(delay>0)x.began=now;
            else accept(destination(x,policy));
            return;
        }
        if(x.began!=null){
            x.destinationEvaluationProgress=delay>0?clamp((now-x.began)/delay):1;
            if(x.destinationEvaluationProgress>=1)accept(destination(x,policy));
            return;
        }
        if(poll==null||now-x.lastEvaluation<=poll)return;
        x.lastEvaluation=now;
        const choice=destination(x,policy);
        if(choice&&x.destinationAnchor===choice)return;
        setDestination(x,null);
        if(!x.evaluating)return;
        // A changed target starts the complete dwell interval. Polling
        // resumes only once a new destination has been evaluated.
        if(delay>0)x.began=now;
        else accept(choice);
    }
    function provider(x){
        if(at(x.teleportationProvider))return x.teleportationProvider;
        for(const c of providers)if(c.role==='teleport'&&live(c))return x.teleportationProvider=c;
        return null;
    }
    function canClimb(x,p){
        if(!x.filterInteractionByDistance)return true;
        const tip=p?.pose?.position;
        if(!tip)return false;
        let closest=Infinity;
        for(const id of S.interaction.colliderIds(x)){
            const n=S.map[id];
            for(const shape of n?.shapes||[])if(!shape.d2&&shape.enabled)
                closest=Math.min(closest,len(sub(tip,S.physics.closest(S.physics.shape(n,shape),tip))));
        }
        return closest<=x.maxInteractionDistance;
    }
    function selectable(x,p){
        if(x.config.climb)return canClimb(x,p);
        if(p?.config.climbAssist)return !!(x.anchorTransforms&&p.hovered===x&&x.destinationAnchor);
        const hit=p?.teleHit;
        if(!hit)return !p||!!p.near&&'teleportAnchorTransform' in x;
        if(!hit.collider||!S.interaction.colliderIds(x).includes(hit.collider.$node.id))return false;
        if(!x.filterSelectionByHitNormal)return true;
        return !!hit.normal&&dot(up(x.$node),unit(hit.normal))>=Math.cos(x.upNormalToleranceDegrees*M.rad)-1e-6;
    }
    // A directional reticle and the teleport request share the last
    // projected attach direction. Retain the heading per interactor so a
    // release can use it even if hover ended first.
    function heading(x,p,mode){
        if(!p||!x.matchDirectionalInput||mode!==0&&mode!==1)return null;
        const axis=mode===1?up(x.$node):U;
        if(x.hovers.includes(p)||x.selectors.includes(p)){
            const attach=S.map[p.attach];
            const dir=attach?forward(attach):p.pose?.rotation?rotate(p.pose.rotation,F):S.spatial.slots[p.config.source]?.Ray?.direction;
            if(dir){
                const table=x.teleportForwards??=new WeakMap();
                table.set(p,unit(horizontal(dir,axis)));
            }
        }
        return x.teleportForwards?.get(p)||null;
    }
    function reticleDirection(x,p,normal,upRef,forwardRef){
        const mode=x.matchOrientation,target=x.$node;
        const originAvailable=!!provider(x)&&!!main()&&!!head();
        let axis=normal,facing=null;
        if(mode===0||mode===1){
            axis=mode===0?U:up(target);
            facing=heading(x,p,mode)||(originAvailable?forward(head()):null);
        }else if(mode===2){
            axis=up(target);facing=forward(target);
        }else if(mode===3&&originAvailable){
            axis=up(main());facing=forward(head());
        }
        S.write(upRef,copy(axis));
        S.write(forwardRef,facing?copy(facing):null);
    }
    function request(x,p){
        if(!live(x)||!selectable(x,p))return;
        const c=provider(x);
        if(!c)return;
        const node=at(x.teleportAnchorTransform||x.destinationAnchor);
        const area=!x.anchorTransforms&&!('teleportAnchorTransform' in x);
        if(area?!p?.teleHit:!node)return;
        const target=S.world(area?x.$node:node);
        let mode=x.matchOrientation,rotation=target.q;
        if(x.matchDirectionalInput&&p&&(mode===0||mode===1)){
            const axis=mode===1?up(x.$node):U;
            const yaw=heading(x,p,mode);
            if(yaw&&len(yaw)>1e-6){mode=2;rotation=look(yaw,axis)}
        }
        const req={$struct:true,$type:'XR.Interaction.Toolkit.Locomotion.Teleportation.TeleportRequest',
            requestTime:S.time.time,matchOrientation:mode,
            destinationPosition:copy(area?p.teleHit.point:target.p),destinationRotation:copy(rotation)};
        if(!queue(c,req))return;
        if(x.anchorTransforms)setDestination(x,null);
        S.signal(x,'teleporting',[{interactorObject:p,interactableObject:x,teleportRequest:req}]);
    }
    const triggers=['selectExited','selectEntered','activated','deactivated'];
    function event(x,name,p,canceled){
        if(x.config.climb){
            if(name!=='selectEntered'&&name!=='selectExited')return;
            const c=x.climbProvider||Array.from(providers).find(t=>t.role==='climb'&&live(t));
            if(!live(c))return;
            if(!c.$provider)return S.movement?.climbEvent(x,name,p,canceled);
            if(name==='selectEntered')S.run(c.$provider.start,[c,x,p]);
            else S.run(c.$provider.finish,[c,p]);
            S.interaction?.climbAssist(c,S.run(c.$provider.anchor,[c]),canceled);
            return;
        }
        if(name==='hoverEntered'||name==='selectEntered')heading(x,p,x.matchOrientation);
        if(x.anchorTransforms&&name.startsWith('hover'))evaluate(x);
        if(!canceled&&name===triggers[x.teleportTrigger])request(x,p);
    }
    function tick(){
        for(const x of volumes)evaluate(x);
        const active=[];
        for(const c of providers){
            if(c.$provider)continue;
            const on=!!live(c);
            if(S.movement)S.movement.enable(c,on);
            if(!on){
                c.request=null;
                if(c.locomotionState)state(c,c.locomotionState===2?3:0);
            }else active.push(c);
        }
        if(S.movement)S.movement.prepare(active);
        active.sort((a,b)=>(a.transformationPriority||0)-(b.transformationPriority||0));
        for(const c of active){
            if(c.role==='teleport')execute(c);
            else if(S.movement)S.movement.step(c);
        }
    }
    function originCall(name,c,a,b){
        const r=main(),eye=head(),floor=S.map[S.doc.xr?.trackingSpace];
        switch(name){
            case 'get_TrackablesParent':return component(trackables(c.$node));
            case 'add_TrackablesParentTransformChanged':case 'remove_TrackablesParentTransformChanged':
                trackables(c.$node);
                c.parentChanged=S.combine(c.parentChanged,a,name[0]==='r');return;
            case 'get_Origin':return component(r,'GameObject');
            case 'set_Origin':S.doc.xr.space=at(a)?.id??null;return;
            case 'set_Camera':S.doc.xr.head=at(a)?.id??null;align();return;
            case 'set_CameraFloorOffsetObject':{
                const n=at(a);
                S.doc.xr.trackingSpace=n?.id??null;
                offset(n,r,c);return;
            }
            case 'get_Camera':return component(eye,'Camera');
            case 'get_CameraFloorOffsetObject':return component(floor,'GameObject');
            case 'get_CameraYOffset':return c.CameraYOffset;
            case 'set_CameraYOffset':
                c.CameraYOffset=a;offset(floor,r,c);return;
            case 'set_RequestedTrackingOriginMode':requested(c,a);offset(floor,r,c);return;
            case 'get_CurrentTrackingOriginMode':return c.CurrentTrackingOriginMode;
            case 'get_RequestedTrackingOriginMode':return c.RequestedTrackingOriginMode;
        }
        if(!eye||!r)return 0;
        switch(name){
            case 'get_OriginInCameraSpacePos':return S.project(eye,position(r),true);
            case 'get_CameraInOriginSpacePos':return S.project(r,position(eye),true);
            case 'get_CameraInOriginSpaceHeight':return S.project(r,position(eye),true).y;
            case 'RotateAroundCameraUsingOriginUp':rotateBody(axisAngle(a,up(r)),position(eye));return 1;
            case 'RotateAroundCameraPosition':rotateBody(axisAngle(b,unit(a)),position(eye));return 1;
            case 'MatchOriginUp':return +match(a);
            case 'MatchOriginUpCameraForward':return +match(a,b);
            case 'MatchOriginUpOriginForward':return +match(a,b,false);
            case 'MoveCameraToWorldLocation':S.move(r,add(position(r),sub(a,position(eye))));return 1;
        }
        throw Error(rootType+'.'+name);
    }
    function call(type,name,c,args){
        const [a,b]=args;
        if(type===changeType)return changed(name,c,a,b);
        if(type===rootType)return originCall(name,c,a,b);
        if(name==='.ctor'||name==='Awake'||name==='OnEnable'||name==='OnDisable')return;
        if(S.movement&&S.movement.handles(name))return S.movement.call(c,name,a,b);
        switch(name){
            case 'GetReticleDirection':return reticleDirection(c,...args);
            case 'RequestTeleport':return request(c,null);
            case 'QueueTeleportRequest':return queue(c,a);
            case 'GetAttachTransform':return c.teleportAnchorTransform||c.destinationAnchor||component(c.$node);
            case 'get_teleporting':return {signals:c.events,key:'teleporting'};
            case 'get_teleportationProvider':return provider(c);
            case 'get_destinationEvaluationFilter':return anchorFilter(c);
            case 'GetDestinationAnchorIndex':return anchorIndex(c,a);
            case 'set_destinationEvaluationSettings':c.destinationEvaluationSettings=a;return;
            case 'get_teleportRequest':return copy(c.teleportRequest);
            case 'get_mediator':return c.mediator||mediator;
            case 'get_xrOrigin':return c.xrOrigin||c.bodyTransformer?.xrOrigin||origin;
            case 'get_canStartMoving':return +(c.role!=='snap'||!c.pending||S.time.time>=c.due);
            case 'get_isLocomotionActive':return +(c.locomotionState===1||c.locomotionState===2);
            case 'IsActive':return +(a===1||a===2);
            case 'GetProviderLocomotionState':return a.locomotionState;
        }
        const key=name.slice(4);
        if(name.startsWith('get_'))return c[key];
        if(name.startsWith('set_')){c[key]=copy(a);return}
        const remove=name.startsWith('remove_');
        if(remove||name.startsWith('add_')){
            const signal=remove?name.slice(7):key;
            c[signal]=S.combine(c[signal],a,remove);return;
        }
        throw Error(type+'.'+name);
    }
    return {register,attach,hydrate,dispose,start,placement,rebase,trackables,align,event,tick,call,selectable,ground,main,head,rotateBody,
        state,providers,body:()=>mediator?.bodyTransformer};
}
