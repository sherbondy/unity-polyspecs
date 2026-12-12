// Lens Studio ObjectTracking3D, GestureModule and optional real-world hit tests.
// The 21 tracked landmarks are converted from right-handed world centimeters into
// the Unity stage. The palm and four metacarpals are explicitly marked estimated.
function polyTracking(M,assets,scene,camera,volume,submit,surface,log){
    const {v,q,ar,unit,sub,scale,add,cross,look,len,clamp}=M;
    const landmarks=['wrist',null,'thumb-0','thumb-1','thumb-2','thumb-3'];
    for(const digit of ['index','mid','ring','pinky'])landmarks.push(null,digit+'-0',digit+'-1',digit+'-2',digit+'-3');
    const hands=[null,{slot:1},{slot:2}];
    let running=false,ready=false,worldSession=null,queryAge=0,pending=false,alive=true,clock=0;
    const unix=a=>v(a.x,a.y,-a.z);
    function initialize(){
        if(ready)return;
        ready=true;
        try{
            for(let side=1;side<=2;side++){
                const h=hands[side];
                const obj=scene.createSceneObject(side===1?'SPECS left':'SPECS right');
                // SPECS landmarks are relative to the tracked world camera. The
                // owner must inherit that live pose before creating attachments.
                // The game stage can remain anchored elsewhere. GestureModule rays
                // already arrive in world space and must not inherit this pose twice.
                obj.setParent(camera.getSceneObject());
                h.object=obj;
                const tracker=h.tracker=obj.createComponent('Component.ObjectTracking3D');
                tracker.trackingAsset=assets[side-1];
                // Each landmark is an independent world anchor. Pose mode is for a
                // pre-rigged hierarchy: it cannot position these empty attachment points.
                tracker.objectIndex=0;
                tracker.trackingMode=ObjectTracking3D.TrackingMode.Attachment;
                tracker.trackPosition=true;
                tracker.attachmentModeInheritRotation=true;
                tracker.attachmentModeInheritScale=false;
                h.transforms=landmarks.map(name=>name?tracker.createAttachmentPoint(name).getTransform():null);
                tracker.onTrackingLost=()=>{h.lost=true};
            }
            log('XR tracking ready | 2 hands | 21 landmarks + 5 estimates | world attachments | camera parent');
        }catch(e){log('Hand landmarks unavailable. Retaining gesture rays. '+e)}
    }
    function aim(side,args){
        const h=hands[side];
        if(!args.isValid){h.ray=null;return}
        h.ray={origin:args.rayOriginInWorld,direction:args.rayDirectionInWorld,at:clock};
    }
    function pinch(side,on){hands[side].pinch=on}
    function strength(side,amount){hands[side].strength=clamp(amount);hands[side].strengthAt=clock}
    function stop(h){
        if(h.visible)submit({slot:h.slot,cancel:true,x:.5,y:.5,held:false,id:0});
        h.visible=false;h.pinch=undefined;h.strength=0;h.lost=false;h.auto=false;
    }
    function update(h,matrix,invRotation){
        if(h.lost){stop(h);h.ray=null;return}
        const source=h.ray&&clock-h.ray.at<.15?h.ray:null;
        const tracked=h.transforms&&h.tracker.isTracking();
        if(!source&&!tracked){stop(h);return}
        const joints=[],points=[],rotations=[];
        let mask=0,estimated=0;
        if(tracked){
            for(let i=0;i<landmarks.length;i++){
                const t=h.transforms[i];if(!t||!h.tracker.isAttachmentPointTracking(landmarks[i]))continue;
                const a=matrix.multiplyPoint(t.getWorldPosition());
                const r=invRotation.multiply(t.getWorldRotation());
                if(!Number.isFinite(a.x+a.y+a.z+r.x+r.y+r.z+r.w))continue;
                points[i]=unix(a);rotations[i]=q(-r.x,-r.y,r.z,r.w);mask|=1<<i;
            }
            const wrist=points[0];
            if(wrist){
                const index=points[7],little=points[22];
                const up=index&&little?unit(cross(sub(little,wrist),sub(index,wrist))):v();
                const palm=index&&little?scale(add(scale(wrist,2),add(index,little)),.25):null;
                const orient=palm&&len(up)>.5?look(unit(sub(palm,wrist)),scale(up,h.slot===1?-1:1)):rotations[0];
                if(palm){points[1]=palm;rotations[1]=orient;estimated|=2}
                for(let k=6;k<=21;k+=5)if(points[k+1]){
                    points[k]=scale(add(wrist,points[k+1]),.5);
                    rotations[k]=rotations[k+1];estimated|=1<<k;
                }
                mask|=estimated;
            }
            for(let i=0;i<26;i++){
                const p=points[i]||v(),r=rotations[i]||q();
                joints.push(p.x,p.y,p.z,r.x,r.y,r.z,r.w);
            }
        }
        let from,to,dir,view,worldStart,worldEnd;
        if(source){
            worldStart=source.origin;worldEnd=source.origin.add(source.direction.uniformScale(200));
            from=unix(matrix.multiplyPoint(worldStart));to=unix(matrix.multiplyPoint(worldEnd));
            dir=unit(sub(to,from));view=camera.worldSpaceToScreenSpace(worldEnd);
        }else if(points[10]){
            worldStart=camera.getTransform().getWorldPosition();
            worldEnd=h.transforms[10].getWorldPosition();
            from=unix(matrix.multiplyPoint(worldStart));to=points[10];
            dir=unit(sub(to,from));view=camera.worldSpaceToScreenSpace(worldEnd);
        }else{stop(h);return}
        if(!Number.isFinite(view.x)||!Number.isFinite(view.y)||len(dir)<.5){stop(h);return}
        let amount=h.strengthAt!==undefined&&clock-h.strengthAt<.2?h.strength:null;
        if(amount===null&&points[5]&&points[10]&&points[7]&&points[22]){
            const width=len(sub(points[7],points[22]));
            amount=clamp((.7-len(sub(points[5],points[10]))/Math.max(width,.00001))/.48);
        }
        if(amount===null)amount=h.pinch?1:0;
        h.auto=amount>=(h.auto ? .56 : .82);
        const held=h.pinch===undefined?h.auto:h.pinch;
        h.visible=true;
        submit({slot:h.slot,mode:1,x:view.x,y:1-view.y,held,id:0,strength:amount,ray:ar(from).concat(ar(dir)),rotation:ar(look(dir)),
            mask,estimated,joints});
    }
    function query(dt,active){
        if(!active){if(worldSession){worldSession.stop();worldSession=null;surface(null)}return}
        if(worldSession===null){
            try{
                worldSession=require('LensStudio:WorldQueryModule').createHitTestSession();
                worldSession.start();
            }catch(e){worldSession=false;log('Surface tracking unavailable. '+e)}
        }
        queryAge+=dt;
        if(!worldSession||pending||queryAge<1/15)return;
        const fresh=h=>h.ray&&clock-h.ray.at<.15?h.ray:null;
        const r=fresh(hands[2])||fresh(hands[1]);
        const from=r?r.origin:camera.getTransform().getWorldPosition();
        const to=r?r.origin.add(r.direction.uniformScale(500)):camera.screenSpaceToWorldSpace(new vec2(.5,.5),500);
        const session=worldSession;
        pending=true;queryAge=0;
        session.hitTest(from,to,hit=>{
            pending=false;
            if(!alive||session!==worldSession)return;
            if(!hit||!volume()){surface(null);return}
            const local=volume().getInvertedWorldTransform();
            const p=unix(local.multiplyPoint(hit.position)),n=unit(unix(local.multiplyDirection(hit.normal)));
            surface(ar(p).concat(ar(n)));
        });
    }
    function tick(dt,config){
        clock+=dt;
        if(!config||!config.hands||!volume()){
            if(running)pause();
            return;
        }
        running=true;
        initialize();
        const t=volume(),matrix=t.getInvertedWorldTransform(),rot=t.getWorldRotation().invert();
        for(let side=1;side<=2;side++)update(hands[side],matrix,rot);
        query(dt,!!config.surfaces);
    }
    function pause(){running=false;for(let i=1;i<=2;i++){stop(hands[i]);hands[i].ray=null}query(0,false)}
    function close(){
        alive=false;pause();
        for(let i=1;i<=2;i++)if(hands[i].object&&!isNull(hands[i].object))hands[i].object.destroy();
    }
    return {tick,aim,pinch,strength,close,pause};
}
