using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesHost {get;private set;}
        internal bool UsesDeepLinks {get;private set;}
        internal bool UsesQuality {get;private set;}
        internal bool UsesRecorders {get;private set;}
        internal bool UsesSampling {get;private set;}
        internal bool IncludeGizmos;
        internal bool UsesDrawing {get;private set;}
        internal bool UsesDevice {get;private set;}
        internal bool UsesLOD {get;private set;}
        internal readonly HashSet<string> ApplicationProperties=new HashSet<string>();
        bool memoryNotice;
        void HostCall(string type,string name)
        {
            switch(type){
                case "System.Environment":
                    if(name!="GetCommandLineArgs")return;
                    ApplicationProperties.Add("launchArguments");break;
                case "Application":
                    if(name=="OpenURL"||name=="get_absoluteURL"||name.EndsWith("_deepLinkActivated",StringComparison.Ordinal))UsesDeepLinks=true;
                    if(name=="get_persistentDataPath"||name=="get_isPlaying"||name=="IsPlaying"||
                        name=="get_isMobilePlatform"||name=="get_isEditor"||name=="get_isFocused"||
                        name=="get_targetFrameRate"||name=="set_targetFrameRate")return;
                    if(name.StartsWith("get_",StringComparison.Ordinal))ApplicationProperties.Add(name.Substring(4));
                    break;
                case "Time":
                    if(!name.EndsWith("AsDouble",StringComparison.Ordinal)&&!name.Contains("apture")&&
                        name!="get_smoothDeltaTime"&&name!="get_renderedFrameCount")return;
                    break;
                case "QualitySettings":case "Rendering.GraphicsSettings":
                case "Rendering.Universal.UniversalRenderPipeline":case "Rendering.Universal.UniversalRenderPipelineAsset":
                    UsesQuality=true;break;
                case "Profiling.Profiler":
                    if(!memoryNotice&&(name.StartsWith("Get",StringComparison.Ordinal)||name.StartsWith("get_usedHeap",StringComparison.Ordinal))){
                        report.Warn("PS453","Profiler","SPECS has no Unity allocator, Mono heap or graphics driver counters. Memory queries return the player value for an unavailable profiler (zero). Use Lens Studio performance metrics for memory checks.");
                        memoryNotice=true;
                    }
                    break;
                case "Unity.Profiling.ProfilerMarker":
                case "Unity.Profiling.ProfilerMarker+AutoScope":break;
                case "Profiling.Sampler":
                case "Profiling.CustomSampler":
                case "Profiling.Recorder":
                case "Unity.Profiling.ProfilerRecorder":
                case "Unity.Profiling.ProfilerRecorderSample":
                case "Unity.Profiling.LowLevel.Unsafe.ProfilerRecorderHandle":
                case "Unity.Profiling.LowLevel.Unsafe.ProfilerRecorderDescription":
                case "Unity.Profiling.ProfilerCategory":
                    UsesRecorders=UsesSampling=UsesInt64=true;break;
                case "FrameTimingManager":UsesSampling=true;break;
                case "Debug":
                    if(name=="DrawRay"||name=="DrawLine"){
                        if(!IncludeGizmos)return;
                        UsesValues=UsesDrawing=true;
                    }
                    else if(name=="Log"||name=="LogWarning"||name=="LogError"||name=="Assert"||name=="LogAssertion")return;
                    break;
                case "Gizmos":
                    UsesValues=true;
                    if(!IncludeGizmos)return;
                    if(name=="DrawMesh"||name=="DrawWireMesh")UsesMeshes=true;
                    UsesDrawing=true;break;
                case "SystemInfo":UsesDevice=true;break;
                case "LOD":case "LODGroup":UsesQuality=UsesLOD=true;break;
                default:return;
            }
            UsesHost=true;
        }
    }

    internal sealed partial class SceneCompiler
    {
        // Read every level without changing the quality setting of the open project.
        static JObject QualityProfile()
        {
            var names=QualitySettings.names;
            var document=new JObject{
                {"names",new JArray(names)},{"index",QualitySettings.GetQualityLevel()},
                {"activeColorSpace",(int)QualitySettings.activeColorSpace},{"desiredColorSpace",(int)QualitySettings.desiredColorSpace},
                {"maxQueuedFrames",QualitySettings.maxQueuedFrames},
                {"sortMode",(int)GraphicsSettings.transparencySortMode},
                {"sortAxis",Format.V(GraphicsSettings.transparencySortAxis)},
                {"batch",GraphicsSettings.useScriptableRenderPipelineBatching}
            };
            var settings=AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/QualitySettings.asset").FirstOrDefault();
            using var file=settings?new SerializedObject(settings):null;
            var profiles=file?.FindProperty("m_QualitySettings");
            var records=new JArray();
            var pipelines=new JArray();
            var indices=new Dictionary<RenderPipelineAsset,int>();
            int Pipeline(RenderPipelineAsset asset)
            {
                if(!asset)return -1;
                if(indices.TryGetValue(asset,out var existing))return existing;
                int index=pipelines.Count;
                var row=new JObject{{"name",asset.name},{"type",Format.TypeKey(asset.GetType())}};
                foreach(string key in new[]{"renderScale","msaaSampleCount","shadowDistance","cascadeBorder",
                        "shadowCascadeCount","supportsMainLightShadows","supportsAdditionalLightShadows","supportsCameraDepthTexture","supportsCameraOpaqueTexture",
                        "supportsHDR","useSRPBatcher","upscalingFilter"}){
                    var value=PropertyOrField(asset,key);
                    if(value!=null)row[key]=JToken.FromObject(value);
                }
                var sorting=RendererSorting(asset);
                if(sorting!=null)row["rendererSorting"]=sorting;
                pipelines.Add(row);indices.Add(asset,index);
                return index;
            }
            document["defaultPipeline"]=Pipeline(GraphicsSettings.defaultRenderPipeline);
            for(int i=0;i<names.Length;i++){
                var item=i<(profiles?.arraySize??0)?profiles.GetArrayElementAtIndex(i):null;
                var record=new JObject{{"pipeline",Pipeline(QualitySettings.GetRenderPipelineAssetAt(i))}};
                foreach(string key in new[]{"vSyncCount","pixelLightCount","shadows","shadowResolution","shadowProjection",
                        "shadowCascades","shadowDistance","shadowNearPlaneOffset","shadowCascade2Split","skinWeights",
                        "globalTextureMipmapLimit","anisotropicFiltering","antiAliasing","softParticles","softVegetation",
                        "realtimeReflectionProbes","lodBias","maximumLODLevel","enableLODCrossFade","particleRaycastBudget",
                        "billboardsFaceCameraPosition","streamingMipmapsActive","streamingMipmapsMemoryBudget"}){
                    var value=item?.FindPropertyRelative(key=="anisotropicFiltering"?"anisotropicTextures":key);
                    if(value==null)continue;
                    switch(value.propertyType){
                        case SerializedPropertyType.Boolean:record[key]=value.boolValue;break;
                        case SerializedPropertyType.Integer:case SerializedPropertyType.Enum:record[key]=value.intValue;break;
                        case SerializedPropertyType.Float:record[key]=value.floatValue;break;
                    }
                }
                records.Add(record);
            }
            // URP writes the global batching switch when it renders. In
            // batch builds that frame may never run. Prefer the active
            // serialized level, then the project's default pipeline.
            int current=QualitySettings.GetQualityLevel();
            int chosen=current>=0&&current<records.Count?(int)records[current]["pipeline"]:-1;
            if(chosen<0)chosen=(int)document["defaultPipeline"];
            if(chosen>=0&&pipelines[chosen]["useSRPBatcher"] is JValue configured)
                document["batch"]=configured.Value<bool>();
            document["levels"]=records;document["pipelines"]=pipelines;
            return document;
        }
        void EnvironmentProfile()
        {
            if(!scripts.UsesHost&&!options.profileFrames&&!options.recordFrameIntervals&&options.frameTestSeconds==0&&!scripts.UsesLOD&&data["lodGroups"]==null)return;
            var p=new JObject();
            data["host"]=p;
            if(scripts.ApplicationProperties.Contains("platform"))
                p["platform"]=(int)(options.playerProfile==PlayerProfile.Mobile?RuntimePlatform.Android:RuntimePlatform.EmbeddedLinuxArm64);
            if(scripts.UsesDeepLinks)data["deepLinks"]=true;
            if(scripts.UsesLOD||data["lodGroups"]!=null){
                data["lodGroups"]=true;
                data["hasDisplay"]=true;
                p["fadeTime"]=LODGroup.crossFadeAnimationDuration;
            }
            if(options.profileFrames)p["measure"]=true;
            if(options.recordFrameIntervals)p["intervals"]=true;
            if(scripts.UsesSampling)p["sampling"]=true;
            if(scripts.UsesRecorders)p["recorders"]=true;
            if(scripts.UsesQuality||data["lodGroups"]!=null)p["quality"]=QualityProfile();
            if(scripts.UsesDevice)p["device"]=true;
            if(scripts.ApplicationProperties.Contains("systemLanguage")){
                if(options.deviceLanguage)p["language"]=true;
                Report.Warn("PS493","Application.systemLanguage",options.deviceLanguage?
                    "Device language is enabled. Snap treats language as user data. Review your Lens permissions and network destinations.":
                    "This Lens returns SystemLanguage.Unknown. Enable Device language in Screen and input to use the local language.");
            }
            if(scripts.UsesDrawing&&options.drawGizmos)data["gizmos"]=true;
            if(scripts.ApplicationProperties.Contains("version"))p["version"]=PlayerSettings.bundleVersion;
            if(scripts.ApplicationProperties.Contains("identifier"))p["identifier"]=options.packageId;
            if(scripts.ApplicationProperties.Contains("launchArguments")){
                var args = new JArray(options.packageId);
                foreach(string arg in options.launchArguments ?? Array.Empty<string>())args.Add(arg ?? "");
                p["arguments"]=args;
            }
            if(scripts.ApplicationProperties.Contains("unityVersion"))p["unityVersion"]=Application.unityVersion;
            if(scripts.ApplicationProperties.Contains("productName"))p["productName"]=PlayerSettings.productName;
            if(scripts.ApplicationProperties.Contains("companyName"))p["companyName"]=PlayerSettings.companyName;
            if(scripts.ApplicationProperties.Contains("buildGUID"))p["buildGUID"]="";
            if(scripts.UsesHost){
                p["runInBackground"]=PlayerSettings.runInBackground;
                p["stack"]=new JArray(Enumerable.Range(0,5).Select(i=>(int)PlayerSettings.GetStackTraceLogType((LogType)i)));
            }
        }
    }
}
