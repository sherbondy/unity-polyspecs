// Simulator-only. Substitute measured positions on the sensor boundary.
// Exercise Lens native matrices, the C# hand rig and real SceneObject placement.
// This is not a test of physical landmark estimation or optical calibration.
function polyExtension(){}
(function(){
    let frame=0,tracker,done=false,world;
    const hands=[];
    function find(name,parent){
        for(let i=1;i<=512;i++){
            const obj=global.PolySpecs.object(i);
            if(obj&&obj.name===name&&(!parent||obj.getParent()===parent))return obj;
        }
        throw Error("Missing "+name);
    }
    function check(value,label){if(!value){done=true;throw Error("[PolySpecs] FAIL "+label)}}
    const viewer=global.scene.createSceneObject("Moving sensor frame");
    const eye=viewer.getTransform();
    const camera={getSceneObject:()=>viewer,getTransform:()=>eye,worldSpaceToScreenSpace:()=>new vec2(.5,.5)};
    function init(){
        const model={createSceneObject:name=>{
            const side=hands.length?1:-1;
            const hand={points:{},side};
            const root=find(side<0?"Left feedback":"Right feedback");
            const group=find("Tracked",root);
            hand.index=find("Index",group);hand.thumb=find("Thumb",group);hand.beam=find("Aim",group);
            world=world||root.getParent().getParent().getTransform();
            hands.push(hand);
            const owner=global.scene.createSceneObject("Calibration tracker");
            return {setParent:obj=>owner.setParent(obj),createComponent:()=>({
                isTracking:()=>true,
                isAttachmentPointTracking:id=>!!hand.points[id],
                createAttachmentPoint(id){
                    check(this.trackingMode===ObjectTracking3D.TrackingMode.Attachment,"attachment mode");
                    const point=global.scene.createSceneObject("Calibration "+id);
                    point.setParent(owner);hand.points[id]=point.getTransform();return point;
                }
            })};
        }};
        tracker=polyTracking(polyMath(),[null,null],model,camera,()=>world,
            value=>global.PolySpecs.submit(value),()=>{},msg=>check(msg.includes("world attachments"),msg));
    }
    function close(obj,p){
        check(obj.enabled,obj.name+" hidden");
        const error=obj.getTransform().getWorldPosition().sub(p).length;
        check(error<.01,obj.name+" error "+error+" cm");
    }
    script.createEvent("UpdateEvent").bind(function(){
        if(done||!global.PolySpecs)return;
        frame++;
        if(frame<7)return;
        if(frame===7)init();
        if(frame>8)for(const h of hands){
            const expected=eye.getWorldTransform();
            const index=expected.multiplyPoint(h.points["index-3"].getLocalPosition());
            const thumb=expected.multiplyPoint(h.points["thumb-3"].getLocalPosition());
            close(h.index,index);close(h.thumb,thumb);
            close(h.beam,thumb.add(index).uniformScale(.5));
        }
        if(frame===40){
            done=true;
            print("[PolySpecs] Moving camera round trip 2 hands x 32 frames <0.1mm PASS");
            return;
        }
        const viewerPose=script.getSceneObject().getTransform();
        const shift=viewerPose.getWorldTransform().multiplyPoint(new vec3(3*Math.cos(frame*.18),-2,3));
        eye.setWorldPosition(shift);
        eye.setWorldRotation(viewerPose.getWorldRotation().multiply(quat.fromEulerAngles(
            -.23+.15*Math.sin(frame*.13),.16*Math.cos(frame*.25),-.07)));
        // Populate attachment-local poses only. Camera motion is applied by
        // the tracker hierarchy, never pre-applied by this fixture.
        if(frame===7)tracker.tick(getDeltaTime(),{hands:true});
        for(const h of hands){
            const x=h.side*(7+Math.sin(frame*.08)),y=-6+Math.sin(frame*.16),z=-31+2*Math.cos(frame*.19);
            const p=(a,b,c)=>new vec3(x+a,y+b,z+c);
            h.points.wrist.setLocalPosition(p(0,-7,0));
            for(let i=0;i<5;i++)for(let j=0;j<4;j++){
                const id=["thumb","index","mid","ring","pinky"][i]+"-"+j;
                h.points[id].setLocalPosition(p(h.side*(i-2)*1.4,1.5*j-.2*i,-.3*i));
            }
        }
        tracker.tick(getDeltaTime(),{hands:true});
    });
})();
