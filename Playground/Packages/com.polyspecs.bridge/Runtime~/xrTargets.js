// XRI selection snapshots, surface queries and target scoring share the
// same instance references. No scene IDs survive prefab remapping.
function polyXRTargets(M,S,live,custom){
    const {v,q,sub,dot,rotate,len,clamp,copy}=M;
    const xr='XR.Interaction.Toolkit.',filtering=xr+'Filtering.',info=xr+'Interactables.DistanceInfo';
    const max=3.4028234663852886e38;
    const last=filtering+'XRLastSelectedEvaluator',gaze=filtering+'XRAngleGazeEvaluator',dist=filtering+'XRDistanceEvaluator';
    const tracked=new Set();
    const invalid=msg=>S.exception(msg,'System.InvalidOperationException');
    const requireValue=x=>{if(x==null)throw S.exception('Value cannot be null','System.ArgumentNullException');return x};
    const exists=x=>x&&!x.$dead&&!x.$node?.dead?x:null;
    let triggers=false;
    function ownedTransform(parent,name){
        return S.makeNode({name,parent:parent.id,generated:true,xrAttach:true});
    }
    function forceGrab(x,p){
        const mode=x.config.managedGrab?x.m_FarAttachMode:x.config.farAttach;
        return mode===1||!mode&&p.config.forceGrab;
    }
    function targetPoint(x,p){
        if(x.config.managedGrab)return custom(x,'GetAttachTransform',[p],null)?.$node||x.$node;
        const second=x.selectors.length>1&&x.selectors[0]!==p;
        if(p&&(x.config.dynamic||second&&!x.secondary)){
            const node=x.dynamicNodes?.get(p);
            if(node&&!node.dead)return node;
        }
        return S.map[second&&x.secondary||x.attach]||x.$node;
    }
    function dynamic(x,p,reset=false){
        if(!x.config.grab||!x.config.individualAttach)return;
        const secondary=x.selectors.length>1&&x.selectors[0]!==p;
        if(!x.config.dynamic&&(!secondary||x.secondary))return;
        if(!x.dynamicNodes){x.dynamicNodes=new Map();x.spareNodes=[]}
        let node=x.dynamicNodes.get(p);
        if(node&&!node.dead&&!reset)return;
        if(!node||node.dead){
            do{node=x.spareNodes.pop()}while(node?.dead);
            if(!node)node=ownedTransform(x.$node,'['+x.$node.name+'] Dynamic Attach');
            x.dynamicNodes.set(p,node);
        }
        const at=S.world(S.map[secondary&&x.secondary||x.attach]||x.$node);
        const hand=attach(p,x)?.$node;
        const w=hand&&!p.config.socket&&S.world(hand);
        const snap=w&&x.motion?.matchAttachPosition!==false&&!(p.config.rayAttach&&p.config.forceGrab);
        let position=snap?w.p:at.p;
        if(snap&&x.motion?.snapToColliderVolume){
            const candidate=nearest(x,position,2);
            if(candidate.collider)position=candidate.point;
        }
        S.move(node,position);
        S.turn(node,w&&x.motion?.matchAttachRotation!==false?w.q:at.q);
    }
    function dropDynamic(x,p){
        const node=x.dynamicNodes?.get(p);
        if(!node)return;
        x.dynamicNodes.delete(p);
        if(!node.dead&&node.parent===x.$node.id)x.spareNodes.push(node);
    }
    // XRRayInteractor captures the unextended attach transform before it
    // moves to the hit. A selectEntered handler may restore that local pose.
    function beforeRay(p,slot){
        const n=S.map[p.attach];
        if(!n||n===p.$node)return;
        if(!p.rayOrigin&&!p.$node.poseDriver&&n.raw.xrAttach){
            S.move(p.$node,slot.Ray.origin);S.turn(p.$node,slot.Rotation);
        }
        if(!p.selected){
            const w=S.world(n);
            p.rayRest={local:{position:copy(n.p),rotation:copy(n.q)},world:{position:copy(w.p),rotation:copy(w.q)}};
        }
    }
    function restoreRay(p,x){
        if(!p.config.rayAttach)return;
        const n=S.map[p.attach],pose=p.snapshots?.get(x)?.local;
        if(n&&pose&&n!==p.$node){
            n.p=copy(pose.position);n.q=copy(pose.rotation);
        }
        p.rayRest=null;p.rayLocked=false;
    }
    function afterRay(p,x){
        if(!p.config.rayAttach||p.selected!==x)return;
        const n=S.map[p.attach];
        if(!n||n===p.$node)return;
        const w=S.world(n);
        p.rayLocked=len(sub(w.p,p.pose.position))>1e-5||forceGrab(x,p);
        p.pose={position:copy(w.p),rotation:copy(w.q)};
    }
    function attach(x,other){
        if(x.cells?.has(other))return x.cells.get(other);
        if(x.config?.teleport)return x.teleportAnchorTransform||x.destinationAnchor||S.component(x.$node,'Transform');
        if(x.config.managedGrab)return custom(x,'GetAttachTransform',[other],null);
        const point=S.component(x.config?.grab?targetPoint(x,other):S.map[x.attach]||x.$node,'Transform');
        return custom(x,'GetAttachTransform',[other],point);
    }
    function capture(x,other){
        const n=attach(x,other)?.$node;
        if(!n){x.snapshots?.delete(other);return}
        const w=S.world(n);
        if(!x.snapshots)x.snapshots=new Map();
        x.snapshots.set(other,{world:{position:copy(w.p),rotation:copy(w.q)},local:{position:copy(n.p),rotation:copy(n.q)}});
    }
    function selected(p,x){
        if(p.config.rayAttach&&p.rayRest){
            if(!p.snapshots)p.snapshots=new Map();
            p.snapshots.set(x,p.rayRest);
        }else capture(p,x);
        if(!x.config.managedGrab)capture(x,p);
    }
    function entered(p,x){
        if(!tracked.size)return;
        for(const f of tracked)if(f.linked.has(p))for(const e of f.evaluators)
            if(e.times&&e.enabled)e.times.set(x,S.time.time);
    }
    function exited(p,x){
        if(!x.selectors.includes(p))dropDynamic(x,p);
        if(!p.selected)p.snapshots?.clear();
        if(!x.selectors.length)x.snapshots?.clear();
    }
    function hydrate(n,remap){
        const x=n.target,p=n.pointer,f=n.targetFilter;
        if(x){
            x.distanceMode=x.config.distanceMode??1;
            x.secondary=remap?.[x.config.secondary]||x.config.secondary;
            x.colliders=x.config.surfaces?.length?x.config.surfaces.map(r=>S.decode(r,remap)):
                x.colliderIds.flatMap(id=>(S.map[id]?.shapes||[]).filter(s=>!s.d2).map(s=>s.component));
        }
        if(f){
            f.linked=f.linked||new Set();
            f.evaluators=f.config.evaluators.map(raw=>{
                const e=evaluator(f,raw.type,S.decode(raw.weight,remap));
                e.enabled=raw.enabled!==false;
                if(raw.maxDistance!=null)e.maxDistance=raw.maxDistance;
                if(raw.maxTime!=null)e.maxTime=raw.maxTime;
                if(raw.maxAngle!=null){
                    e.maxAngle=raw.maxAngle;
                    e.gazeTransform=S.component(S.map[remap?.[raw.gaze]||raw.gaze],'Transform');
                }
                return e;
            });
        }
        if(p){
            p.startingSelectedInteractable=S.decode(p.config.startingSelection,remap);
            p.startingTargetFilter=S.decode(p.config.startingFilter,remap);
        }
    }
    function awake(p){
        if(p.targetAwake||!S.active(p.$node))return;
        p.targetAwake=true;
        if(p.config.createAttach&&!S.map[p.attach]){
            p.attach=ownedTransform(p.$node,'['+p.$node.name+'] Attach').id;
        }
        if(exists(p.startingTargetFilter))setFilter(p,p.startingTargetFilter);
    }
    function start(p,select){
        if(!live(p))return;
        awake(p);
        const x=exists(p.startingSelectedInteractable);
        if(!p.targetStarted){p.targetStarted=true;p.tryInitial=!!x}
        if(!p.tryInitial||!x||!live(x))return;
        p.tryInitial=false;
        const w=S.world(S.map[p.attach]||p.$node);
        p.pose={position:copy(w.p),rotation:copy(w.q)};
        select(p,x);
    }
    function nearest(x,position,mode){
        let best=max,point=v(),collider=null;
        if(mode!==1&&mode!==2){
            point=S.world(x.$node).p;
            const delta=sub(position,point);best=dot(delta,delta);
        }else for(const c of x.colliders){
            if(!exists(c)||!S.active(c.$node)||!c.shape?.enabled||c.shape.trigger&&!triggers)continue;
            const candidate=mode===1?S.world(c.$node).p:S.call('Collider','ClosestPoint',c,[position]);
            const offset=sub(candidate,position),d=dot(offset,offset);
            if(d>=best)continue;
            best=d;point=candidate;collider=c;
        }
        return {$struct:true,$type:info,distanceSqr:Math.fround(best),point:copy(point),collider};
    }
    function distance(x,position,base=false){
        if(!base&&x.config.custom){
            const d=custom(x,'GetDistance',[copy(position)]);
            if(d!=null)return d;
        }
        if(x.distanceOverride)return S.broadcast(x.distanceOverride,[x,copy(position)]);
        return nearest(x,position,x.distanceMode);
    }
    function toInteractor(x,p,base=false){
        if(!base&&x.config.custom){
            const d=custom(x,'GetDistanceSqrToInteractor',[p]);
            if(d!=null)return d;
        }
        const n=exists(p)&&attach(p,x)?.$node;
        return n?distance(x,S.world(n).p).distanceSqr:max;
    }
    function gazeTransform(e){
        if(e.gazeInitialized)return exists(e.gazeTransform);
        e.gazeInitialized=true;
        const head=S.map[S.doc.xr?.head];
        if(!e.gazeTransform&&head&&S.active(head))e.gazeTransform=S.component(head,'Transform');
        return e.gazeTransform;
    }
    function weight(e,p,x){
        let normalized=0;
        if(e.$type===dist&&e.maxDistance!==0){
            const previous=triggers;triggers=true;
            try{normalized=1-clamp(toInteractor(x,p)/Math.fround(e.maxDistance*e.maxDistance),0,1)}
            finally{triggers=previous}
        }else if(e.$type===gaze&&e.maxAngle>0){
            const n=gazeTransform(e)?.$node;
            if(n){
                const w=S.world(n),delta=sub(distance(x,w.p).point,w.p),d=len(delta);
                const angle=d<1e-15?0:Math.acos(clamp(dot(delta,rotate(w.q,v(0,0,1)))/d,-1,1))*180/Math.PI;
                normalized=1-angle*2/e.maxAngle;
            }
        }else if(e.$type===last){
            const at=e.times.get(x);
            normalized=at==null||e.maxTime<=0?.5:1-.5*clamp((S.time.time-at)/e.maxTime,0,1);
        }
        return S.curves.evaluate(e.weight,normalized);
    }
    function canProcess(f){return live(f)&&!f.processing}
    function process(f,p,values,out){
        if(f.processing)throw invalid('Recursive target filtering');
        f.processing=true;
        try{
            out.length=0;
            const scores=[],evaluators=f.evaluators.filter(e=>e.enabled);
            for(const target of values){
                let score=1;
                for(const e of evaluators){
                    score=Math.fround(score*weight(e,p,target));
                    if(score<=0)break;
                }
                if(score>=0)scores.push({target,score});
            }
            scores.sort((a,b)=>b.score-a.score);
            for(const entry of scores)out.push(entry.target);
        }finally{f.processing=false}
    }
    function rank(p,items){
        const f=p.targetFilter;
        if(!items.length||!canProcess(f))return items;
        const index=new Map(),out=[];
        for(const item of items)if(!index.has(item.x))index.set(item.x,item);
        process(f,p,index.keys(),out);
        return out.map(x=>index.get(x));
    }
    function nearOrder(p,items){
        const c=p.config;
        if(canProcess(p.targetFilter))return rank(p,items);
        if(items.length<=1||!c.nearOrder||c.nearFar&&(c.sortAfter||p.targetFilter))return items;
        for(const item of items){
            const x=item.x;
            if(c.nearOrder===2)item.d=toInteractor(x,p);
            else{
                const node=attach(p,x)?.$node;
                if(!node){item.d=max;continue}
                const point=S.world(node).p;
                if(c.nearOrder===3)item.d=nearest(x,point,2).distanceSqr;
                else{
                    const candidate=attach(x,p)?.$node;
                    if(!candidate){item.d=max;continue}
                    const delta=sub(S.world(candidate).p,point);item.d=dot(delta,delta);
                }
            }
        }
        return items.sort((a,b)=>a.d-b.d);
    }
    function link(f,p,on){
        requireValue(p);
        if(!exists(f))return;
        if(!f.linked)f.linked=new Set();
        if(on===f.linked.has(p))return;
        if(on){f.linked.add(p);tracked.add(f)}
        else{f.linked.delete(p);if(!f.linked.size)tracked.delete(f)}
        S.broadcast(f[on?'interactorLinked':'interactorUnlinked'],[p]);
    }
    function setFilter(p,f){
        if(exists(p.targetFilter))link(p.targetFilter,p,false);
        p.targetFilter=exists(f);
        if(p.targetFilter)link(p.targetFilter,p,true);
    }
    function deactivate(f){
        if(f?.evaluators)for(const e of f.evaluators){
            e.times?.clear();e.gazeInitialized=false;
        }
    }
    function detach(x){
        if(!x)return;
        if(x.evaluators){
            tracked.delete(x);
            for(const p of x.linked)if(p.targetFilter===x)p.targetFilter=null;
            x.linked.clear();
            for(const e of x.evaluators)e.filter=null;
            x.evaluators.length=0;
        }
        for(const f of Array.from(tracked)){
            if(f.linked.has(x))link(f,x,false);
            for(const e of f.evaluators)e.times?.delete(x);
        }
        x.snapshots?.clear();
    }
    function evaluator(f,type,curve){
        if(type!==gaze&&type!==dist&&type!==last)return null;
        const e={$type:type,filter:f,enabled:true,weight:curve||S.curves.call('AnimationCurve','Linear',null,[0,0,1,1])};
        if(type===last){e.times=new Map();e.maxTime=10}
        if(type===dist)e.maxDistance=1;
        if(type===gaze){e.gazeTransform=null;e.maxAngle=60}
        return e;
    }
    function checkIndex(f,i){
        if(!(i>=0&&i<f.evaluators.length))throw S.exception('Evaluator index out of range','System.ArgumentOutOfRangeException');
        return i;
    }
    function drop(f,i){
        if(f.processing)throw invalid('Cannot remove a target evaluator while processing');
        const e=f.evaluators.splice(checkIndex(f,i),1)[0];
        e.times?.clear();e.filter=null;
    }
    function filterCall(name,x,args,generic){
        const [a,b,c]=args,k=name.slice(4);
        switch(name){
            case 'get_canProcess':return +canProcess(x);
            case 'Link':return link(x,a,true);
            case 'Unlink':return link(x,a,false);
            case 'add_interactorLinked':case 'remove_interactorLinked':
            case 'add_interactorUnlinked':case 'remove_interactorUnlinked':{
                const field=name.slice(name.indexOf('_')+1);
                x[field]=S.combine(x[field],a,name.startsWith('remove_'));return;
            }
            case 'Process':return process(x,a,requireValue(b),requireValue(c));
            case 'get_evaluatorCount':return x.evaluators.length;
            case 'GetEvaluatorAt':return x.evaluators[checkIndex(x,a)];
            case 'GetEvaluator':{
                const type=requireValue(generic||a);
                return x.evaluators.find(e=>e.$type===type||type===filtering+'XRTargetEvaluator'||type==='System.Object')||null;
            }
            case 'GetLinkedInteractors':case 'GetEvaluators':case 'GetEnabledEvaluators':{
                requireValue(a).length=0;
                for(const item of name==='GetLinkedInteractors'?x.linked:x.evaluators)
                    if(name!=='GetEnabledEvaluators'||item.enabled)a.push(item);
                return;
            }
            case 'AddEvaluator':{
                const e=evaluator(x,requireValue(generic||a));
                if(e)x.evaluators.push(e);
                return e;
            }
            case 'RemoveEvaluatorAt':return drop(x,a);
            case 'RemoveEvaluator':if(a?.filter===x)drop(x,x.evaluators.indexOf(a));return;
            case 'MoveEvaluatorTo':{
                const old=x.evaluators.indexOf(a);
                if(old<0||old===b)return;
                checkIndex(x,b);
                x.evaluators.splice(old,1);x.evaluators.splice(b,0,a);return;
            }
            case 'Dispose':if(x.filter)drop(x.filter,x.filter.evaluators.indexOf(x));return;
            case 'get_disposed':return +!x.filter;
            case 'get_gazeTransform':return gazeTransform(x);
            case 'GetWeightedScore':return weight(x,a,b);
            case 'get_enabled':return +x.enabled;
            case 'set_enabled':
                if(!x.filter||x.enabled===!!a)return;
                if(x.filter.processing&&!a)throw invalid('Cannot disable a target evaluator while processing');
                if(!a){x.times?.clear();x.gazeInitialized=false}
                x.enabled=!!a;return;
            case 'set_gazeTransform':x.gazeTransform=a;x.gazeInitialized=true;return;
            case 'set_maxAngle':x.maxAngle=clamp(a,0,180);return;
            case 'set_maxTime':case 'set_maxDistance':case 'set_weight':x[k]=a;return;
            case 'get_maxTime':case 'get_maxDistance':case 'get_maxAngle':case 'get_weight':case 'get_filter':return x[k];
        }
        throw invalid('Unknown target filter operation '+name);
    }
    function call(type,name,x,args,generic){
        const [a,b,c]=args;
        if(type===info){
            const field=name.slice(4);
            if(name.startsWith('get_'))return copy(x[field]);
            x[field]=copy(a);return;
        }
        if(type===xr+'Utilities.XRInteractableUtility'){
            const result=nearest(a,b,name==='TryGetClosestCollider'?1:2);
            S.write(c,result);return +!!result.collider;
        }
        if(type.startsWith(filtering))return filterCall(name,x,args,generic);
        switch(name){
            case 'GetAttachPoseOnSelect':case 'GetLocalAttachPoseOnSelect':{
                const pose=x.snapshots?.get(requireValue(a));
                return pose?copy(name==='GetAttachPoseOnSelect'?pose.world:pose.local):{position:v(),rotation:q()};
            }
            case 'CaptureAttachPose':return capture(x,requireValue(a));
            case 'get_startingSelectedInteractable':return exists(x.startingSelectedInteractable);
            case 'set_startingSelectedInteractable':x.startingSelectedInteractable=a;return;
            case 'get_startingTargetFilter':return exists(x.startingTargetFilter);
            case 'set_startingTargetFilter':x.startingTargetFilter=a;return;
            case 'get_targetFilter':awake(x);return exists(x.targetFilter);
            case 'set_targetFilter':awake(x);return setFilter(x,a);
            case 'get_distanceCalculationMode':return x.distanceMode;
            case 'set_distanceCalculationMode':x.distanceMode=a;return;
            case 'get_getDistanceOverride':return x.distanceOverride||null;
            case 'set_getDistanceOverride':x.distanceOverride=a;return;
            case 'get_colliders':return x.colliders;
            case 'GetDistance':return distance(x,a,true);
            case 'GetDistanceSqrToInteractor':return toInteractor(x,a,type===xr+'Interactables.XRBaseInteractable');
        }
    }
    function handles(type,name){
        return type===info||type===xr+'Utilities.XRInteractableUtility'||
            type.startsWith(filtering)&&(/(?:TargetFilter|Evaluator)$/.test(type))||
            (type.startsWith(xr+'Interactables.')||type.startsWith(xr+'Interactors.'))&&
            /^(?:(?:get|set)_(?:startingSelectedInteractable|startingTargetFilter|targetFilter|distanceCalculationMode|getDistanceOverride|colliders)|Get(?:Local)?AttachPoseOnSelect|CaptureAttachPose|GetDistance(?:SqrToInteractor)?)$/.test(name);
    }
    return {awake,hydrate,start,capture,forceGrab,targetPoint,dynamic,attach,beforeRay,afterRay,restoreRay,entered,selected,exited,canProcess,rank,nearOrder,toInteractor,deactivate,detach,handles,call};
}
