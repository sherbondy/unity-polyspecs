// Generated validation camera, no passthrough or real scene image access.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let camera,texture,done=false,phase=0;
    return function(s,send,entries){
        if(done||s.time.frameCount<4)return;
        if(!texture){
            const node=s.find("Ribbon chart");
            const obj=global.PolySpecs.object(node.id);
            const view=global.scene.createSceneObject("Ribbon chart validation camera");
            view.setParent(obj);
            view.getTransform().setLocalPosition(new vec3(0,0,2));
            view.getTransform().setLocalRotation(quat.quatIdentity());
            texture=global.scene.createRenderTargetTexture();
            texture.control.outputResolution=RenderTargetProvider.OutputResolution.Custom;
            texture.control.resolution=new vec2(512,256);
            texture.control.clearColorOption=ClearColorOption.CustomColor;
            texture.control.clearColor=new vec4(0,0,0,1);
            camera=view.createComponent('Component.Camera');
            camera.type=Camera.Type.Perspective;
            camera.devicePropertyUsage=Camera.DeviceProperty.None;
            camera.renderLayer=script.getSceneObject().getComponent('Component.Camera').renderLayer;
            camera.near=.1;camera.far=800;camera.fov=2*Math.atan(.125);camera.aspect=2;
            camera.clearColor=texture.control.clearColor;
            camera.renderOrder=-40;
            camera.renderTarget=texture;

        }
        if(s.time.frameCount<66+phase*10)return;
        const snap=ProceduralTextureProvider.createFromTexture(texture);
        const bytes=new Uint8Array(512*256*4);
        snap.control.getPixels(0,0,512,256,bytes);
        const baseline=Base64.decode("UNITY_RIBBON_VALUES");
        const check=[],details=[];
        let total=0,peak=0,cursor=phase*1536;
        for(let y=16;y<256;y+=32){
            let sum=0,max=0;
            for(let x=4;x<512;x+=8){
                const sample=(x+512*y)*4;
                if(x===132||x===372)details.push([bytes[sample],baseline[cursor]]);
                for(let i=0;i<3;i++){
                    const delta=Math.abs(baseline[cursor++]-bytes[sample+i]);
                    sum+=delta;max=Math.max(max,delta);
                }
            }
            check.push((sum/192).toFixed(1)+"/"+max);
            total+=sum;peak=Math.max(peak,max);
        }
        print("[PolySpecs] Ribbon "+phase+" mean "+(total/1536).toFixed(3)+" max "+peak+" rows "+check.join(" "));
        if(peak>3||total/1536>.4)throw Error("Ribbon difference "+details.join(" "));
        for(let i=0;i<8;i++){
            const n=s.find("Ray "+i);
            const item=entries[n.id]?.visuals[0];
            if(!item||item.variant!=='ribbon'||item.layer!==(i>=2))throw Error("Ribbon pass "+i);
        }
        print("[PolySpecs] "+(phase?"Blue":"Black")+" line mean "+(total/1536).toFixed(3)+", peak "+peak+" PASS");
        if(!phase++){
            texture.control.clearColor=new vec4(.08,.18,.25,1);
            camera.clearColor=texture.control.clearColor;
            return;
        }
        done=true;camera.enabled=false;
        print("[PolySpecs] Line gradient and premultiplied alpha PASS");
    };
})();
