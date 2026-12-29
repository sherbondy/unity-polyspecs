// The SPECS tracker is an integrated Unity XR input provider. The
// native display/compositor is separate and is not a Unity XR display.
function polyXRSystems(M,S){
    const type='XR.XRInputSubsystem',descriptorType=type+'Descriptor';
    const descriptor={$type:descriptorType,id:'PolySpecs-Input'};
    const tracking=S.adapter.xrTracking;
    let service=null,pending=false,aligned=false,disablePosition=false,serial=0;
    function create(){
        if(service)return service;
        service={$type:type,m_SubsystemDescriptor:descriptor,subsystemDescriptor:descriptor,
            running:false,serial:++serial,trackingOriginUpdated:null,boundaryChanged:null};
        S.xrDevices.bindSerial(serial);
        return service;
    }
    create().running=true;
    const running=()=>!!service?.running;
    const owns=x=>x===descriptor||x?.m_SubsystemDescriptor===descriptor;
    function matches(x,query){
        if(!owns(x))return false;
        if(query===x.$type)return true;
        if(x===descriptor)return query==='ISubsystemDescriptor'||query==='IntegratedSubsystemDescriptor'||
            query==='IntegratedSubsystemDescriptor`1'||query==='IntegratedSubsystemDescriptor`1<'+type+'>';
        return query==='ISubsystem'||query==='IntegratedSubsystem'||query==='IntegratedSubsystem`1'||
            query==='IntegratedSubsystem`1<'+descriptorType+'>';
    }
    function discover(query,list,descriptors){
        const x=descriptors?descriptor:service;
        if(x&&(!query||matches(x,query)))S.collections.addList(list,x);
    }
    function recenter(){
        if(!running()||S.paused||!tracking?.canRecenter())return 0;
        pending=true;
        return 1;
    }
    function changed(){
        pending=false;aligned=running();
        S.xrDevices.resetMotion();
    }
    // Move the mounted experience before the next pose acquisition.
    // Replacing a tracking origin midway through a gesture update would
    // put the ray and its target in two different coordinate frames.
    function beforeInput(){
        if(!pending||!running()||S.paused)return false;
        if(!tracking?.recenter())return false;
        changed();return true;
    }
    function suspend(){
        pending=aligned=false;
        S.xrDevices.resetMotion();
    }
    function afterInput(){
        if(!aligned)return;
        aligned=false;
        if(running()&&service.trackingOriginUpdated)S.broadcast(service.trackingOriginUpdated,[service]);
    }
    function lifecycle(x,value,destroy=false){
        if(service!==x)return;
        if(x.running===value&&!destroy)return;
        x.running=value;
        pending=aligned=false;
        if(destroy)service=null;
        S.xrDevices.resetMotion();
        S.xrDevices.sampleAll();
    }
    function call(x,name,args){
        const a=args[0];
        if(x===descriptor){
            if(name==='get_id')return descriptor.id;
            if(name==='Create')return create();
            if(name==='get_disablesLegacyInput')return 0;
        }else{
            if(name==='get_running')return +(x===service&&running());
            if(name==='get_subsystemDescriptor'||name==='get_SubsystemDescriptor')return descriptor;
            if(name==='Stop'||name==='Destroy')return lifecycle(x,false,name==='Destroy');
            if(x!==service)throw S.exception('The XR input subsystem has been destroyed','System.InvalidOperationException');
            switch(name){
                case 'Start':return lifecycle(x,true);
                case 'TryRecenter':return recenter();
                case 'GetSupportedTrackingOriginModes':return 1;
                case 'GetTrackingOriginMode':return +running();
                case 'TrySetTrackingOriginMode':return +(running()&&a===1);
                case 'TryGetBoundaryPoints_AsList':
                    // A scene mesh or plane is not a system play boundary.
                    S.collections.call('System.Collections.Generic.List`1','Clear',a,[]);return 0;
                case 'TryGetDeviceIds_AsList':
                    if(running())S.xrDevices.deviceIds(a);
                    return;
            }
        }
        throw Error('Unsupported integrated XR operation '+name);
    }
    return {get current(){return service},get serial(){return serial},get disablePosition(){return disablePosition},
        set disablePosition(value){disablePosition=!!value},running,owns,matches,discover,recenter,changed,beforeInput,afterInput,suspend,call};
}

// DeviceTracking.resetTracking targets a surface point. Unity's Device
// recenter instead aligns this Lens's stage with the user's current HMD.
// Leave the operating system world origin and persistent anchors alone.
function polyLensOrigin(M,doc,script,camera,stage,root){
    const tracker=script.getSceneObject().getComponent('Component.DeviceTracking');
    function state(){
        try{
            if(!tracker||!camera)return 0;
            if(typeof tracker.getActualDeviceTrackingMode==='function'&&typeof DeviceTrackingMode!=='undefined'&&
                tracker.getActualDeviceTrackingMode()===DeviceTrackingMode.Rotation)return 2;
            if(typeof tracker.getNativeARTrackingState==='function'&&typeof NativeARTrackingState!=='undefined'&&
                tracker.getNativeARTrackingState()!==NativeARTrackingState.Normal)return 0;
            return 3;
        }catch{return 0}
    }
    const canRecenter=()=>!doc.followViewer&&!doc.followCamera&&!doc.display&&state()===3;
    return {canRecenter,
        recenter(){
            if(!canRecenter())return false;
            const t=stage.getTransform(),viewer=camera.getTransform();
            t.setWorldPosition(viewer.getWorldPosition());
            t.setWorldRotation(viewer.getWorldRotation());
            return true;
        },
        pose(){
            const mode=state();
            if(!mode)return null;
            const panel=!!doc.display,frame=(panel?stage:root).getTransform(),viewer=camera.getTransform();
            const r=frame.getWorldRotation().invert().multiply(viewer.getWorldRotation());
            if(!r||!Number.isFinite(r.x+r.y+r.z+r.w))return null;
            const rotation=M.q(-r.x,-r.y,r.z,r.w);
            if(mode===2)return {rotation};
            const p=frame.getInvertedWorldTransform().multiplyPoint(viewer.getWorldPosition());
            if(!p||!Number.isFinite(p.x+p.y+p.z))return {rotation};
            const unit=panel?0.01:1;
            return {position:M.v(p.x*unit,p.y*unit,-p.z*unit),rotation};
        }
    };
}
