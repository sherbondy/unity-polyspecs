// XRHand stores a pose and tracking flags by value but shares its joint
// NativeArray with the provider. A copied XRHandJoint is a complete sample.
// Allocate two borrowed views, then materialize only the joints a script reads.
function polyHandProvider(M,S,ops){
    const {copy}=M,B=S.buffers,ns='XR.Hands.',type=ns+'XRHandSubsystem';
    const descriptor={$type:type+'Descriptor',id:'PolySpecs-Hands',
        supportsAimPose:1,supportsAimActivateValue:1,supportsGripPose:1,supportsGraspValue:1,
        supportsPinchPose:1,supportsPinchValue:1,supportsPokePose:1};
    const fault=(name,message)=>{throw S.exception(message,'System.'+name+'Exception')};
    const sideKey=side=>side===1?'leftHand':'rightHand';
    const channel=[null,null,null];
    let layout,active;
    function open(value){
        active=value;
        active.$type=type;
        active.subsystemDescriptor=descriptor;
        if(S.collections){
            active.m_ExtendedDataHandlers=S.collections.create('Dictionary',null,false,'System.Type');
            active.m_ConfigurationHandlers=S.collections.create('Dictionary',null,false,'System.Type');
        }
        layout=B.borrow(Array(26).fill(1),1);
        for(const side of [1,2]){
            const lane=channel[side]={poses:null,changes:null};
            lane.array=B.borrow({
                length:26,
                loadItem(i){
                    return lane.changes?.[i]?copy(lane.changes[i]):ops.sampleJoint(side,i,lane.poses?.[i]||null);
                },
                storeItem(i,joint){
                    const changes=lane.changes??=[];
                    changes[i]=copy(joint);
                    // Give shape caches a fresh key without touching the
                    // underlying SPECS aim, velocity or replay samples.
                    const poses=lane.poses=lane.poses?lane.poses.slice():new Array(26);
                    poses[i]=joint.m_TrackingState&2?changes[i].m_Pose:null;
                    ops.changed(side,poses);
                }
            },64);
        }
        sample(0);
    }
    function sample(flags){
        if(!active)return;
        // The XR Hands assembly caches finger values across callers within
        // a single provider update. Clear both hand caches for a new frame.
        const clear=S.doc.types.$fingerCache;
        if(clear!=null&&active.running)S.run(clear,[]);
        for(const side of [1,2]){
            const lane=channel[side],ok=!!(flags&(side===1?3:12));
            lane.poses=ok?ops.readHand(side):null;
            lane.changes=null;
            active[sideKey(side)]={$type:ns+'XRHand',$struct:true,side,m_Handedness:side,m_IsTracked:+ok,
                m_RootPose:lane.poses?.[0]||ops.emptyPose(),m_Timestamp:null,m_ExtrapolationMode:0,
                m_LifetimeType:2,m_Joints:lane.array};
        }
    }
    function close(){
        if(!active)return;
        active.running=0;
        layout.block.live=false;
        for(const side of [1,2])channel[side].array.block.live=false;
        active=null;
        ops.destroy();
    }
    function assign(hand){
        const side=hand?.m_Handedness;
        if(side!==1&&side!==2)fault('Argument','Expected a left or right XR hand.');
        if(!active||hand.m_Joints?.block!==channel[side].array.block)
            fault('InvalidOperation','Only assign a hand obtained from this subsystem.');
        active[sideKey(side)]=copy(hand);
    }
    function discover(out,descriptors){
        if(!out)fault('ArgumentNull','Supply a subsystem list.');
        S.collections.call('System.Collections.Generic.List`1','Clear',out,[]);
        const item=descriptors?descriptor:active;
        if(item)S.collections.addList(out,item);
    }
    function call(x,name,args){
        const [a,b]=args;
        if(x===descriptor){
            if(name==='Create'){
                if(!active)open(ops.create());
                return active;
            }
            if(name==='get_id')return descriptor.id;
            const key=name.slice(4);
            if(name.startsWith('get_')&&Object.hasOwn(descriptor,key))return descriptor[key];
        }
        if(name==='get_running')return +(active===x&&!!x.running);
        if(name==='Destroy'){if(active===x)close();return}
        if(!active||active!==x)fault('InvalidOperation','The hand subsystem is no longer available.');
        if(name==='get_subsystemDescriptor')return descriptor;
        if(name==='Start'||name==='Stop')return ops.setRunning(name==='Start');
        if(name==='get_jointsInLayout')return copy(layout);
        if(name==='TryUpdateHands'){
            if(!x.running)return 0;
            ops.updateHands(a);
            return x.updateSuccessFlags||0;
        }
        if(name==='SetHand')return assign(a);
        // No provider mesh is available. Preserve the package's two
        // disposable, correctly handed result records on failed queries.
        if(name==='TryGetMeshData'){
            const mesh=side=>S.make(ns+'Meshing.XRHandMeshData',S.doc.types.$handMesh,[side],-1);
            S.write(a,{$type:ns+'Meshing.XRHandMeshDataQueryResult',$struct:true,
                m_LeftHand:mesh(1),m_RightHand:mesh(2)});
            return 0;
        }
        // The SPECS provider supplies gestures, not a platform aim-state packet.
        if(name==='TryGetAimState'){S.write(b,S.zero(ns+'XRHandAimState'));return 0}
        if(name==='get_leftHand'||name==='get_rightHand')return copy(x[name.slice(4)]);
        const attempt=name.startsWith('Try'),gesture=name.endsWith('CommonGestures');
        const mode=args.length>(attempt?2:1)?b:0,valid=a===1||a===2;
        const item=!valid||mode!==0?null:gesture?ops.commonFor(a):active[sideKey(a)];
        if(attempt){
            S.write(args[args.length-1],item||(gesture?null:S.zero(ns+'XRHand')));
            return +!!item;
        }
        if(!valid||mode!==0&&mode!==1)fault('Argument','Invalid handedness or extrapolation mode.');
        if(!item)fault('InvalidOperation','This provider does not supply unextrapolated poses.');
        return gesture?item:copy(item);
    }
    function matches(x,query){
        if(x===descriptor)return query==='ISubsystemDescriptor'||
            query==='SubsystemsImplementation.SubsystemDescriptorWithProvider'||
            query==='SubsystemsImplementation.SubsystemDescriptorWithProvider`2';
        return x.$type===type&&(query==='ISubsystem'||query==='SubsystemsImplementation.SubsystemWithProvider'||
            query==='SubsystemsImplementation.SubsystemWithProvider`3');
    }
    // Keep ownership even after Destroy, so a stale native reference
    // cannot accidentally enter a managed provider's compiled methods.
    const owns=x=>x===descriptor||x?.subsystemDescriptor===descriptor;
    return {open,sample,call,discover,matches,owns,get current(){return active}};
}
