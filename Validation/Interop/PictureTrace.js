function polyExtension(topic,payload){
    if(topic!=='pictures.result')return;
    if(payload!=='23')throw Error('Picture and transition checks '+payload+' expected 23');
    print('[PolySpecs] Sprite swaps, fills and UV controls PASS');
}
// Generated validation camera, no passthrough or real scene image access.

polyExtension.beforeTick=(function(){
    let camera,texture,pending=false,parts=[],offset=0,phase=0,after=90;
    const charts=['sweep','slice','tint'];
    return function(s,send,entries){
        if(!s.native||phase>=charts.length||s.time.frameCount<4)return;
        if(!texture){
            const node=s.find("Main Camera");
            const obj=global.PolySpecs.object(node.id);
            const view=global.scene.createSceneObject("Pictures validation camera");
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
                print('[UGUIChart] '+phase+' '+offset+' '+parts[offset]);
            if(offset===parts.length){
                parts=[];offset=0;pending=false;
                phase++;after=s.time.frameCount+10;
                if(phase===charts.length){
                    camera.enabled=false;
                    print('[PolySpecs] Three graphic captures PASS');
                }else{
                    const panel=s.find('Profile'),border=s.find('Border'),raw=s.find('Raw card');
                    const set=(n,key,value)=>s.call(n.kind,'set_'+key,n.components[n.kind],[value]);
                    if(phase===1){
                        set(panel,'type',0);set(panel,'useSpriteMesh',true);
                        set(border,'type',1);set(border,'fillCenter',false);set(border,'pixelsPerUnitMultiplier',.8);
                        set(raw,'uvRect',{x:.2,y:.1,width:-.2,height:.45});
                        s.call('RectTransform','set_sizeDelta',raw.components.Transform,[{x:42,y:45}]);
                    }else{
                        set(panel,'type',3);set(panel,'fillMethod',3);set(panel,'fillOrigin',1);set(panel,'fillAmount',.3);
                        set(panel,'preserveAspect',false);set(panel,'fillClockwise',true);
                        panel.parts[0].color={r:.8,g:.45,b:1,a:.8};
                        set(border,'overrideSprite',s.visual.sprites.find(x=>x.name==='Badge'));set(border,'type',0);
                        set(raw,'uvRect',{x:0,y:0,width:1,height:1});
                    }
                }
            }
        }
    };
})();
