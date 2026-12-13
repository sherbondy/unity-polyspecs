function polyExtension(){}
// Generated validation camera, no passthrough or real scene image access.

polyExtension.beforeTick=(function(){
    let camera,texture,pending=false,parts=[],offset=0,phase=0,after=90;
    const charts=['nested','visible','moved'];
    return function(s,send,entries){
        if(!s.native||phase>=charts.length||s.time.frameCount<4)return;
        if(!texture){
            const node=s.find("Main Camera");
            const obj=global.PolySpecs.object(node.id);
            const view=global.scene.createSceneObject("Canvas mask validation camera");
            view.setParent(obj);
            view.getTransform().setLocalPosition(new vec3(0,0,0));
            view.getTransform().setLocalRotation(quat.quatIdentity());
            texture=global.scene.createRenderTargetTexture();
            texture.control.outputResolution=RenderTargetProvider.OutputResolution.Custom;
            texture.control.resolution=new vec2(768,576);
            texture.control.clearColorOption=ClearColorOption.CustomColor;
            texture.control.clearColor=new vec4(.035,.06,.105,1);
            camera=view.createComponent('Component.Camera');
            camera.type=Camera.Type.Perspective;
            camera.devicePropertyUsage=Camera.DeviceProperty.None;
            camera.renderLayer=script.getSceneObject().getComponent('Component.Camera').renderLayer;
            camera.near=.1;camera.far=800;camera.fov=2*Math.atan(.18);camera.aspect=4/3;
            camera.clearColor=texture.control.clearColor;
            camera.renderOrder=-40;
            camera.renderTarget=texture;
            const stencil=Camera.createDepthStencilRenderTarget();
            stencil.stencilClearOption=StencilClearOption.CustomValue;
            stencil.clearStencilValue=0;
            camera.depthStencilRenderTarget=stencil;

        }
        if(s.time.frameCount===36){
            const west=s.find('West'),east=s.find('East'),inset=s.find('Inset');
            if(west.ui.mask.bit!==128||east.ui.mask.bit!==128||inset.ui.mask.bit!==64||
                s.find('Green').ui.stencil!==192||s.find('Red').ui.stencil!==128||
                !(west.ui.mask.close<s.find('Middle').ui.mask.open))throw Error('Mask order');
            for(const name of ['Badge label','Viewport label']){
                const e=entries[s.find(name).id],text=e.text;
                if(!text.customMaterial||!text.customMaterial.mainPass.stencilState.enabled)throw Error('Glyph stencil '+name);
            }
            print('[PolySpecs] Nested, sibling and text stencil state PASS');
        }
        if(s.time.frameCount>=after&&!pending){
            pending=true;
            const snap=ProceduralTextureProvider.createFromTexture(texture);
            Base64.encodeTextureAsync(snap,data=>{
                for(let i=0;i<data.length;i+=800)parts.push(data.slice(i,i+800));
            },()=>{throw Error('Surface camera encoding')},CompressionQuality.HighQuality,EncodingType.Png);
        }
        if(parts.length){
            for(let i=0;i<5&&offset<parts.length;i++,offset++)
                print('[MaskChart] '+phase+' '+offset+' '+parts[offset]);
            if(offset===parts.length){
                parts=[];offset=0;pending=false;
                phase++;after=s.time.frameCount+10;
                if(phase===charts.length){
                    camera.enabled=false;
                    print('[PolySpecs] Three mask captures PASS');
                }else{
                    const west=s.find('West'),east=s.find('East'),inset=s.find('Inset'),green=s.find('Green');
                    const direct=phase===1;
                    west.ui.mask.component.$enabled=west.visible=green.visible=!direct;
                    inset.ui.mask.show=direct;
                    east.ui.fill=direct?.625:.25;
                    s.find('Viewport label').ui.maskable=s.find('Badge label').ui.maskable=!direct;
                    if(!direct){
                        s.detach(inset,west,false);s.reorder(inset,Infinity);
                        west.q={x:0,y:0,z:-.21643961394,w:.9762960071};
                        s.find('Viewport').ui.mask.padding=[12,2,0,0];
                    }
                }
            }
        }
    };
})();
