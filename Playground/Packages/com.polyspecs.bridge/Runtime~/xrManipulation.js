// The attach pose belongs to the interactor. Compute deltas relative to
// this frame's measured pose so moving the hand never feeds the offset back.
function polyXRManipulation(M,S){
    const {v,q,add,sub,scale,unit,dot,len,copy,rotate,inv,product,axisAngle,deg}=M;
    const up=v(0,1);
    const frame=t=>t?.$node&&!t.$node.dead?S.world(t.$node).q:null;
    const read=x=>x&&S.readers?S.readers.read(x,'ReadValue'):null;
    function apply(p,slot){
        p.scaleValue=0;
        if(!p.selected||p.near){p.adjustment=null;return}
        const controller=p.interactionAttachController;
        const nearFar=controller?.useManipulationInput&&controller.$enabled&&S.active(controller.$node);
        if(!nearFar&&!p.manipulateAttachTransform)return;
        const pose=p.pose,raw=pose.rotation,ray=slot.Ray,dt=S.time.deltaTime;
        const a=p.adjustment||(p.adjustment={rotation:q(),distance:0});
        let rotation=product(raw,a.rotation);
        if(nearFar){
            const c=controller,axis=read(c.manipulationInput);
            if(axis){
                let x=axis.x,y=axis.y;
                if(!c.combineManipulationAxes&&c.manipulationXAxisMode&&c.manipulationYAxisMode){
                    if(Math.abs(y)>=Math.abs(x))x=0;else y=0;
                }
                const speed=c.manipulationRotateSpeed*dt;
                const r=frame(c.manipulationRotateReferenceFrame)||raw;
                const e=M.euler(v(c.manipulationYAxisMode===1?y*speed:0,c.manipulationXAxisMode===1?x*speed:0,0));
                rotation=product(product(r,e),product(inv(r),rotation));
                if(c.manipulationYAxisMode===2)a.distance+=y*c.manipulationTranslateSpeed*dt;
            }
        }else{
            if(p.scaleToggleInput&&S.readers?.read(p.scaleToggleInput,'ReadWasPerformedThisFrame'))p.scaleToggle=!p.scaleToggle;
            if(!p.scaleToggle){
                const reference=frame(p.rotateReferenceFrame);
                if(p.rotateMode===1){
                    const direction=read(p.directionalManipulationInput);
                    if(direction&&len(direction)>1e-6)rotation=product(reference||raw,axisAngle(Math.atan2(direction.x,direction.y)*deg,up));
                }else{
                    const amount=(read(p.rotateManipulationInput)?.x||0)*p.rotateSpeed*dt;
                    if(amount)rotation=reference?product(axisAngle(amount,rotate(reference,up)),rotation):product(rotation,axisAngle(amount,up));
                }
                a.distance+=(read(p.translateManipulationInput)?.y||0)*p.translateSpeed*dt;
            }else if(p.scaleMode===1)p.scaleValue=read(p.scaleOverTimeInput)?.y||0;
            if(p.scaleMode===2)p.scaleValue=read(p.scaleDistanceDeltaInput)||0;
        }
        if(a.distance!==0){
            const dir=unit(ray.direction);
            const reach=dot(sub(pose.position,ray.origin),dir);
            if(reach+a.distance<=0){pose.position=copy(ray.origin);a.distance=-reach}
            else pose.position=add(pose.position,scale(dir,a.distance));
        }
        a.rotation=M.qnorm(product(inv(raw),rotation));
        pose.rotation=M.qnorm(rotation);
    }
    function one(x,p){
        const c=x.config,n=x.$node;
        if(!c.oneHandedScaleSpeed||c.trackScale===false||!p.scaleValue||p.scaleMode!==1)return;
        const start=x.initialScale||(x.initialScale=copy(x.originalScale||n.s));
        const max=Math.max(Math.abs(start.x),Math.abs(start.y),Math.abs(start.z));
        if(max<1e-6)return;
        const amount=p.scaleValue*S.time.deltaTime*c.oneHandedScaleSpeed/max;
        const candidate=add(n.s,scale(start,amount));
        if(c.maxOne!=null){
            const bound=amount>0?c.maxOne:c.minOne;
            const hit=['x','y','z'].some(k=>amount>0?Math.abs(candidate[k])>Math.abs(start[k]*bound):Math.abs(candidate[k])<Math.abs(start[k]*bound));
            n.s=hit?scale(start,bound):candidate;
        }else n.s=v(Math.max(0,candidate.x),Math.max(0,candidate.y),Math.max(0,candidate.z));
    }
    return {apply,one};
}
