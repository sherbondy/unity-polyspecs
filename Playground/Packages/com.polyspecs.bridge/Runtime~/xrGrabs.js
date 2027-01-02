// Standalone XRI follow targets. Dynamic input updates one target pose.
// Kinematic and velocity-driven bodies consume it on the physics clock.
function polyXRGrabs(M,S,setKinematic){
    const {v,copy,add,sub,scale,len,unit,inv,product,clamp,slerp}=M;
    const blend=(a,b,t)=>add(a,scale(sub(b,a),t));
    const rotationDelta=(a,b,dt)=>{
        const diff=product(b,inv(a)),axis=v(diff.x,diff.y,diff.z);
        const angle=2*Math.atan2(len(axis),Math.abs(diff.w))*(diff.w<0?-1:1);
        return dt>1e-7?scale(unit(axis),angle/dt):v();
    };
    const bounded=(x,limit)=>{
        const d=len(x);
        return limit>=0&&d>limit?scale(x,limit/d):x;
    };
    function target(x){
        const w=S.world(x.$node);
        return {position:copy(w.p),rotation:copy(w.q),size:copy(x.$node.s)};
    }
    function movement(x){
        // XRI sockets request instantaneous following while selected. Keep the
        // serialized movementType so handing off the item restores its policy.
        return x.selectors?.some(p=>p.config?.socket)?2:x.motion.movementType;
    }
    function configure(x){
        setKinematic(x.$node,movement(x)!==0);
    }
    function begin(x){
        const n=x.$node,b=n.body;
        x.follow=target(x);x.ease=0;x.samples=[];x.lastRaw=null;
        if(!b)return;
        x.restore.drag=b.drag;x.restore.angularDrag=b.angularDrag;
        configure(x);b.gravity=false;b.drag=b.angularDrag=0;
        b.angular=v();b.velocity=v();
    }
    function sample(x,position,rotation,dt){
        if(!x.config.throw||dt<=1e-7)return;
        const last=x.lastRaw;
        const linear=last?scale(sub(position,last.position),1/dt):v();
        const angular=last?rotationDelta(last.rotation,rotation,dt):v();
        x.samples.push({time:S.time.time,linear,angular});
        if(x.samples.length>20)x.samples.shift();
        x.lastRaw={position:copy(position),rotation:copy(rotation)};
    }
    function step(x,position,rotation,size,phase=1){
        const dt=S.time.deltaTime,m=x.motion,t=x.follow,c=x.config,n=x.$node;
        if(phase===1)sample(x,position,rotation,dt);
        const ease=m.attachEaseInTime>0&&x.ease<=m.attachEaseInTime?x.ease/m.attachEaseInTime:null;
        x.ease+=dt;
        function amount(field){
            if(ease!==null)return ease;
            if(!m['smooth'+field])return 1;
            const rate=m['smooth'+field+'Amount']*dt;
            return rate+(1-rate)*m['tighten'+field];
        }
        if(c.position!==false)t.position=blend(t.position,position,amount('Position'));
        if(c.rotation!==false)t.rotation=slerp(t.rotation,rotation,amount('Rotation'));
        if(c.trackScale!==false)t.size=blend(t.size,size,amount('Scale'));
        n.s=copy(t.size);
        if(!n.body||movement(x)===2){
            if(c.position!==false)S.move(n,copy(t.position));
            if(c.rotation!==false)S.turn(n,copy(t.rotation));
        }
    }
    function fixed(x,dt){
        if(!x.follow||!x.restore||!x.selectors.length||!x.$enabled||!S.active(x.$node))return;
        const n=x.$node,b=n.body,m=x.motion,t=x.follow,c=x.config;
        if(!b||movement(x)===2)return;
        if(movement(x)===1){
            if(c.position!==false)S.move(n,copy(t.position));
            if(c.rotation!==false)S.turn(n,copy(t.rotation));
            return;
        }
        const w=S.world(n);
        if(c.position!==false){
            let delta=scale(sub(t.position,w.p),m.velocityScale/dt);
            if(m.limitLinearVelocity)delta=bounded(delta,m.maxLinearVelocityDelta);
            b.velocity=add(scale(b.velocity,1-m.velocityDamping),delta);
        }
        if(c.rotation!==false){
            let delta=scale(rotationDelta(w.q,t.rotation,dt),m.angularVelocityScale);
            if(m.limitAngularVelocity)delta=bounded(delta,m.maxAngularVelocityDelta);
            b.angular=add(scale(b.angular,1-m.angularVelocityDamping),delta);
        }
    }
    function detach(x,canceled){
        const b=x.$node.body,m=x.motion;
        if(b){
            b.drag=x.restore.drag;b.angularDrag=x.restore.angularDrag;
            setKinematic(x.$node,x.restore.kinematic);b.gravity=x.config.forceGravity?1:x.restore.gravity;
            if(canceled||b.kinematic){b.velocity=v();b.angular=v()}
            else if(x.config.throw){
                let linear=v(),angular=v(),sum=0;
                for(let i=x.samples.length-1;i>=0;i--){
                    const s=x.samples[i],age=Math.max(0,S.time.time-s.time),duration=m.throwSmoothingDuration;
                    const t=duration>0?clamp(1-age/duration):1;
                    const weight=m.throwSmoothingCurve&&duration>0?S.curves.evaluate(m.throwSmoothingCurve,t):1;
                    linear=add(linear,scale(s.linear,weight));angular=add(angular,scale(s.angular,weight));
                    sum+=weight;
                    if(age>duration||duration<=0)break;
                }
                b.velocity=sum>1e-6?scale(linear,m.throwVelocityScale/sum):v();
                b.angular=sum>1e-6?scale(angular,m.throwAngularVelocityScale/sum):v();
                if(m.limitLinearVelocity)b.velocity=bounded(b.velocity,m.maxLinearVelocityDelta);
                if(m.limitAngularVelocity)b.angular=bounded(b.angular,m.maxAngularVelocityDelta);
            }
        }
        x.follow=x.samples=x.lastRaw=null;
    }
    const flags={trackPosition:'position',trackRotation:'rotation',trackScale:'trackScale',throwOnDetach:'throw',
        forceGravityOnDetach:'forceGravity',useDynamicAttach:'dynamic'};
    const booleans=new Set('matchAttachPosition matchAttachRotation snapToColliderVolume smoothPosition smoothRotation smoothScale limitLinearVelocity limitAngularVelocity'.split(' '));
    const fields=new Set('attachEaseInTime velocityDamping velocityScale angularVelocityDamping angularVelocityScale smoothPositionAmount tightenPosition smoothRotationAmount tightenRotation smoothScaleAmount tightenScale throwSmoothingDuration throwVelocityScale throwAngularVelocityScale maxLinearVelocityDelta maxAngularVelocityDelta movementType throwSmoothingCurve'.split(' '));
    function handles(name){
        const k=name.slice(4);
        return !!flags[k]||booleans.has(k)||fields.has(k)||k==='attachTransform'||
            ['GetTargetPose','SetTargetPose','GetTargetLocalScale','SetTargetLocalScale'].includes(name);
    }
    function call(x,name,a){
        const k=name.slice(4),set=name.startsWith('set_');
        if(k==='attachTransform'){
            if(set){x.attach=a?.$node?.id||0;return}
            return S.component(S.map[x.attach],'Transform');
        }
        if(flags[k]){
            if(set){x.config={...x.config,[flags[k]]:!!a};return}
            return +!!x.config[flags[k]];
        }
        if(fields.has(k)||booleans.has(k)){
            if(set){
                x.motion[k]=booleans.has(k)?!!a:a;
                if(k==='movementType'&&x.restore)configure(x);
                return;
            }
            return booleans.has(k)?+!!x.motion[k]:x.motion[k];
        }
        const t=x.follow||target(x);
        if(name==='GetTargetPose')return {position:copy(t.position),rotation:copy(t.rotation)};
        if(name==='GetTargetLocalScale')return copy(t.size);
        if(name==='SetTargetLocalScale'){
            t.size=copy(a);x.$node.s=copy(a);
        }else if(name==='SetTargetPose'){
            t.position=copy(a.position);t.rotation=copy(a.rotation);
            if(!x.follow||movement(x)===2){S.move(x.$node,copy(t.position));S.turn(x.$node,copy(t.rotation))}
        }
    }
    return {begin,configure,step,fixed,detach,handles,call};
}
// XRI owns the pose math. The bridge owns registration, activation and the
// hand-off between the player's IXRGrabTransformer methods and rigid bodies.
function polyXRTransformers(M,S,grabs,invoke,custom,callbacks){
    const type=S.doc.xr.grabTransformer,copy=M.copy;
    const methods=new Map();
    for(const [i,name] of ['Single','Multiple'].entries()){
        for(const [method,op] of [
            ['get_starting'+name+'GrabTransformers','starting'],
            ['set_starting'+name+'GrabTransformers','assign'],
            ['get_'+name.toLowerCase()+'GrabTransformersCount','count'],
            ['Add'+name+'GrabTransformer','add'],['Remove'+name+'GrabTransformer','remove'],
            ['Clear'+name+'GrabTransformers','clear'],['Get'+name+'GrabTransformers','get'],
            ['Get'+name+'GrabTransformerAt','at'],['Move'+name+'GrabTransformerTo','move']
        ])methods.set(method,[i,op]);
    }
    function hydrate(x,remap){
        const c=x.config,read=a=>S.decode(a||[],remap);
        x.pipeline={initial:[read(c.single),read(c.multi)],local:read(c.onObject),lists:[newList(),newList()],
            defaults:c.addDefaults!==false,awake:false,changed:false,added:[],processing:false};
    }
    function requireValue(t){
        if(!t)throw S.exception('Value cannot be null.','System.ArgumentNullException');
    }
    const storage=S.doc.xr.transformerList;
    const newList=()=>S.decode({$type:storage.type});
    const op=(list,name,...args)=>S.run(storage[name],[list,...args]);
    const length=list=>op(list,'get_flushedCount');
    const has=(list,t)=>op(list,'IsRegistered',t);
    function flush(x){
        const p=x.pipeline;
        if(!p.pending)return;
        for(const list of p.lists)op(list,'Flush');
        p.pending=false;
    }
    function insert(x,list,t,index){
        requireValue(t);
        const p=x.pipeline;
        if(index==null){
            if(!op(list,'Register',t))return false;
            p.pending=true;
        }else{
            if(p.processing)return false;
            op(list,'Flush');
            if(!op(list,'MoveItemImmediately',t,index))return false;
        }
        invoke(t,'OnLink',[x]);
        if(x.selectors.length&&has(list,t)){
            invoke(t,'OnGrab',[x]);
            if(has(list,t))p.added.push(t);
        }
        return true;
    }
    function remove(x,list,t){
        if(!op(list,'Unregister',t))return false;
        x.pipeline.pending=true;x.pipeline.ready=0;
        invoke(t,'OnUnlink',[x]);
        const a=x.pipeline.added,idx=a.indexOf(t);
        if(idx>=0)a.splice(idx,1);
        return true;
    }
    function clear(x,list){
        for(let i=length(list)-1;i>=0;i--)remove(x,list,op(list,'GetRegisteredItemAt',i));
    }
    function dispose(x){
        for(const list of x.pipeline.lists)clear(x,list);
    }
    function awake(x){
        const p=x.pipeline;
        if(p.awake)return;
        p.awake=true;
        if(!p.initial[0].length&&!p.initial[1].length)for(const t of p.local)if(t&&!t.$dead){
            const mode=invoke(t,'get_registrationMode',[])??1;
            if(mode&1)p.initial[0].push(t);
            if(mode&2)p.initial[1].push(t);
        }
        for(let i=0;i<2;i++)for(const t of p.initial[i])if(t&&!t.$dead)insert(x,p.lists[i],t);
        flush(x);
    }
    function defaults(x){
        awake(x);
        const p=x.pipeline;
        const required=x.config.multiple&&x.selectors.length>1?2:1;
        if(!p.defaults||p.ready>=required)return false;
        p.ready=required;
        let changed=false;
        for(let i=0;i<required;i++)if(!length(p.lists[i])){
            const t=S.component(x.$node,type)||S.createBehaviour(x.$node,type);
            if(t)changed=insert(x,p.lists[i],t)||changed;
        }
        return changed;
    }
    // A registration inside a callback becomes eligible on the next pass.
    // Removal takes effect before another callback can run on that item.
    function visit(p,fn){
        const snap=p.lists.map(a=>op(a,'get_registeredSnapshot')),outer=p.processing;
        p.processing=true;
        try{
            return fn((i,callback)=>{
                for(const t of snap[i])if(op(p.lists[i],'IsStillRegistered',t)&&!t.$dead&&callback(t))return true;
                return false;
            });
        }finally{p.processing=outer}
    }
    function changed(x,first){
        const p=x.pipeline;
        p.changed=true;x.ease=0;
        if(first&&!defaults(x))visit(p,each=>{
            for(let i=0;i<2;i++)each(i,t=>{invoke(t,'OnGrab',[x])});
        });
    }
    function move(x,phase){
        const p=x.pipeline,f=x.follow;
        const out={pose:{position:copy(f.position),rotation:copy(f.rotation)},size:copy(f.size)};
        const count=t=>{invoke(t,'OnGrabCountChanged',[x,{position:copy(f.position),rotation:copy(f.rotation)},copy(f.size)])};
        const enabled=t=>S.truth(invoke(t,'get_canProcess',[]));
        visit(p,each=>{
            const added=p.added.splice(0);
            if(p.changed){
                p.changed=false;
                each(0,count);each(1,count);
            }else for(const t of added)if(p.lists.some(a=>has(a,t)))count(t);
            let processed=false;
            const apply=t=>{
                if(!enabled(t))return;
                invoke(t,'Process',[x,phase,S.ref(out,'pose'),S.ref(out,'size')]);
                processed=true;
            };
            if(length(p.lists[1])&&(x.selectors.length>1||!each(0,enabled)))each(1,apply);
            if(!processed)each(0,apply);
        });
        if(x.follow===f&&x.restore)grabs.step(x,out.pose.position,out.pose.rotation,out.size,phase);
    }
    function handles(name){
        return name==='get_addDefaultGrabTransformers'||name==='set_addDefaultGrabTransformers'||methods.has(name);
    }
    function call(x,name,[t,index]){
        const p=x.pipeline;
        if(name==='get_addDefaultGrabTransformers')return +p.defaults;
        if(name==='set_addDefaultGrabTransformers'){p.defaults=!!t;return}
        const [i,action]=methods.get(name),list=p.lists[i];
        switch(action){
            case 'starting':return p.initial[i];
            case 'assign':p.initial[i]=t;return;
            case 'count':return length(list);
            case 'add':insert(x,list,t);return;
            case 'remove':return +remove(x,list,t);
            case 'clear':return clear(x,list);
            case 'get':requireValue(t);op(list,'GetRegisteredItems',t);return;
            case 'at':return op(list,'GetRegisteredItemAt',t);
            case 'move':insert(x,list,t,index);return;
        }
    }
    const socketType=S.doc.xr.socketTransformer;
    function set(socket,key,value){
        if(socket.transformer)S.run(socketType[key],[socket.transformer,value]);
    }
    function prepare(socket){
        if(socket.snapped)return;
        socket.snapped=new Set();
        const c=socket.config;
        const vec=a=>a?M.v(a[0],a[1],a[2]):M.v(1,1,1);
        socket.socketProps={socketSnappingRadius:c.radius??0,socketScaleMode:c.socketScaleMode||0,
            hoverSocketSnapping:+!!c.hoverSnap,fixedScale:vec(c.fixedScale),targetBoundsSize:vec(c.targetBoundsSize)};
    }
    function snap(p,x){
        if(!socketType||!x?.pipeline&&!x?.config.managedGrab)return false;
        prepare(p);
        if(!p.transformer){
            p.transformer=S.decode({$type:socketType.type});
            set(p,'socketInteractor',p);
            set(p,'canProcess',+!!p.config.active);
            for(const k of ['socketSnappingRadius','socketScaleMode','fixedScale','targetBoundsSize'])
                set(p,k==='socketScaleMode'?'scaleMode':k,p.socketProps[k]);
        }
        set(p,'scaleOnlyMode',0);
        if(p.snapped.has(x)||p.snapped.size>=custom(p,'get_socketSnappingLimit',[],1))return false;
        if(custom(p,'get_ejectExistingSocketsWhenSnapping',[],1))
            for(const prev of p.snapped)unsnap(p,prev);
        if(x.config.managedGrab)S.run(socketType.AddSingleGrabTransformer,[x,p.transformer]);
        else insert(x,x.pipeline.lists[0],p.transformer);
        p.snapped.add(x);
        return true;
    }
    function unsnap(p,x){
        if(!p.snapped?.delete(x))return false;
        if(x.config.managedGrab)S.run(socketType.RemoveSingleGrabTransformer,[x,p.transformer]);
        else remove(x,x.pipeline.lists[0],p.transformer);
        return true;
    }
    function canHover(p,x){
        prepare(p);
        return !!p.socketProps.hoverSocketSnapping&&(!p.selected||p.cells.has(x));
    }
    function socketEvent(p,x,kind,on){
        if(!socketType||!x.pipeline&&!x.config.managedGrab)return;
        if(kind==='select'){
            if(on)snap(p,x);
            else if(p.visitors.has(x))set(p,'scaleOnlyMode',1);
            else unsnap(p,x);
        }else if(!on)unsnap(p,x);
        else if(custom(p,'CanHoverSnap',[x],canHover(p,x)))snap(p,x);
    }
    function socketCall(p,name,a){
        prepare(p);
        switch(name){
            case 'StartSocketSnapping':return +snap(p,a);
            case 'EndSocketSnapping':return +unsnap(p,a);
            case 'CanHoverSnap':return +canHover(p,a);
            case 'get_socketSnappingLimit':case 'get_ejectExistingSocketsWhenSnapping':return 1;
        }
        const k=name.slice(4),q=p.socketProps,vector=k==='fixedScale'||k==='targetBoundsSize';
        if(name.startsWith('get_'))return vector?copy(q[k]):q[k];
        q[k]=vector?copy(a):a;
        if(k!=='hoverSocketSnapping')set(p,k==='socketScaleMode'?'scaleMode':k,q[k]);
    }
    function drop(x,exit){
        const p=x.pipeline;
        p.changed=false;p.added.length=0;
        let hasDrop=false;
        visit(p,each=>{
            const args={$type:'XR.Interaction.Toolkit.Transformers.DropEventArgs',selectExitEventArgs:exit};
            for(let i=0;i<2;i++)each(i,t=>{
                if(callbacks(t,'OnDrop')==null)return;
                invoke(t,'OnDrop',[x,args]);hasDrop=true;
            });
        });
        p.dropped=hasDrop;
    }
    function finish(x,phase){
        const p=x.pipeline;
        p.dropped=false;
        if(x.selectors.length)return;
        const n=x.$node,w=S.world(n),out={pose:{position:copy(w.p),rotation:copy(w.q)},size:copy(n.s)};
        let changed=false;
        visit(p,each=>{
            for(const i of [1,0])each(i,t=>{
                if(callbacks(t,'OnDrop')==null||!invoke(t,'get_canProcessOnDrop',[])||!invoke(t,'get_canProcess',[]))return;
                invoke(t,'Process',[x,phase,S.ref(out,'pose'),S.ref(out,'size')]);changed=true;
            });
        });
        if(changed&&!x.selectors.length){
            if(x.config.position!==false)S.move(n,out.pose.position);
            if(x.config.rotation!==false)S.turn(n,out.pose.rotation);
            if(x.config.trackScale!==false)n.s=copy(out.size);
        }
    }
    return {hydrate,awake,changed,defaults,move,dispose,call,handles,set,socketCall,socketEvent,drop,finish,flush};
}
