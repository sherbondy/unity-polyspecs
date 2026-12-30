using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // Resolve the author's graphics conventions once. This is the
        // script-visible format, separate from Lens' render attachment.
        static JObject VirtualDisplay()
        {
            // Only the virtual game camera is programmable by a Unity
            // script. Do not expose desktop headset settings to a Lens.
            var d=UnityEngine.XR.XRSettings.isDeviceActive?
                new RenderTextureDescriptor(256,256,RenderTextureFormat.ARGB32,24):
                UnityEngine.XR.XRSettings.eyeTextureDesc;
            return new JObject{
                {"enabled",0},{"isDeviceActive",0},{"showDeviceView",0},{"loadedDeviceName",""},
                {"eyeTextureWidth",0},{"eyeTextureHeight",0},{"eyeTextureResolutionScale",0},
                {"renderViewportScale",0},{"occlusionMaskScale",0},{"useOcclusionMesh",0},
                {"deviceEyeTextureDimension",0},{"gameViewRenderMode",0},{"stereoRenderingMode",0},
                {"eyeTextureDesc",new JObject{{"width",d.width},{"height",d.height},{"depthBufferBits",d.depthBufferBits},
                    {"depthStencilFormat",(int)d.depthStencilFormat},{"graphicsFormat",(int)d.graphicsFormat},
                    {"colorFormat",(int)d.colorFormat},{"dimension",(int)d.dimension},{"msaaSamples",d.msaaSamples},
                    {"volumeDepth",d.volumeDepth},{"sRGB",d.sRGB},{"mipCount",d.mipCount},
                    {"shadowSamplingMode",(int)d.shadowSamplingMode}}}};
        }

        static JObject TargetProfile()
        {
            var formats=new JObject();
            foreach(var mode in new[]{RenderTextureFormat.Default,RenderTextureFormat.ARGB32,RenderTextureFormat.BGRA32,
                RenderTextureFormat.DefaultHDR,RenderTextureFormat.ARGBHalf,RenderTextureFormat.ARGBFloat,
                RenderTextureFormat.R8,RenderTextureFormat.R16,RenderTextureFormat.RFloat,RenderTextureFormat.RHalf,RenderTextureFormat.RGHalf,
                RenderTextureFormat.RGFloat,RenderTextureFormat.RGB565,RenderTextureFormat.ARGB4444,RenderTextureFormat.ARGB2101010}){
                var d=new RenderTextureDescriptor(16,16,mode,0){sRGB=false};
                var plain=(int)d.graphicsFormat;
                d.sRGB=true;
                formats[((int)mode).ToString()]=new JArray((int)d.colorFormat,plain,(int)d.graphicsFormat);
            }
            var depth=new JArray();
            foreach(int bits in new[]{0,1,16,17,24,32}){
                var d=new RenderTextureDescriptor(16,16,RenderTextureFormat.ARGB32,bits);
                depth.Add(new JArray(bits,d.depthBufferBits,(int)d.depthStencilFormat));
            }
            var gpu=GL.GetGPUProjectionMatrix(Matrix4x4.identity,false);
            var target=GL.GetGPUProjectionMatrix(Matrix4x4.identity,true);
            return new JObject{{"formats",formats},{"depth",depth},{"linear",QualitySettings.activeColorSpace==ColorSpace.Linear},
                {"anisotropicFiltering",(int)QualitySettings.anisotropicFiltering},
                {"y",gpu.m11},{"textureY",target.m11},{"z",gpu.m22},{"w",gpu.m23}};
        }
        const string CameraDataType="UnityEngine.Rendering.Universal.UniversalAdditionalCameraData";
        static Behaviour Universal(Camera cam)=>cam.GetComponents<Behaviour>()
            .FirstOrDefault(component=>component&&component.GetType().FullName==CameraDataType);
        bool pixelCameraNotice;
        void CapturePixelCamera(Camera cam,JObject node,string path)
        {
            var p=cam.GetComponents<Behaviour>().FirstOrDefault(x=>x&&
                x.GetType().FullName=="UnityEngine.Rendering.Universal.PixelPerfectCamera");
            if(!p||!Standalone)return;
            var values=new JObject{{"enabled",p.enabled}};
            foreach(var k in new[]{"assetsPPU","refResolutionX","refResolutionY","cropFrame","gridSnapping"})
                values[k]=System.Convert.ToInt32(PropertyOrField(p,k));
            node["pixelCamera"]=values;
            if(!pixelCameraNotice){
                pixelCameraNotice=true;
                report.Warn("PS454",path,"Check the crop, snapping and sprite edges at the panel resolution. Upscaling uses the Lens render surface and filtering can differ from URP.");
            }
        }
        static bool IsOverlay(Camera cam)
        {
            var extra=Universal(cam);
            return extra&&PropertyOrField(extra,"renderType")?.ToString()=="Overlay";
        }
        // URP is optional. Read the installed package without linking its
        // Editor assembly into projects that only use built-in rendering.
        void CaptureCameraOptions(Behaviour extra, JObject item, string path)
        {
            if(!Standalone)return;
            foreach(string name in new[]{"renderShadows","requiresDepthOption","requiresColorOption",
                "volumeLayerMask","renderPostProcessing","antialiasing","antialiasingQuality",
                "stopNaN","dithering","allowXRRendering","allowHDROutput"})
            {
                var value=PropertyOrField(extra,name);
                if(value!=null)item[name]=Value(value,path+"."+name,0);
            }
            if(PropertyOrField(extra,"volumeTrigger") is Transform trigger && trigger)
            {
                var id=Id(trigger);
                if(id!=0)item["trigger"]=id;
                else report.Warn("PS442",path,"The volume trigger is outside this export. The game camera supplies the position.");
            }
            using(var serialized=new UnityEditor.SerializedObject(extra))
            {
                item["mode"]=serialized.FindProperty("m_VolumeFrameworkUpdateModeOption")?.intValue??2;
                item["rendererIndex"]=serialized.FindProperty("m_RendererIndex")?.intValue??-1;
            }
            if(!extra.enabled)item["enabled"]=false;
            if(ReadMember(extra,"renderPostProcessing",false))scripts.RequireVolumeStack(true);
            if((int?)item["antialiasing"]>0 || ReadMember(extra,"dithering",false))
                report.Warn("PS442",path,"The Lens uses its own sampling. URP temporal history, antialiasing and dither passes are unavailable.");
        }

        void UniversalDefaults()
        {
            var pipeline=UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline;
            if(!pipeline||pipeline.GetType().FullName!="UnityEngine.Rendering.Universal.UniversalRenderPipelineAsset")return;
            var settings=new JObject();
            foreach(string name in new[]{"supportsHDR","supportsCameraDepthTexture","supportsCameraOpaqueTexture",
                "volumeFrameworkUpdateMode","supportsMainLightShadows","supportsAdditionalLightShadows"})
            {
                var value=PropertyOrField(pipeline,name);
                if(value!=null)settings[name]=Value(value,"Universal Render Pipeline."+name,0);
            }
            data["urp"]=settings;
        }
        void CaptureCameraStack(Camera cam,JObject node,string path)
        {
            var extra=Universal(cam);
            CaptureRenderer(cam,extra,node,path);
            if(!extra)return;
            var overlay=PropertyOrField(extra,"renderType")?.ToString()=="Overlay";
            var item=new JObject{{"overlay",overlay},{"clearDepth",ReadMember(extra,"clearDepth",true)}};
            node["universal"]=item;
            CaptureCameraOptions(extra,item,path);
            if(overlay)return;
            var layers=new JArray();
            using(var serialized=new UnityEditor.SerializedObject(extra)){
                var stack=serialized.FindProperty("m_Cameras");
                for(int i=0;i<(stack?.arraySize??0);i++){
                    var next=stack.GetArrayElementAtIndex(i).objectReferenceValue as Camera;
                    if(!next)continue;
                    var id=Id(next.transform);
                    if(!IsOverlay(next)||id==0){
                        report.Warn("PS183",path,"Assign an included URP Overlay camera to each stack entry. Skipped "+next.name+".");
                        continue;
                    }
                    layers.Add(id);
                }
            }
            if(layers.Count==0)return;
            item["stack"]=layers;
            if(layers.Count>7)report.Warn("PS183",path,"Keep at most eight active cameras including the base, overlays and texture views.");
            var display=sceneCameras.TryGetValue(cam.gameObject.scene,out var primary)&&primary?primary:cam;
            bool board=!volume&&(options.gameView||display.orthographic||
                display.TryGetComponent<PolyScreen>(out var panel)&&panel.isActiveAndEnabled);
            if(cam.targetTexture==null&&!board)
                report.Warn("PS183",path,"Use Game view on screen, PolyScreen or a color target for camera stacking. The headset controls the spatial view.");
            else report.Warn("PS183",path,"URP overlays reuse the base color target. Use a centered projection. Validate depth, off-axis views and any renderer features separately.");
        }
        void CaptureImagePass(PolyImagePass pass,string path)
        {
            var selected=sceneCameras.TryGetValue(pass.gameObject.scene,out var primary)?primary:camera;
            if(!selected||selected.gameObject!=pass.gameObject||!selected.orthographic||selected.targetTexture||volume){
                report.Error("PS181",path,"Use PolyImagePass on the active orthographic game screen camera without a target or volume.");
                return;
            }
            var shader=pass.shader;
            if(!shader){
                report.Error("PS181",path,"Choose the material shader used by Graphics.Blit.");
                return;
            }
            foreach(var name in new[]{pass.background,pass.overlay}){
                if(string.IsNullOrEmpty(name))continue;
                var index=shader.FindPropertyIndex(name);
                if(index<0||shader.GetPropertyType(index)!=UnityEngine.Rendering.ShaderPropertyType.Texture||
                    shader.GetPropertyTextureDimension(index)!=UnityEngine.Rendering.TextureDimension.Tex2D){
                    report.Error("PS181",path,$"{name} must be a 2D texture on {shader.name}. Use the internal property name.");
                    return;
                }
            }
            data["compositors"]??=new JObject();
            var config=new JObject{{"base",pass.background??""},{"overlay",pass.overlay??""},{"fit",(int)pass.sampling}};
            var prior=data["compositors"][shader.name];
            if(prior!=null&&!JToken.DeepEquals(prior,config)){
                report.Error("PS181",path,"Use the same screen mapping for a shader throughout a multi-scene build.");
                return;
            }
            data["compositors"][shader.name]=config;
        }
        // Native projection and analytic tan(fov/2) can diverge measurably
        // far from the world origin. Capture the camera's ray basis in its
        // own coordinate frame. A runtime change invalidates these samples.
        static JArray RayBasis(Camera camera)
        {
            if(camera.orthographic||camera.stereoEnabled||camera.usePhysicalProperties||
                camera.pixelWidth==0||camera.pixelHeight==0||camera.rect!=new Rect(0,0,1,1))return null;
            var origin=camera.transform.position;
            var orientation=camera.transform.rotation;
            var inverse=Quaternion.Inverse(orientation);
            Vector2 Unit(float x,float y)
            {
                var local=inverse*camera.ViewportPointToRay(new Vector3(x,y,0)).direction;
                return new Vector2(local.x,local.y)/local.z;
            }
            var center=Unit(.5f,.5f);
            var horizontal=Unit(.75f,.5f)-Unit(.25f,.5f);
            var vertical=Unit(.5f,.75f)-Unit(.5f,.25f);
            if(!(horizontal.x>0&&vertical.y>0)||!float.IsFinite(center.sqrMagnitude+
                horizontal.sqrMagnitude+vertical.sqrMagnitude))return null;
            return new JArray(origin.x,origin.y,origin.z,orientation.x,orientation.y,orientation.z,orientation.w,
                camera.fieldOfView,camera.aspect,camera.nearClipPlane,camera.farClipPlane,
                center.x,center.y,horizontal.x,horizontal.y,vertical.x,vertical.y);
        }

        static void CameraSettings(Camera cam,JObject settings)
        {
            if(RayBasis(cam) is JArray basis)settings["rayBasis"]=basis;
            var region=cam.rect;
            if(region!=new Rect(0,0,1,1))settings["rect"]=new JArray(region.x,region.y,region.width,region.height);
            // A target can change at runtime. Retain an explicit author ratio
            // when we can distinguish it from the Editor's automatic value.
            if(cam.pixelRect.height>0&&Mathf.Abs(cam.aspect-cam.pixelRect.width/cam.pixelRect.height)>.0001f)
                settings["fixedAspect"]=true;
            settings["depth"]=cam.depth;
            settings["actualRenderingPath"]=(int)cam.actualRenderingPath;
            if(cam.renderingPath!=RenderingPath.UsePlayerSettings)settings["renderingPath"]=(int)cam.renderingPath;
            settings["clearFlags"]=(int)cam.clearFlags;
            if(cam.targetDisplay!=0)settings["targetDisplay"]=cam.targetDisplay;
            if(cam.forceIntoRenderTexture)settings["forceIntoRenderTexture"]=true;
            if(cam.cameraType!=CameraType.Game)settings["cameraType"]=(int)cam.cameraType;
            if(cam.usePhysicalProperties||cam.focusDistance!=10||cam.iso!=200||cam.shutterSpeed!=.005f||
               cam.aperture!=16||cam.bladeCount!=5||cam.curvature!=new Vector2(2,11)||
               cam.barrelClipping!=.25f||cam.anamorphism!=0){
                settings["focusDistance"]=cam.focusDistance;
                settings["iso"]=cam.iso;
                settings["shutterSpeed"]=cam.shutterSpeed;
                settings["aperture"]=cam.aperture;
                settings["bladeCount"]=cam.bladeCount;
                settings["curvature"]=new JArray(cam.curvature.x,cam.curvature.y);
                settings["barrelClipping"]=cam.barrelClipping;
                settings["anamorphism"]=cam.anamorphism;
            }
            if(cam.usePhysicalProperties||cam.sensorSize!=new Vector2(36,24)||cam.lensShift!=Vector2.zero||
               cam.gateFit!=Camera.GateFitMode.Horizontal||cam.focalLength!=50){
                settings["focalLength"]=cam.focalLength;
                settings["sensorSize"]=new JArray(cam.sensorSize.x,cam.sensorSize.y);
                settings["lensShift"]=new JArray(cam.lensShift.x,cam.lensShift.y);
                settings["gateFit"]=(int)cam.gateFit;
            }
            if(!cam.allowHDR)settings["allowHDR"]=false;
            if(!cam.allowMSAA)settings["allowMSAA"]=false;
            if(cam.allowDynamicResolution)settings["allowDynamicResolution"]=true;
            if(!LegacySceneSettings.Occlusion(cam))settings["useOcclusionCulling"]=false;
            if(cam.TryGetCullingParameters(out var culling))
                settings["cullingOptions"]=(int)culling.cullingOptions;
            if(cam.depthTextureMode!=0)settings["depthTextureMode"]=(int)cam.depthTextureMode;
            if((int)cam.renderingPath!=-1)settings["renderingPath"]=(int)cam.renderingPath;
            if((int)cam.opaqueSortMode!=0)settings["opaqueSortMode"]=(int)cam.opaqueSortMode;
            if(cam.eventMask!=-1)settings["eventMask"]=cam.eventMask;
            if(cam.layerCullSpherical)settings["layerCullSpherical"]=true;
            var distances=cam.layerCullDistances;
            if(distances!=null&&distances.Any(d=>d!=0))settings["layerCullDistances"]=new JArray(distances);
            if((int)cam.stereoTargetEye!=3)settings["stereoTargetEye"]=(int)cam.stereoTargetEye;
            if(cam.stereoSeparation!=.022f)settings["stereoSeparation"]=cam.stereoSeparation;
            if(cam.stereoConvergence!=10)settings["stereoConvergence"]=cam.stereoConvergence;
            if(!cam.useJitteredProjectionMatrixForTransparentRendering)settings["useJitteredProjectionMatrixForTransparentRendering"]=false;
        }
    }
}
