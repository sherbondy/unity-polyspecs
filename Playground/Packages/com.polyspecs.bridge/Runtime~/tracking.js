// Lens Studio ObjectTracking3D, GestureModule and optional real-world hit tests.
// The 21 tracked landmarks are converted from right-handed world centimeters into
// the Unity stage. The palm and four metacarpals are explicitly marked estimated.

// Reconstruct XR Hands rotations in Unity stage space. An attachment
// quaternion describes the tracker anchor. XRHandSkeletonDriver expects
// +Z along the phalanx and +Y on the dorsal side. Use landmark directions
// and a palm frame, preserving all measured positions without smoothing.
function polyHandPose(M){
    const {v,q,add,sub,scale,dot,cross,len,unit,rotate,product,qnorm,look,axisAngle}=M;
    const X=v(1),Y=v(0,1),Z=v(0,0,1),knuckles=[7,12,17,22];
    // The thumbnail faces out from the hand. In the XR Hands rig this is
    // close to a quarter turn about +Z, mirrored between the two sides.
    const thumbRoll=[null,axisAngle(-80,Z),axisAngle(80,Z)];
    const thumbFlex=[null,axisAngle(8,Z),axisAngle(-8,Z)];
    // Approximate palm shape as fractions of wrist-to-MCP depth and
    // measured lateral spread. The little and ring fingers roll inward.
    // These are defaults calibrated against the XR Hands sample bind pose.
    const arch={
        6:{depth:.39,width:.81,offset:0,drop:.073,roll:0},
        11:{depth:.37,width:.81,offset:.016,drop:.055,roll:0},
        16:{depth:.37,width:.81,offset:0,drop:.055,roll:5},
        21:{depth:.37,width:.67,offset:0,drop:.055,roll:17}
    };
    function swing(rotation,from,to){
        // Parallel transport preserves the dorsal side through a fist. A
        // fixed world up (or reprojecting palm up on every joint) flips the
        // finger at 90 degrees. A half-turn has no unique axis, use its hinge.
        const d=dot(from,to);
        if(d<-.99999)return product(rotation,q(1,0,0,0));
        const c=cross(from,to);
        return qnorm(product(q(c.x,c.y,c.z,1+d),rotation));
    }
    return function solve(side,p,previous){
        const wrist=p[0],sign=side===1?1:-1,rotations=[];
        let a,b,estimated=0,mask=0,palmLength=0,deltaRoot;
        // The solver owns only the five inferred slots. A reused buffer
        // must never turn last frame's estimate into a measured landmark.
        p[1]=p[6]=p[11]=p[16]=p[21]=null;
        for(const id of knuckles)if(p[id]){if(!a)a=p[id];b=p[id]}
        let root=previous&&previous[0]||q();
        if(wrist&&a&&b&&a!==b){
            const center=scale(add(a,b),.5);
            const middle=p[12]?add(scale(p[12],.7),scale(center,.3)):center;
            const f=unit(sub(middle,wrist));
            palmLength=len(sub(middle,wrist));
            // The little finger cups towards the thumb. Use the inner
            // palm when possible to avoid rolling the entire wrist.
            const span=unit(scale(sub(a,p[7]&&p[17]?p[17]:b),sign));
            const dorsal=cross(f,span);
            if(dot(dorsal,dorsal)>.025)root=look(f,dorsal);
            // Keep the palm centre along the third metacarpal.
            p[1]=scale(add(wrist,middle),.5);rotations[1]=root;estimated|=2;
        }
        rotations[0]=root;
        const forward=rotate(root,Z),right=rotate(root,X),up=rotate(root,Y);
        for(let id=2;id<=21;id=id===2?6:id+5){
            let r=root,dir=forward,start=id;
            if(id===2){
                // Opposition brings the thumb pad across the palm. Roll it
                // gradually about its length using thumb travel relative
                // to palm size. A fixed roll twists the thumb in a pinch.
                const reach=p[2]&&p[5]&&palmLength>1e-6?sign*dot(sub(p[5],p[2]),right)/palmLength:.5;
                const opposition=M.clamp((.46-reach)/.65);
                r=product(root,opposition?axisAngle(sign*(17*opposition-80),Z):thumbRoll[side]);
            }else{
                start++;
                if(wrist&&p[start]){
                    // Preserve the fan of the metacarpals across the palm.
                    // A wrist-MCP midpoint halves the palm width. Coupling
                    // these rotations to the proximal phalanges folds the
                    // palm over the wrist whenever the fingers bend.
                    const delta=sub(p[start],wrist);
                    const depth=palmLength||len(delta),shape=arch[id];
                    const lateral=shape.width*dot(delta,right)+sign*shape.offset*depth;
                    const height=.17*dot(delta,up)-shape.drop*depth;
                    p[id]=add(wrist,add(scale(forward,shape.depth*depth),
                        add(scale(right,lateral),scale(up,height))));
                    const axis=unit(sub(p[start],p[id]));
                    if(dot(axis,axis)>.5){r=swing(r,dir,axis);dir=axis}
                    // The ulnar edge rolls into the palm as it curves.
                    if(shape.roll)r=product(r,axisAngle(sign*shape.roll,Z));
                    rotations[id]=r;estimated|=1<<id;
                }
            }
            for(let k=start;k<start+3;k++){
                const axis=p[k]&&p[k+1]&&unit(sub(p[k+1],p[k]));
                if(axis&&dot(axis,axis)>.5){
                    r=swing(r,dir,axis);dir=axis;
                }else if(previous&&previous[k]){
                    // During a partial occlusion carry the last local roll
                    // with this wrist. Keep missing landmarks out of mask.
                    if(!deltaRoot)deltaRoot=product(root,M.inv(previous[0]));
                    r=product(deltaRoot,previous[k]);
                    if(k===3)r=product(r,M.inv(thumbFlex[side]));
                    dir=rotate(r,Z);
                }
                rotations[k]=k===3?product(r,thumbFlex[side]):r;
            }
            rotations[start+3]=r;
        }
        const joints=[];
        for(let i=0;i<26;i++){
            if(!p[i]){joints.push(0,0,0,0,0,0,1);continue}
            mask|=1<<i;
            const t=p[i],r=rotations[i],old=previous&&previous[i];
            // Keep the same quaternion hemisphere across the look seam.
            if(old&&dot(old,r)+old.w*r.w<0)rotations[i]=q(-r.x,-r.y,-r.z,-r.w);
            const o=rotations[i];
            joints.push(t.x,t.y,t.z,o.x,o.y,o.z,o.w);
        }
        return {mask,estimated,joints,rotations:wrist?rotations:null};
    };
}

function polyTracking(M,assets,scene,camera,volume,submit,surface,log){
    const {v,ar,unit,sub,look,len,clamp}=M;
    const solve=polyHandPose(M);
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
                tracker.attachmentModeInheritRotation=false;
                tracker.attachmentModeInheritScale=false;
                h.transforms=landmarks.map(name=>name?tracker.createAttachmentPoint(name).getTransform():null);
                tracker.onTrackingLost=()=>{h.lost=true};
            }
            log('XR tracking ready | 2 hands | 21 landmarks + 5 estimates | world attachments | camera parent | anatomical joint frames');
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
        h.rotations=null;h.visible=false;h.pinch=undefined;h.strength=0;h.lost=false;h.auto=false;
    }
    function update(h,matrix){
        if(h.lost){stop(h);h.ray=null;return}
        const source=h.ray&&clock-h.ray.at<.15?h.ray:null;
        const tracked=h.transforms&&h.tracker.isTracking();
        if(!source&&!tracked){stop(h);return}
        const points=[];
        let joints=[],mask=0,estimated=0;
        if(tracked){
            for(let i=0;i<landmarks.length;i++){
                const t=h.transforms[i];if(!t||!h.tracker.isAttachmentPointTracking(landmarks[i]))continue;
                const a=matrix.multiplyPoint(t.getWorldPosition());
                if(Number.isFinite(a.x+a.y+a.z))points[i]=unix(a);
            }
            const frame=solve(h.slot,points,h.rotations);
            h.rotations=frame.rotations;
            mask=frame.mask;estimated=frame.estimated;joints=frame.joints;
        }else h.rotations=null;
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
        const matrix=volume().getInvertedWorldTransform();
        for(let side=1;side<=2;side++)update(hands[side],matrix);
        query(dt,!!config.surfaces);
    }
    function pause(){running=false;for(let i=1;i<=2;i++){stop(hands[i]);hands[i].ray=null}query(0,false)}
    function close(){
        alive=false;pause();
        for(let i=1;i<=2;i++)if(hands[i].object&&!isNull(hands[i].object))hands[i].object.destroy();
    }
    return {tick,aim,pinch,strength,close,pause};
}
