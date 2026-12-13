// Generated validation camera, no passthrough or real scene image access.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let camera,texture,done=false,blue=false;
    return function(s,send,entries){
        if(done||s.time.frameCount<4)return;
        if(!texture){
            const node=s.find("Fade chart");
            const obj=global.PolySpecs.object(node.id);
            const view=global.scene.createSceneObject("Fade chart validation camera");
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
        if(s.time.frameCount<(blue?77:66))return;
        const native=label=>global.PolySpecs.object(s.find(label).id).getComponent("Component.RenderMeshVisual").mainMaterial.mainPass;
        const a=native("Wrist"),b=native("Grain");
        if(a.grain.y!==0||Math.abs(b.grain.y-.55)>.001||Math.abs(b.fadeOrigin.x-.03)>.001||
           Math.abs(a.fadeAxis.w-.24)>.001||Math.abs(b.fadeAxis.x-.88)>.001)throw Error("Wrist parameter binding");
        const snap=ProceduralTextureProvider.createFromTexture(texture);
        const bytes=new Uint8Array(512*256*4);
        snap.control.getPixels(0,0,512,256,bytes);
        const unity=Base64.decode("UNITY_WRIST_VALUES");
        if(blue){
            camera.enabled=false;done=true;
            let cursor=2048,total=0,peak=0;
            for(let y=4;y<256;y+=8)for(let x=4;x<512;x+=8){
                for(let k=0;k<3;k++){
                    const error=Math.abs(unity[cursor++]-bytes[4*(y*512+x)+k]);
                    total+=error;peak=Math.max(peak,error);
                }
            }
            if(cursor!==unity.length||total/6144>1.5||peak>18)throw Error("Wrist on blue "+total/6144+" max "+peak);
            print("[PolySpecs] Blue wrist mean "+(total/6144).toFixed(3)+", peak "+peak+" PASS");
            print("[PolySpecs] 2048 wrist samples and independent grain PASS");
            return;
        }
        const at=(x,y)=>bytes[(x+512*y)*4];
        if(at(128,128)<250||at(384,128)<250||at(18,128)>2||at(499,112)>2)
            throw Error("Wrist center or falloff "+[at(128,128),at(384,128),at(18,128),at(499,112)].join("/"));
        let peak=0,noisy=0;
        for(let y=4;y<256;y+=8)for(let x=4;x<256;x+=8){
            const radius=Math.sqrt((x-127.5)**2+(y-127.5)**2)/256;
            const t=Math.max(0,Math.min(1,(radius-.12)/.24));
            const linear=1-t*t*(3-2*t);
            const encoded=linear<.0031308?12.92*linear:1.055*Math.pow(linear,1/2.4)-.055;
            peak=Math.max(peak,Math.abs(encoded*255-at(x,y)));
            if(Math.abs(at(x,y)-at(x+256,y))>15)noisy++;
        }
        let cursor=0,total=0,max=0;
        for(let y=4;y<256;y+=8)for(let x=4;x<512;x+=8){
            const d=Math.abs(unity[cursor++]-at(x,y));
            total+=d;max=Math.max(max,d);
        }
        print("[PolySpecs] Wrist edge peak "+peak.toFixed(3)+" | changed samples "+noisy+" | Unity mean "+(total/cursor).toFixed(3)+" max "+max);
        if(peak>3||noisy<65||total/cursor>1.5||max>18)throw Error("Wrist falloff mismatch");
        print("[PolySpecs] Wrist mean "+(total/cursor).toFixed(3)+", peak "+max+", "+noisy+" samples changed PASS");
        blue=true;
        texture.control.clearColor=new vec4(.08,.18,.25,1);
        camera.clearColor=texture.control.clearColor;
    };
})();
