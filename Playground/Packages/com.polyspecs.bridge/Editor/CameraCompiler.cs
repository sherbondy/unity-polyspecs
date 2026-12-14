using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // Resolve the author's graphics conventions once. This is the
        // script-visible format, separate from Lens' render attachment.
        static JObject TargetProfile()
        {
            var formats=new JObject();
            foreach(var mode in new[]{RenderTextureFormat.Default,RenderTextureFormat.ARGB32,RenderTextureFormat.BGRA32,
                RenderTextureFormat.DefaultHDR,RenderTextureFormat.ARGBHalf,RenderTextureFormat.ARGBFloat,
                RenderTextureFormat.R8,RenderTextureFormat.RFloat,RenderTextureFormat.RHalf,RenderTextureFormat.RGHalf,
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
                {"y",gpu.m11},{"textureY",target.m11},{"z",gpu.m22},{"w",gpu.m23}};
        }
        const string CameraDataType="UnityEngine.Rendering.Universal.UniversalAdditionalCameraData";
        static Behaviour Universal(Camera cam)=>cam.GetComponents<Behaviour>()
            .FirstOrDefault(component=>component&&component.GetType().FullName==CameraDataType);
        static bool IsOverlay(Camera cam)
        {
            var extra=Universal(cam);
            return extra&&PropertyOrField(extra,"renderType")?.ToString()=="Overlay";
        }
        void CaptureCameraStack(Camera cam,JObject node,string path)
        {
            var extra=Universal(cam);
            CaptureRenderer(cam,extra,node,path);
            if(!extra)return;
            var overlay=PropertyOrField(extra,"renderType")?.ToString()=="Overlay";
            var item=new JObject{{"overlay",overlay},{"clearDepth",ReadMember(extra,"clearDepth",true)}};
            node["universal"]=item;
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
            if(cam.targetTexture==null&&(volume||!cam.orthographic))
                report.Warn("PS183",path,"Camera stacking needs an orthographic game screen or an explicit color target. The headset controls the spatial view.");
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
        static void CameraSettings(Camera cam,JObject settings)
        {
            var region=cam.rect;
            if(region!=new Rect(0,0,1,1))settings["rect"]=new JArray(region.x,region.y,region.width,region.height);
            // A target can change at runtime. Retain an explicit author ratio
            // when we can distinguish it from the Editor's automatic value.
            if(cam.pixelRect.height>0&&Mathf.Abs(cam.aspect-cam.pixelRect.width/cam.pixelRect.height)>.0001f)
                settings["fixedAspect"]=true;
            settings["depth"]=cam.depth;
            settings["clearFlags"]=(int)cam.clearFlags;
            if(cam.targetDisplay!=0)settings["targetDisplay"]=cam.targetDisplay;
            if(cam.cameraType!=CameraType.Game)settings["cameraType"]=(int)cam.cameraType;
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
            if(!cam.useOcclusionCulling)settings["useOcclusionCulling"]=false;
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
