// Sample Lens materials once asynchronous texture decoding and C# Start settle.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,done=false,entered=false,left=false;
    return s=>{
        if(done||++frame<5)return;
        const pass=name=>global.PolySpecs.object(s.find(name).id).getComponent("Component.RenderMeshVisual").mainMaterial.mainPass;
        const check=(ok,label)=>{if(!ok)throw Error("Lit surfaces "+label)};
        const near=(n,value,key)=>check(Math.abs(n-value)<.001,key+' '+n+' vs '+value);
        const a=pass('Material instance'),b=pass('Override block'),c=pass('Transmission'),d=pass('Cutout');
        const probe=s.find('Material checks').scripts[0];
        check(probe.checks===7,'C# '+probe.checks);
        const current=pass('Hot swap');
        if(probe.phase>=4&&probe.phase<11){
            near(current.response.x,.45,'assigned bump');
            near(current.finish.y,.17,'copied gloss');
            entered=true;
        }
        if(probe.phase>=14&&probe.phase<23){
            near(current.response.x,0,'disabled bump');near(current.glow.x,0,'disabled emission');
            near(current.finish.y,.25,'temporary override');
            left=true;
        }
        near(a.finish.y,.17,'instance finish');near(b.finish.y,.65,'block finish');
        near(a.response.x,.65,'instance normal');near(b.response.x,1.25,'block normal');
        near(a.finish.z,.55,'occlusion');near(b.finish.z,1,'shared occlusion');
        near(b.glow.z,.522522,'block emission');near(a.finish.x,1,'metal');
        near(d.response.y,.39,'cutout');near(pass("Emissive").glow.x,2,"glow");
        near(pass("Albedo gloss").finish.w,1,"albedo smoothness");
        const linear=!!script.sceneColor;
        check(!c.depthWrite&&a.depthWrite&&d.depthWrite,'depth writes');
        check(linear?c.blendMode===BlendMode.Disabled&&c.layerTex:c.blendMode===BlendMode.PremultipliedAlphaHardware,'depth blend');
        near(c.baseColor.w,.45,'glass alpha');near(c.finish.y,.82,'glass finish');
        for(const [tex,width] of [[a.normalTex,8],[b.materialParamsTex,12],[a.occlusionTex,14],[b.emissiveTex,16],[d.baseTex,6],[pass("Albedo gloss").baseTex,10]]){
            if(!tex||tex.getWidth()!==width){
                check(s.time.time<6,'texture '+width+' timeout');
                return;
            }
        }
        if(frame<65)return;
        check(entered&&left&&probe.variants===8,'material variants '+probe.variants);
        check(probe.types===5,'typed property slots '+probe.types);
        near(current.response.x,.7,'restored normal');near(current.finish.y,.17,'restored gloss');
        check(current.normalTex.getWidth()===8,'switched texture');
        if(linear)print("[PolySpecs] Linear background sampling PASS");
        print("[PolySpecs] Five material type and property block checks PASS");
        print("[PolySpecs] Shader keywords, late tangents and copied materials PASS");
        done=true;
        print("[PolySpecs] Lit maps, transparent lighting, cutout and overrides PASS");
    };
})();

// Generated validation camera, no passthrough or real scene image access.
const testSurfaces=polyExtension.beforeTick;
polyExtension.beforeTick=(function(){
    let camera,texture,pending=false,parts=[],offset=0,phase=0,after=90;
    const lamps=['Raking light','Point lamp','Spot lamp'];
    return function(s,send,entries){
        testSurfaces(s,send);
        if(!s.native||phase>=lamps.length||s.time.frameCount<4)return;
        if(!texture){
            const node=s.find("Material checks");
            const obj=global.PolySpecs.object(node.id);
            const view=global.scene.createSceneObject("Material checks validation camera");
            view.setParent(obj);
            view.getTransform().setLocalPosition(new vec3(0,0,2));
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
                print('[LitChart] '+phase+' '+offset+' '+parts[offset]);
            if(offset===parts.length){
                parts=[];offset=0;pending=false;
                phase++;after=s.time.frameCount+10;
                if(phase===lamps.length){
                    camera.enabled=false;
                    print('[PolySpecs] Three lighting captures PASS');
                }else{
                    for(let i=0;i<lamps.length;i++)s.find(lamps[i]).light.enabled=i===phase;
                }
            }
        }
    };
})();
