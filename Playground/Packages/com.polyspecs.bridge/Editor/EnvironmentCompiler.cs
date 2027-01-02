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
        internal bool UsesGraphics {get;private set;}
        internal bool UsesRecorders {get;private set;}
        internal bool UsesSampling {get;private set;}
        internal bool IncludeGizmos;
        internal bool UsesDrawing {get;private set;}
        internal bool UsesDevice {get;private set;}
        internal bool UsesLOD {get;private set;}
        internal readonly HashSet<string> ApplicationProperties=new HashSet<string>();
        internal readonly SortedSet<string> HostQualityOptions=new SortedSet<string>(StringComparer.Ordinal);
        // Keep script-visible graphics state, and tell the author exactly
        // which requests cannot reconfigure the device's render pipeline.
        void ReviewHostSetting(string type,string name)
        {
            if(!name.StartsWith("set_",StringComparison.Ordinal))return;
            switch(name.Substring(4)){
                case "vSyncCount":case "maxQueuedFrames":case "disableSwapChainPreTransform":
                case "asyncUploadTimeSlice":case "asyncUploadBufferSize":case "asyncUploadPersistentBuffer":
                case "antiAliasing":case "anisotropicFiltering":case "softParticles":case "softVegetation":
                case "realtimeGICPUUsage":case "realtimeReflectionProbes":case "shadowmaskMode":
                case "shadowResolution":case "shadowProjection":case "shadowNearPlaneOffset":
                case "shadowCascade2Split":case "shadowCascade4Split":case "cascadeBorder":
                case "shadowDepthBias":case "shadowNormalBias":case "shadowCascadeCount":
                case "mainLightShadowmapResolution":case "additionalLightsShadowmapResolution":
                case "cascade2Split":case "cascade3Split":case "cascade4Split":
                case "supportsCameraDepthTexture":case "supportsCameraOpaqueTexture":case "useSRPBatcher":
                case "useScriptableRenderPipelineBatching":
                case "realtimeDirectRectangularAreaLights":case "logWhenShaderIsCompiled":
                case "cameraRelativeLightCulling":case "cameraRelativeShadowCulling":
                case "lightProbeOutsideHullStrategy":case "disableBuiltinCustomRenderTextureUpdate":case "defaultRenderingLayerMask":
                case "msaaSampleCount":case "supportsHDR":case "hdrColorBufferPrecision":case "upscalingFilter":
                case "fsrOverrideSharpness":case "fsrSharpness":
                case "useAdaptivePerformance":case "conservativeEnclosingSphere":case "numIterationsEnclosingSphere":
                case "colorGradingMode":case "colorGradingLutSize":
                    break;
                default:
                    if(!name.StartsWith("set_streamingMipmaps",StringComparison.Ordinal))return;
                    break;
            }
            HostQualityOptions.Add(type.Substring(type.LastIndexOf('.')+1)+"."+name.Substring(4));
        }
        bool memoryNotice;
        internal void MeshLevelSelection()=>UsesHost=UsesQuality=UsesMeshes=true;
        void HostCall(string type,string name)
        {
            switch(type){
                case "System.Environment":
                    if(name!="GetCommandLineArgs")return;
                    ApplicationProperties.Add("launchArguments");break;
                case "Application":
                    if(name is "add_logMessageReceived" or "add_logMessageReceivedThreaded"){
                        needsLogFrames=true;
                        if(IncludeSourceLocations)needsFrames=needsFrameFiles=true;
                    }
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
                case "Texture":
                    if(!name.Contains("MipmapLimit")&&!name.Contains("anisotropicFiltering")&&!name.Contains("masterTextureLimit"))return;
                    ReviewHostSetting(type,name);
                    UsesQuality=true;break;
                case "Texture2D":case "Texture2DArray":
                    if(name!="get_activeMipmapLimit"&&name!="set_ignoreMipmapLimit")return;
                    UsesQuality=true;break;
                case "Mesh":
                    if(!name.Contains("Lod")&&!name.Contains("_lod"))return;
                    UsesQuality=true;break;
                case "Renderer":
                    if(!name.Contains("MeshLod")&&!name.Contains("meshLodSelectionBias"))return;
                    UsesQuality=true;break;
                case "Rendering.GraphicsSettings":
                    UsesGraphics=true;
                    goto case "QualitySettings";
                case "QualitySettings":case "MipmapLimitDescriptor":case "TextureMipmapLimitGroups":
                case "Rendering.Universal.UniversalRenderPipeline":case "Rendering.Universal.UniversalRenderPipelineAsset":
                    ReviewHostSetting(type,name);
                    UsesQuality=true;break;
                case "Profiling.Profiler":
                    if(name is ("GetAllCategories" or "GetCategoriesCount" or "IsCategoryEnabled" or "SetCategoryEnabled")){
                        UsesRecorders=UsesSampling=UsesInt64=true;
                        break;
                    }
                    if(!memoryNotice&&(name.StartsWith("Get",StringComparison.Ordinal)||name.StartsWith("get_usedHeap",StringComparison.Ordinal))){
                        report.Warn("PS453","Profiler","SPECS has no Unity allocator, Mono heap or graphics driver counters. Memory queries return the player value for an unavailable profiler (zero). Use Lens Studio performance metrics for memory checks.");
                        memoryNotice=true;
                    }
                    break;
                case "Unity.Profiling.ProfilerMarker":
                    if(name=="get_Handle")UsesRecorders=UsesSampling=UsesInt64=true;
                    break;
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
        // Render pipeline packages are optional. Read their public properties
        // without assigning a new active asset or creating renderer instances.
        static void CaptureLightSettings(RenderPipelineAsset asset,JObject row)
        {
            if(!asset||PropertyOrField(asset,"mainLightRenderingMode")==null)return;
            foreach(string key in new[]{"mainLightRenderingMode","additionalLightsRenderingMode","maxAdditionalLightsCount",
                    "supportsSoftShadows","supportsLightCookies","useRenderingLayers","reflectionProbeBlending","reflectionProbeBoxProjection","gpuResidentDrawerMode"}){
                var value=PropertyOrField(asset,key);
                if(value!=null)row[key]=JToken.FromObject(value);
            }
            // Renderer overrides on UniversalAdditionalCameraData index this
            // serialized list, independently of any 2D transparency settings.
            using var settings=new SerializedObject(asset);
            var renderers=settings.FindProperty("m_RendererDataList");
            if(renderers==null||!renderers.isArray||renderers.arraySize==0)return;
            var modes=new JArray();
            for(int i=0;i<renderers.arraySize;i++){
                var renderer=renderers.GetArrayElementAtIndex(i).objectReferenceValue;
                var mode=PropertyOrField(renderer,"renderingMode");
                modes.Add(mode==null?-1:Convert.ToInt32(mode));
            }
            row["renderPaths"]=modes;
            row["defaultRenderer"]=settings.FindProperty("m_DefaultRendererIndex")?.intValue??0;
        }
        // Read every level without changing the quality setting of the open project.
        // Keep the 6.0 package loadable while reading properties introduced
        // in newer Editors. Include this data only when game code reads
        // GraphicsSettings, independently of other quality-level queries.
        static JObject GraphicsProfile()
        {
            var fields=new JObject();
            foreach(string key in new[]{"realtimeDirectRectangularAreaLights","lightsUseLinearIntensity",
                "lightsUseColorTemperature","logWhenShaderIsCompiled","disableBuiltinCustomRenderTextureUpdate",
                "cameraRelativeLightCulling","cameraRelativeShadowCulling","defaultRenderingLayerMask",
                "defaultGateFitMode","lightProbeOutsideHullStrategy","videoShadersIncludeMode"}){
                var property=typeof(GraphicsSettings).GetProperty(key,
                    System.Reflection.BindingFlags.Static|System.Reflection.BindingFlags.Public);
                if(property?.GetValue(null) is object value)
                    fields[key]=value is Enum?new JValue(Convert.ToInt32(value)):JToken.FromObject(value);
            }
            var asset=GraphicsSettings.GetGraphicsSettings();
            if(asset)fields["objectName"]=asset.name;
            return fields;
        }

        JObject QualityProfile()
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
            // The order of the saved group names also indexes each
            // profile's mipmap overrides. Reading SerializedProperty keeps
            // the active Editor tier and all its callbacks untouched.
            var groups=file?.FindProperty("m_TextureMipmapLimitGroupNames");
            int mipCount=groups?.arraySize??0;
            if(mipCount!=0){
                var ids=new JArray();
                for(int g=0;g<mipCount;g++)ids.Add(groups.GetArrayElementAtIndex(g).stringValue);
                document["mipGroups"]=ids;
            }
#if UNITY_6000_7_OR_NEWER
            document["disableSwapChainPreTransform"]=QualitySettings.disableSwapChainPreTransform;
#endif
            if(settings)document["objectName"]=settings.name;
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
                        "supportsHDR","useSRPBatcher","upscalingFilter",
                        "supportsMixedLighting","additionalLightsShadowResolutionTierLow","additionalLightsShadowResolutionTierMedium","additionalLightsShadowResolutionTierHigh",
                        "reflectionProbeAtlas","shEvalMode","supportsTerrainHoles","enableLODCrossFade",
                        "lodCrossFadeDitheringType","opaqueDownsampling","allowPostProcessAlphaOutput","useFastSRGBLinearConversion",
                        "supportScreenSpaceLensFlare","supportDataDrivenLensFlare","lightProbeSystem","probeVolumeMemoryBudget",
                        "probeVolumeBlendingMemoryBudget","supportProbeVolumeGPUStreaming","supportProbeVolumeDiskStreaming","supportProbeVolumeScenarios",
                        "supportProbeVolumeScenarioBlending","probeVolumeSHBands","volumeFrameworkUpdateMode","mainLightShadowmapResolution",
                        "additionalLightsShadowmapResolution","shadowDepthBias","shadowNormalBias","cascade2Split",
                        "cascade3Split","cascade4Split","hdrColorBufferPrecision",
                        "colorGradingMode","colorGradingLutSize","fsrOverrideSharpness","fsrSharpness",
                        "useAdaptivePerformance","conservativeEnclosingSphere","numIterationsEnclosingSphere"}){
                    var value=PropertyOrField(asset,key);
                    if(value is Vector2 v2)row[key]=Format.V(v2);
                    else if(value is Vector3 v3)row[key]=Format.V(v3);
                    else if(value!=null)row[key]=JToken.FromObject(value);
                }
                CaptureLightSettings(asset,row);
                var sorting=RendererSorting(asset);
                if(sorting!=null)row["rendererSorting"]=sorting;
                pipelines.Add(row);indices.Add(asset,index);
                return index;
            }
            document["defaultPipeline"]=Pipeline(GraphicsSettings.defaultRenderPipeline);
            if(scripts.UsesGraphics){
                document["graphics"]=GraphicsProfile();
                // Native order and shared identities, including the default
                // asset when several quality profiles use the same one.
                var configuredAssets=GraphicsSettings.allConfiguredRenderPipelines;
                document["configuredPipelines"]=new JArray(configuredAssets.Select(Pipeline));
            }
            for(int i=0;i<names.Length;i++){
                var item=i<(profiles?.arraySize??0)?profiles.GetArrayElementAtIndex(i):null;
                var record=new JObject{{"pipeline",Pipeline(QualitySettings.GetRenderPipelineAssetAt(i))}};
                foreach(string key in new[]{"vSyncCount","pixelLightCount","shadows","shadowResolution","shadowProjection",
                        "shadowCascades","shadowDistance","shadowNearPlaneOffset","shadowCascade2Split","skinWeights",
                        "globalTextureMipmapLimit","anisotropicFiltering","antiAliasing","softParticles","softVegetation",
                        "realtimeReflectionProbes","lodBias","maximumLODLevel","enableLODCrossFade","particleRaycastBudget",
                        "billboardsFaceCameraPosition","streamingMipmapsActive","streamingMipmapsMemoryBudget",
                    "realtimeGICPUUsage","asyncUploadTimeSlice","asyncUploadBufferSize","asyncUploadPersistentBuffer",
                    "streamingMipmapsRenderersPerFrame","streamingMipmapsMaxLevelReduction","streamingMipmapsAddAllCameras",
                    "streamingMipmapsMaxFileIORequests","meshLodThreshold","resolutionScalingFixedDPIFactor",
                    "shadowCascade4Split","shadowmaskMode","useLegacyDetailDistribution","terrainQualityOverrides",
                    "terrainPixelError","terrainDetailDensityScale","terrainBasemapDistance","terrainDetailDistance",
                    "terrainTreeDistance","terrainBillboardStart","terrainFadeLength","terrainMaxTrees"}){
                    var value=item?.FindPropertyRelative(key=="anisotropicFiltering"?"anisotropicTextures":key);
                    if(value==null)continue;
                    switch(value.propertyType){
                        case SerializedPropertyType.Boolean:record[key]=value.boolValue;break;
                        case SerializedPropertyType.Integer:case SerializedPropertyType.Enum:record[key]=value.intValue;break;
                        case SerializedPropertyType.Float:record[key]=value.floatValue;break;
                        case SerializedPropertyType.Vector3:record[key]=Format.V(value.vector3Value);break;
                    }
                }
                if(mipCount!=0){
                    var limits=item?.FindPropertyRelative("textureMipmapLimitSettings");
                    var rows=new JArray();
                    for(int g=0;g<mipCount;g++){
                        var group=g<(limits?.arraySize??0)?limits.GetArrayElementAtIndex(g):null;
                        int mode=group?.FindPropertyRelative("limitBiasMode")?.intValue??0;
                        int bias=group?.FindPropertyRelative("limitBias")?.intValue??0;
                        rows.Add(new JArray(mode,bias));
                    }
                    record["mipLimits"]=rows;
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
            if(scripts.UsesRecorders||options.profileFrames)p["recorders"]=true;
            if(scripts.UsesQuality||data["lodGroups"]!=null)p["quality"]=QualityProfile();
            if(scripts.HostQualityOptions.Count>0)
                Report.Warn("PS489","Graphics settings","Scripts can read back these changes, but Lens Studio controls the hardware or pass configuration: "+string.Join(", ",scripts.HostQualityOptions)+".");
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
