// The camera's world transform is the physical viewer in Lens coordinates.
// The virtual scene and its locomotion root must never feed back into it.
function polyHeadMotion(M,camera,script){
    const tracker=script.getSceneObject().getComponent('Component.DeviceTracking');
    if(!tracker||!camera)return null;
    const transform=camera.getTransform();
    return {read(){
        try{
            if(typeof tracker.getNativeARTrackingState==='function'&&typeof NativeARTrackingState!=='undefined'&&
                tracker.getNativeARTrackingState()!==NativeARTrackingState.Normal)return null;
            const r=transform.getWorldRotation();
            const p=transform.getWorldPosition();
            if(!r||!p)return null;
            const translation=typeof tracker.getActualDeviceTrackingMode!=='function'||
                typeof DeviceTrackingMode==='undefined'||tracker.getActualDeviceTrackingMode()===DeviceTrackingMode.World;
            // Keep the right-handed sensor frame. Lens positions are cm.
            return {time:typeof getTime==='function'?getTime():undefined,
                rotation:M.q(r.x,r.y,r.z,r.w),position:translation?M.v(p.x*.01,p.y*.01,p.z*.01):null};
        }catch{return null}
    }};
}
