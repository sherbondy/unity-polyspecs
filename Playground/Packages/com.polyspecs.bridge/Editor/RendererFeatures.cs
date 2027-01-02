using System;
using System.Linq;
using System.Collections;
using System.Collections.Generic;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Rendering;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    // Use reflection at the optional URP boundary. Built-in pipeline projects
    // must still load the editor assembly without a render-pipeline package.
    internal sealed partial class SceneCompiler
    {
        readonly HashSet<string> excludedTypes=new HashSet<string>(StringComparer.Ordinal);
        readonly HashSet<string> matchedTypes=new HashSet<string>(StringComparer.Ordinal);
        internal void ConfigureRendererFeatures()
        {
            if(!Standalone)return;
            foreach(var entry in options.excludedRendererFeatures??Array.Empty<string>()){
                var type=entry?.Trim();
                if(!string.IsNullOrEmpty(type))excludedTypes.Add(type);
            }
        }
        internal void CheckRendererFeatures()
        {
            foreach(var type in excludedTypes.OrderBy(x=>x,StringComparer.Ordinal))
                if(!matchedTypes.Contains(type))report.Error("PS191",type,
                    "No renderer feature in this build has that exact type. Copy the full type name from the renderers report or remove this exclusion.");
        }
        readonly Dictionary<object,int> rendererIds=new Dictionary<object,int>();
        readonly Dictionary<object,JObject> occlusionProfiles=new Dictionary<object,JObject>();
        bool CaptureOcclusion(ScriptableObject effect,object renderer,JObject node,string path)
        {
            using var settings=new UnityEditor.SerializedObject(effect);
            var source=settings.FindProperty("m_Settings");
            if(source==null)return false;
            float Scalar(string key,float fallback)=>source.FindPropertyRelative(key)?.floatValue??fallback;
            string Selection(string key){
                var field=source.FindPropertyRelative(key);
                int index=field?.enumValueIndex??-1;
                return index>=0&&index<field.enumNames.Length?field.enumNames[index]:"";
            }
            float intensity=Scalar("Intensity",0),radius=Scalar("Radius",0),falloff=Scalar("Falloff",100);
            if(!(intensity>0&&radius>0&&falloff>0))return false;
            bool blue=Selection("AOMethod")=="BlueNoise";
            var samples=Selection("Samples");
            int taps=samples=="High"?12:samples=="Low"?4:8;
            var profile=new JObject{{"blue",blue},{"intensity",intensity},{"radius",radius},{"falloff",falloff},
                {"direct",Scalar("DirectLightingStrength",.25f)},{"taps",taps},
                {"after",source.FindPropertyRelative("AfterOpaque")?.boolValue??false}};
            node["obscurance"]=profile;
            occlusionProfiles.Add(renderer,profile);
            data["aoSamples"]=Math.Max((int?)data["aoSamples"]??0,taps);
            // Query the installed URP implementation. Newer SSAO passes
            // choose an R2 offset once per frame. Older packages consume
            // two gameplay random samples for each camera render.
            if(blue){
                var utility=effect.GetType().Assembly.GetType("UnityEngine.Rendering.Universal.SSAOUtils");
                var offset=utility?.GetMethod("GetR2Offset",BindingFlags.Static|BindingFlags.Public|BindingFlags.NonPublic,
                    null,Type.EmptyTypes,null);
                if(offset?.ReturnType==typeof(Vector2))profile["r2"]=true;
                else data["sceneRandom"]=true;
            }
            data["linearPasses"]=QualitySettings.activeColorSpace==ColorSpace.Linear;
            return true;
        }
        // A scene can switch URP renderers by index from a script. Export
        // those alternatives while the compiler can still discover feature
        // callbacks and prefabs. Preserve holes and the pipeline default.
        void CaptureRendererCatalog()
        {
            var pipeline=GraphicsSettings.currentRenderPipeline;
            if(!pipeline||pipeline.GetType().FullName!="UnityEngine.Rendering.Universal.UniversalRenderPipelineAsset")
                return;
            var method=pipeline.GetType().GetMethod("GetRenderer",new[]{typeof(int)});
            using(var source=new UnityEditor.SerializedObject(pipeline))
            {
                var list=source.FindProperty("m_RendererDataList");
                int index=source.FindProperty("m_DefaultRendererIndex")?.intValue??0;
                if(method==null||list==null||index<0||index>=list.arraySize){
                    report.Error("PS445",pipeline.name,"Unable to read the renderer list and default index on this URP asset.");
                    return;
                }
                var choices=new JArray();
                var indices=new Dictionary<object,int>();
                for(int i=0;i<list.arraySize;i++)
                {
                    var asset=list.GetArrayElementAtIndex(i).objectReferenceValue;
                    if(!asset){choices.Add(JValue.CreateNull());continue;}
                    var renderer=method.Invoke(pipeline,new object[]{i});
                    if(renderer==null){choices.Add(JValue.CreateNull());continue;}
                    if(!indices.TryGetValue(renderer,out int key))indices[renderer]=key=i;
                    var row=new JObject{{"id",key},{"name",asset.name}};
                    CaptureRendererData(renderer,row,pipeline.name+"/"+asset.name);
                    choices.Add(row);
                }
                if(choices[index].Type==JTokenType.Null)
                    report.Error("PS445",pipeline.name,"Select an available URP renderer as the pipeline default.");
                data["renderers"]=choices;
                data["defaultRenderer"]=index;
            }
        }

        void CaptureRenderer(Camera camera,Behaviour extra,JObject node,string path)
        {
            var pipeline=GraphicsSettings.currentRenderPipeline;
            if(!Standalone||!pipeline||pipeline.GetType().FullName!="UnityEngine.Rendering.Universal.UniversalRenderPipelineAsset")
                return;
            var renderer=PropertyOrField(extra,"scriptableRenderer")??PropertyOrField(pipeline,"scriptableRenderer");
            if(renderer!=null)CaptureRendererData(renderer,node,path);
        }
        void CaptureRendererData(object renderer,JObject node,string path)
        {
            if(renderer.GetType().FullName=="UnityEngine.Rendering.Universal.Renderer2D"){
                node["renderer2D"]=true;
                SortingCatalog();
            }
            if(rendererIds.TryGetValue(renderer,out int id)){
                if(id>=0)node["featureSet"]=id;
                if(occlusionProfiles.TryGetValue(renderer,out var ao))node["obscurance"]=ao.DeepClone();
                return;
            }
            // Read the live list that URP actually instantiated. This also
            // respects per-camera renderer choices and missing feature slots.
            const BindingFlags flags=BindingFlags.Instance|BindingFlags.NonPublic|BindingFlags.Public;
            var property=renderer.GetType().GetProperty("rendererFeatures",flags);
            if(property?.GetValue(renderer) is not IEnumerable list){
                report.Warn("PS191",path,"The active URP renderer does not expose its feature list. Verify custom passes in Preview.");
                return;
            }
            var features=new JArray();
            foreach(var item in list){
                if(item is not ScriptableObject feature||!feature)continue;
                var type=feature.GetType();
                var assembly=ScriptCompiler.ModuleName(type.Assembly);
                bool enabled=ReadMember(feature,"isActive",true);
                var status=type.FullName;
                if(excludedTypes.Contains(status)){
                    if(matchedTypes.Add(status))
                        report.Warn("PS191",path+"/"+feature.name,"Build setting excludes "+status+" on all cameras. Verify the image and any gameplay that uses its passes.");
                    status+=" (excluded by build)";
                }
                else if(!enabled)status+=" (disabled)";
                else if(assembly=="Unity.RenderPipelines.Universal.Runtime"||assembly=="Unity.RenderPipelines.Core.Runtime"){
                    if(type.Name=="FullScreenPassRendererFeature"){
                        try{
                            var pass=ColorFeature(feature,path+"/"+feature.name);
                            if(pass!=null)features.Add(pass);
                            status+=pass==null?" (inactive material)":" (measured color)";
                        }catch(Exception e){
                            report.Error("PS194",path+"/"+feature.name,e.Message);
                            continue;
                        }
                    }else if(type.Name=="RenderObjects"){
                        try{
                            var pass=RenderObjectsPass(feature,path+"/"+feature.name);
                            if(pass!=null)features.Add(pass);
                            status+=pass==null?" (empty layer mask)":" (renderer list)";
                        }catch(NotSupportedException e){
                            report.Error("PS192",path+"/"+feature.name,e.Message);
                            continue;
                        }
                    }else if(type.Name=="ScreenSpaceAmbientOcclusion"&&!occlusionProfiles.ContainsKey(renderer)&&
                        CaptureOcclusion(feature,renderer,node,path))status+=" (depth approximation)";
                    else{
                        status+=" (pipeline effect omitted)";
                        report.Warn("PS191",path,"The Lens does not run the built-in URP feature "+type.Name+". Check the renderer report.");
                    }
                }else{
                    try{
                        JToken reference;
                        inFeature++;
                        try{reference=ScriptableReference(feature,path+"/"+feature.name);}
                        finally{inFeature--;}
                        features.Add((int)reference["$asset"]);
                        status+=" (script)";
                    }catch(NotSupportedException e){
                        report.Error("PS192",path+"/"+feature.name,e.Message);
                        continue;
                    }
                }
                if(!report.rendererFeatures.Contains(status))report.rendererFeatures.Add(status);
            }
            rendererIds.Add(renderer,-1);
            if(features.Count==0)return;
            var sets=(JArray)(data["featureSets"]??(data["featureSets"]=new JArray()));
            node["featureSet"]=rendererIds[renderer]=sets.Count;
            sets.Add(features);
        }
    }

    internal sealed partial class ScriptCompiler
    {
        const string UniversalPrefix="Rendering.Universal.";
        internal bool UsesFeatures {get;private set;}
        internal bool UsesFullScreen {get;private set;}
        internal bool UsesRendererLists {get;private set;}
        internal bool UsesMotionFilters {get;private set;}
        internal bool UsesRenderState {get;private set;}
        internal bool DynamicDepth {get;private set;}
        internal Action IncludeRenderers;
        internal readonly SortedSet<string> MissingPassTextures=new SortedSet<string>(StringComparer.Ordinal);
        internal bool UsesGraphPasses {get;private set;}
        internal bool UsesCullingResults {get;private set;}
#if !UNITY_6000_4_OR_NEWER
        bool? compatibility;
#endif
        internal bool Compatibility
        {
            get {
#if UNITY_6000_4_OR_NEWER
                // URP removed Execute. An absent or migrated settings asset
                // no longer indicates an older compatibility-only pipeline.
                return false;
#else
                if(compatibility.HasValue)return compatibility.Value;
                var pipeline=GraphicsSettings.currentRenderPipeline;
                var type=pipeline?pipeline.GetType().Assembly.GetType("UnityEngine.Rendering.Universal.RenderGraphSettings"):null;
                // URP versions predating this setting use Execute.
                var get=type==null?null:typeof(GraphicsSettings).GetMethods(BindingFlags.Public|BindingFlags.Static)
                    .FirstOrDefault(m=>m.Name=="GetRenderPipelineSettings"&&m.IsGenericMethodDefinition&&m.GetParameters().Length==0);
                var settings=get?.MakeGenericMethod(type).Invoke(null,null);
                compatibility=settings==null||type.GetProperty("enableRenderCompatibilityMode")?.GetValue(settings) is true;
                return compatibility.Value;
#endif
            }
        }
        internal static Type PipelineBase(Type t)
        {
            for(Type b=t?.BaseType;b!=null&&b!=typeof(object);b=b.BaseType)
                if(b.FullName=="UnityEngine.Rendering.Universal.ScriptableRenderPass"||
                   b.FullName=="UnityEngine.Rendering.Universal.ScriptableRendererFeature")return b;
            return null;
        }
        internal void EnableColorPass()=>EnableFeatures();
        void EnableFeatures()
        {
            UsesFeatures=UsesCommands=UsesValues=UsesTargets=PipelineHooks=RenderHooks=true;
        }
        void RendererOverrides(Type type)
        {
            var b=PipelineBase(type);
            if(b==null)return;
            EnableFeatures();
            if(b.Name=="ScriptableRendererFeature"){
                RegisterOverrides(type,b,new[]{"Create","AddRenderPasses","OnCameraPreCull","Dispose"});
                if(Compatibility)RegisterOverrides(type,b,new[]{"SetupRenderPasses"});
                return;
            }
            RegisterOverrides(type,b,new[]{"OnCameraCleanup","FrameCleanup","OnFinishCameraStackRendering"});
            var callback=Compatibility?"Execute":"RecordRenderGraph";
            RegisterOverrides(type,b,Compatibility?new[]{"OnCameraSetup","Configure","Execute"}:new[]{"RecordRenderGraph"});
            var hooks=types[TypeKey(type)];
            if(hooks["$"+callback]==null)
                report.Warn("PS191",type.FullName,"This pass does not override "+callback+" for the active URP mode. Check the renderer in Unity.");
            if(!Compatibility)UsesGraphPasses=true;
        }
        static bool FeatureBinding(string type)
        {
            switch(type){
                case UniversalPrefix+"ScriptableRendererFeature2D":case UniversalPrefix+"ScriptableRenderPass2D":
                case UniversalPrefix+"ScriptableRendererFeature":case UniversalPrefix+"ScriptableRenderer":
                case UniversalPrefix+"ScriptableRenderPass":case UniversalPrefix+"RenderingData":
                case UniversalPrefix+"CameraData":case UniversalPrefix+"RenderingUtils":
                case "Rendering.ScriptableCullingParameters":case "Rendering.CameraProperties":case "Rendering.CullingResults":
                case "Rendering.ShadowSplitData":
                case "Rendering.RenderStateBlock":case "Rendering.StencilState":case "Rendering.DepthState":
                case "Rendering.RasterState":case "Rendering.BlendState":case "Rendering.RenderTargetBlendState":
                case UniversalPrefix+"StencilStateData":
                case "Rendering.SortingLayerRange":case "Rendering.RenderQueueRange":case "Rendering.FilteringSettings":case "Rendering.DrawingSettings":
                case "Rendering.SortingSettings":case "Rendering.RendererList":case "Rendering.RendererListParams":
                case "Rendering.IBaseCommandBuffer":case "Rendering.IRasterCommandBuffer":
                case "Rendering.ComputeCommandBuffer":case "Rendering.IComputeCommandBuffer":case "Rendering.IUnsafeCommandBuffer":
                case "Rendering.CommandBufferHelpers":case "Rendering.UnsafeCommandBuffer":case "Rendering.RasterCommandBuffer":
                case "Rendering.ShaderTagId":case "Rendering.RTHandle":case "Rendering.RTHandles":
                case "Rendering.RTHandleSystem":case "Rendering.RTHandleAllocInfo":case "Rendering.RTHandleProperties":
                case "Rendering.CoreUtils":case "Rendering.Blitter":case "Rendering.TextureXR":
                    return true;
                default:return false;
            }
        }
        static bool GraphBinding(string type)=>type.StartsWith("Rendering.RenderGraphModule.",StringComparison.Ordinal)||
            type==UniversalPrefix+"UniversalRenderer"||type=="Rendering.ContextContainer"||type==UniversalPrefix+"CullContextData"||type==UniversalPrefix+"UniversalResourceData"||
            type==UniversalPrefix+"UniversalCameraData"||type==UniversalPrefix+"UniversalRenderingData";
        static bool CallerPath(List<Instruction> il,int index)
        {
            int slot=il[index].height;
            for(int i=index+1;i<il.Count&&i<=index+32&&il[i].height>slot;i++){
                if(il[i].operand is not MethodBase target)continue;
                var parameters=target.GetParameters();
                int p=slot+parameters.Length-il[i].height;
                if(p<0)continue;
                if(p>=parameters.Length)return false;
                return parameters[p].IsDefined(typeof(System.Runtime.CompilerServices.CallerFilePathAttribute),false);
            }
            return false;
        }
        void FeatureCall(Type t,string type,string name,bool ctor)
        {
            if(ctor&&scripts.Contains(t.Assembly)&&PipelineBase(t)!=null)Register(t);
            if(type==UniversalPrefix+"ScriptableRenderPass"&&name=="get_profilingSampler"&&types["$passSampler"]==null){
                var sampler=PlayerType(t.GetProperty("profilingSampler",Instance).PropertyType);
                var initializer=sampler.GetConstructor(new[]{typeof(string)});
                if(initializer==null)throw new NotSupportedException("ProfilingSampler(string) is unavailable.");
                Observe(sampler);
                types["$passSampler"]=Id(initializer);
            }
            if((type==UniversalPrefix+"UniversalAdditionalCameraData"&&name=="SetRenderer")||
               (type==UniversalPrefix+"UniversalRenderPipelineAsset"&&(name=="GetRenderer"||name=="get_scriptableRenderer")))
            {
                var include=IncludeRenderers;
                IncludeRenderers=null;
                include?.Invoke();
                EnableFeatures();
                UsesCameraData=true;
            }
            if(type=="Rendering.RenderPipeline+StandardRequest"||
                type==UniversalPrefix+"UniversalRenderPipeline+SingleCameraRequest"||
                type==UniversalPrefix+"UniversalRenderPipeline"&&name=="RenderSingleCamera"||
                type=="Camera"&&name=="SubmitRenderRequest"||
                type=="Rendering.RenderPipeline"&&(name=="SubmitRenderRequest"||name=="SupportsRenderRequest"))
            {
                EnableFeatures();
                ReviewTargets=true;
                UsesCameraData=true;
            }
            if(type==UniversalPrefix+"UniversalResourceData"&&name.StartsWith("get_",StringComparison.Ordinal)&&
                name!="get_cameraColor"&&name!="get_cameraDepth"&&name!="get_activeColorTexture"&&
                name!="get_activeDepthTexture"&&name!="get_cameraOpaqueTexture"&&name!="get_isActiveTargetBackBuffer")
                MissingPassTextures.Add(name.Substring(4));
            if(type=="Rendering.CullingResults"&&name!="Equals"&&name!="GetHashCode")
            {
                UsesCullingResults=UsesBuffers=UsesResourceIndex=UsesFiles=true;
                if(name=="FillLightAndReflectionProbeIndices")UsesCompute=true;
            }
            if(type=="Rendering.RendererListParams"||type=="Rendering.ScriptableRenderContext"&&
               name is ("DrawRenderers" or "CreateRendererList" or "QueryRendererListStatus" or "PrepareRendererListsAsync")||
               type=="Rendering.RenderGraphModule.RenderGraph"&&name=="CreateRendererList")UsesRendererLists=UsesShaderInfo=true;
            if(type=="Rendering.FilteringSettings"&&(name==".ctor"||name=="set_excludeMotionVectorObjects"||name=="set_forceAllMotionVectorObjects"))
                UsesMotionFilters=true;
            if(type=="Rendering.RenderStateBlock"||type=="Rendering.DepthState")DynamicDepth=true;
            if(type=="Rendering.RenderStateBlock"||type=="Rendering.StencilState"||type=="Rendering.DepthState"||
                type=="Rendering.DrawingSettings"&&name=="set_overrideShader")UsesRenderState=true;
            bool graph=GraphBinding(type);
            if(graph||FeatureBinding(type)||type==UniversalPrefix+"UniversalAdditionalCameraData"&&name=="get_scriptableRenderer"||
               type=="Camera"&&name=="TryGetCullingParameters"||
               type=="Rendering.ScriptableRenderContext"&&name is ("Cull" or "DrawRenderers" or "CreateRendererList" or
                   "PrepareRendererListsAsync" or "QueryRendererListStatus")){
                EnableFeatures();
                if(graph)UsesGraphPasses=true;
                if(graph&&(type=="Rendering.RenderGraphModule.BufferHandle"||
                    type=="Rendering.RenderGraphModule.BufferDesc"||name.Contains("Buffer")))
                    UsesCompute=UsesBuffers=UsesValues=true;
            }
        }
    }
}
