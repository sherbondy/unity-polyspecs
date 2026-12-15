// Sample the actual triangle coverage, including authored vertex colors,
// in two offscreen cameras. This extension never reads the device camera.
polyExtension.beforeTick=(function(next){
    const width=256,height=64;
    let frame=0;
    const targets=[];
    function sample(s,entries,label,worldHeight){
        const n=s.find(label),t=entries[n.id].obj.getTransform();
        const cameraObject=global.scene.createSceneObject("Glyph proof "+label);
        const tex=global.scene.createRenderTargetTexture(),control=tex.control;
        control.outputResolution=RenderTargetProvider.OutputResolution.Custom;
        control.resolution=new vec2(width,height);
        control.clearColorOption=ClearColorOption.CustomColor;
        control.clearColor=new vec4(0,0,0,1);
        const camera=cameraObject.createComponent("Component.Camera");
        camera.devicePropertyUsage=Camera.DeviceProperty.None;
        camera.type=Camera.Type.Orthographic;
        camera.renderTarget=tex;
        camera.size=s.doc.scale*worldHeight;
        camera.aspect=width/height;camera.near=.01;camera.far=10*s.doc.scale;
        camera.renderLayer=script.getSceneObject().getComponent("Component.Camera").renderLayer;
        camera.renderOrder=-40+targets.length;
        const tr=cameraObject.getTransform();
        tr.setWorldRotation(t.getWorldRotation());
        tr.setWorldPosition(t.getWorldPosition().add(t.getWorldRotation().multiplyVec3(new vec3(0,0,s.doc.scale))));
        const slot=camera.colorRenderTargets[0];
        if(slot){
            slot.clearColorOption=ClearColorOption.CustomColor;
            slot.clearColor=new vec4(0,0,0,1);
        }
        targets.push({cameraObject,tex,label});
    }
    return function(s,submit,entries){
        frame++;
        if(frame===38){
            sample(s,entries,"Heading",.124);
            sample(s,entries,"Caption",.076);
        }
        if(frame===49)for(const {cameraObject,tex,label} of targets){
            const copy=ProceduralTextureProvider.createFromTexture(tex);
            if(copy.getWidth()!==width||copy.getHeight()!==height)throw Error("Ink target changed");
            const color=new Uint8Array(width*height*4),result=new Uint8Array(width*height);
            copy.control.getPixels(0,0,width,height,color);
            for(let i=0;i<result.length;i++)result[i]=color[i*4+1];
            for(let i=0;i<result.length;i+=480)
                print("[PolySpecs] Ink "+label+" "+i+" "+Base64.encode(result.slice(i,i+480)));
            cameraObject.destroy();
        }
        next(s,submit,entries);
    };
})(polyExtension.beforeTick);
