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
        readonly Dictionary<object,int> rendererIds=new Dictionary<object,int>();
        void CaptureRenderer(Camera camera,Behaviour extra,JObject node,string path)
        {
            var pipeline=GraphicsSettings.currentRenderPipeline;
            if(!Standalone||!pipeline||pipeline.GetType().FullName!="UnityEngine.Rendering.Universal.UniversalRenderPipelineAsset")
                return;
            var renderer=PropertyOrField(extra,"scriptableRenderer")??PropertyOrField(pipeline,"scriptableRenderer");
            if(renderer==null)return;
            if(rendererIds.TryGetValue(renderer,out int id)){
                if(id>=0)node["featureSet"]=id;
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
                var assembly=type.Assembly.GetName().Name;
                bool enabled=ReadMember(feature,"isActive",true);
                var status=type.FullName;
                if(!enabled)status+=" (disabled)";
                else if(assembly=="Unity.RenderPipelines.Universal.Runtime"||assembly=="Unity.RenderPipelines.Core.Runtime"){
                    status+=" (pipeline effect omitted)";
                    if(type.Name!="ScreenSpaceAmbientOcclusion")
                        report.Warn("PS191",path,"The Lens does not run the built-in URP feature "+type.Name+". Check the renderer report.");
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
        internal bool UsesGraphPasses {get;private set;}
        bool? compatibility;
        internal bool Compatibility
        {
            get {
                if(compatibility.HasValue)return compatibility.Value;
                var pipeline=GraphicsSettings.currentRenderPipeline;
                var type=pipeline?pipeline.GetType().Assembly.GetType("UnityEngine.Rendering.Universal.RenderGraphSettings"):null;
                // URP versions predating this setting use Execute.
                var get=type==null?null:typeof(GraphicsSettings).GetMethods(BindingFlags.Public|BindingFlags.Static)
                    .FirstOrDefault(m=>m.Name=="GetRenderPipelineSettings"&&m.IsGenericMethodDefinition&&m.GetParameters().Length==0);
                var settings=get?.MakeGenericMethod(type).Invoke(null,null);
                compatibility=settings==null||type.GetProperty("enableRenderCompatibilityMode")?.GetValue(settings) is true;
                return compatibility.Value;
            }
        }
        internal static Type PipelineBase(Type t)
        {
            for(Type b=t?.BaseType;b!=null&&b!=typeof(object);b=b.BaseType)
                if(b.FullName=="UnityEngine.Rendering.Universal.ScriptableRenderPass"||
                   b.FullName=="UnityEngine.Rendering.Universal.ScriptableRendererFeature")return b;
            return null;
        }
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
                case UniversalPrefix+"ScriptableRendererFeature":case UniversalPrefix+"ScriptableRenderer":
                case UniversalPrefix+"ScriptableRenderPass":case UniversalPrefix+"RenderingData":
                case UniversalPrefix+"CameraData":case UniversalPrefix+"RenderingUtils":
                case "Rendering.ScriptableCullingParameters":
                case "Rendering.RenderQueueRange":case "Rendering.FilteringSettings":case "Rendering.DrawingSettings":
                case "Rendering.SortingSettings":case "Rendering.RendererList":case "Rendering.RendererListParams":
                case "Rendering.CommandBufferHelpers":case "Rendering.UnsafeCommandBuffer":case "Rendering.RasterCommandBuffer":
                case "Rendering.ShaderTagId":case "Rendering.RTHandle":case "Rendering.RTHandles":
                case "Rendering.CoreUtils":case "Rendering.Blitter":
                case "Rendering.ProfilingSampler":case "Rendering.ProfilingScope":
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
            bool graph=GraphBinding(type);
            if(graph||FeatureBinding(type)||type==UniversalPrefix+"UniversalAdditionalCameraData"&&name=="get_scriptableRenderer"||
               type=="Camera"&&name=="TryGetCullingParameters"||
               type=="Rendering.ScriptableRenderContext"&&(name=="Cull"||name=="DrawRenderers"||name=="CreateRendererList")){
                EnableFeatures();
                if(graph)UsesGraphPasses=true;
            }
        }
    }
}
