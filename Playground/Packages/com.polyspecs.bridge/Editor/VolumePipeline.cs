using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesVolumeStack { get; private set; }
        internal bool UsesVolumeColor { get; private set; }
        internal bool UsesCameraData { get; private set; }
        internal void RequireVolumeStack(bool color=false)
        {
            UsesVolumeStack=UsesCameraData=true;
            UsesVolumeColor|=color;
        }
        internal static bool PipelineType(Type t,string name)
        {
            for(;t!=null;t=t.BaseType)
                if(t.FullName=="UnityEngine.Rendering."+name)return true;
            return false;
        }
        internal static bool PipelineAsset(Type t)=>PipelineType(t,"VolumeProfile")||PipelineType(t,"VolumeComponent");

        // Keep only reachable application classes. Unity's built-in defaults
        // still come from the installed render pipeline. Run user constructors
        // in the translated player, never while scanning project assemblies.
        internal readonly JObject VolumePrograms=new JObject();
        internal readonly JObject ParameterPrograms=new JObject();
        static bool PipelinePackage(Type t)=>ModuleName(t.Assembly) is
            "Unity.RenderPipelines.Universal.Runtime" or "Unity.RenderPipelines.Core.Runtime" or
            "Unity.RenderPipelines.HighDefinition.Runtime";
        static bool VolumeCandidate(Type t)=>t!=null&&!t.IsAbstract&&!t.ContainsGenericParameters&&
            !t.IsArray&&!t.IsPointer&&!t.IsByRef&&!t.IsValueType&&!t.IsInterface;
        internal bool RequireVolumeProgram(Type t)
        {
            if(!VolumeCandidate(t)||PipelinePackage(t)||!PipelineType(t,"VolumeComponent"))return false;
            t=PlayerType(t);
            var key=TypeKey(t);
            if(VolumePrograms[key]!=null)return true;
            RequireVolumeStack();
            // The profile getter and manager create independent working copies
            // even in applications which never call Object.Instantiate directly.
            copies=true;
            var schema=new JObject{{"$keys",new JArray()},{"$paths",new JArray()}};
            VolumePrograms[key]=schema;
            Register(t);
            var path=new List<string>();
            VolumePaths(t,path,(JArray)schema["$paths"],new HashSet<Type>());
            foreach(var m in t.GetMethods(Instance)){
                if(m.Name!="Override"||!m.IsVirtual||m.IsAbstract||!ScriptBody(m.DeclaringType)||
                    m.GetBaseDefinition().DeclaringType.FullName!="UnityEngine.Rendering.VolumeComponent")continue;
                schema["$override"]=Id(m);
            }
            return true;
        }
        void VolumePaths(Type t,List<string> path,JArray result,HashSet<Type> parents)
        {
            if(path.Count>24||result.Count>2048||!parents.Add(t))
                throw new NotSupportedException("Recursive or excessive volume parameter layout on "+TypeKey(t)+".");
            foreach(var f in t.GetFields(Instance).OrderBy(f=>f.MetadataToken)){
                var field=f.FieldType;
                if(field.IsArray||!field.IsClass)continue;
                path.Add(f.Name);
                if(PipelineType(field,"VolumeParameter")){
                    if(PipelineType(field,"ObjectParameter`1")||field.IsGenericType&&
                       field.GetGenericTypeDefinition().FullName=="UnityEngine.Rendering.ObjectParameter`1")
                        throw new NotSupportedException("ObjectParameter nested overrides require a parameter object layout.");
                    result.Add(new JArray(path));
                    if(!field.IsAbstract)RegisterParameter(field);
                }
                else if(!typeof(UnityEngine.Object).IsAssignableFrom(field)&&!typeof(Delegate).IsAssignableFrom(field)&&
                    field!=typeof(string)&&ScriptBody(field)){
                    if(field.IsSerializable)Serialized(field);
                    VolumePaths(field,path,result,parents);
                }
                path.RemoveAt(path.Count-1);
            }
            parents.Remove(t);
        }
        void RegisterParameter(Type t)
        {
            t=PlayerType(t);
            var key=TypeKey(t);
            if(ParameterPrograms[key]!=null)return;
            var meta=new JObject();
            ParameterPrograms[key]=meta;
            var boundary=t;
            while(boundary!=null&&!PipelinePackage(boundary))boundary=boundary.BaseType;
            if(boundary==null)throw new NotSupportedException("No VolumeParameter base for "+key+".");
            meta["base"]=TypeKey(boundary);
            if(t!=boundary){
                if(!ScriptBody(t))IncludeImplementation(t);
                Observe(t);
                foreach(var m in t.GetMethods(Instance)){
                    if(!m.IsVirtual||m.IsAbstract||!ScriptBody(m.DeclaringType)||
                       !PipelineType(m.GetBaseDefinition().DeclaringType,"VolumeParameter"))continue;
                    if(m.Name is "Interp" or "OnEnable" or "OnDisable" or "Release" or "SetValue" or
                        "get_value" or "set_value" or "get_overrideState" or "set_overrideState")
                        meta[m.Name]=Id(m);
                }
            }
            if(types["$data"]==null)types["$data"]=new JObject();
            if(types["$data"][key]==null)types["$data"][key]=new JObject();
            CopyShape(t,(JObject)types["$data"][key]);
        }
        void VolumeCall(Type t,string type,string name)
        {
            if(type=="Rendering.TextureCurve"){
                RequireVolumeStack();
                UsesCurves=true;
                if(name=="GetTexture")UsesPixels=true;
                return;
            }
            if(type==UniversalPrefix+"UniversalAdditionalCameraData"||type==UniversalPrefix+"CameraExtensions")
            {
                UsesCameraData=true;
                if(name=="set_renderPostProcessing")RequireVolumeStack(true);
                else if(name.Contains("Volume")||name.Contains("volume"))RequireVolumeStack();
                return;
            }
            if(type=="Rendering.Volume"||type=="Rendering.VolumeProfile"||
               type=="Rendering.VolumeStack"||type=="Rendering.VolumeManager"||
               type.StartsWith("Rendering.",StringComparison.Ordinal)&&
               (PipelineType(t,"VolumeComponent")||PipelineType(t,"VolumeParameter")))RequireVolumeStack();
        }
    }

    internal sealed partial class SceneCompiler
    {
        readonly HashSet<string> volumeNotices=new HashSet<string>(StringComparer.Ordinal);
        readonly HashSet<Type> requestedOverrides=new HashSet<Type>();

        bool CaptureVolume(Behaviour component,JObject node,string path)
        {
            if(component.GetType().FullName!="UnityEngine.Rendering.Volume")return CaptureImageEffects(component,node,path);
            if(!Standalone)return true;
            scripts.RequireVolumeStack();
            var item=new JObject{{"isGlobal",ReadMember(component,"isGlobal",true)},
                {"priority",ReadMember(component,"priority",0f)},{"weight",ReadMember(component,"weight",1f)},
                {"blendDistance",ReadMember(component,"blendDistance",0f)},{"enabled",component.enabled}};
            if(PropertyOrField(component,"sharedProfile") is ScriptableObject profile&&profile)
                item["profile"]=ScriptableReference(profile,path+".sharedProfile");
            node["postVolumes"]??=new JArray();
            ((JArray)node["postVolumes"]).Add(item);
            return true;
        }

        // Preserve the profile asset and each referenced component separately.
        // Cloning a profile with Instantiate is shallow. Volume.profile makes
        // independent component copies when first accessed.
        bool CaptureVolumeAsset(ScriptableObject asset,JObject fields,string path)
        {
            var type=asset.GetType();
            if(!ScriptCompiler.PipelineAsset(type))return false;
            scripts.RequireVolumeStack();
            if(ScriptCompiler.PipelineType(type,"VolumeProfile"))
            {
                var list=new JArray();
                if(PropertyOrField(asset,"components") is IEnumerable overrides)
                    foreach(var value in overrides)
                        if(value is ScriptableObject item&&item)list.Add(ScriptableReference(item,path+"."+item.GetType().Name));
                fields["components"]=list;
            }
            else
            {
                if(scripts.RequireVolumeProgram(type)){
                    fields.Merge(CaptureFields(asset,typeof(ScriptableObject),path));
                    return true;
                }
                requestedOverrides.Add(type);
                CheckVolumeOutput(asset,path);
                CaptureParameters(asset,fields,path,false);
            }
            return true;
        }

        static bool HighDefinitionComponent(Type type)=>
            type.Assembly.GetName().Name=="Unity.RenderPipelines.HighDefinition.Runtime"&&
            type.Namespace=="UnityEngine.Rendering.HighDefinition"&&
            ScriptCompiler.PipelineType(type,"VolumeComponent");

        void CheckVolumeOutput(ScriptableObject component,string path)
        {
            var type=component.GetType();
            if(!ReadMember(component,"active",true))return;
            if(HighDefinitionComponent(type))
            {
                if(volumeNotices.Add(type.FullName))
                    report.Warn("PS447",path,"HDRP "+type.Name+" retains its volume data. The Lens does not run the HDRP image effect, lighting pass or quality settings.");
                return;
            }
            if(type.Assembly.GetName().Name!="Unity.RenderPipelines.Universal.Runtime")return;
            var name=type.Name;
            if(name!="MotionBlur"&&name!="DepthOfField"&&name!="ScreenSpaceLensFlare"&&
                name!="FilmGrain"&&name!="Bloom")return;
            if(type.GetMethod("IsActive",Type.EmptyTypes)?.Invoke(component,null) is not true||
               !volumeNotices.Add(type.FullName))return;
            if(name=="Bloom")
                report.Warn("PS448",path,"Bloom uses a single neighborhood filter. Check halo width and scatter. Multi-resolution filtering, lens dirt and streaks are unavailable.");
            else if(name=="FilmGrain")
                report.Warn("PS448",path,"Film grain uses animated noise. An authored grain texture or URP noise preset cannot be reproduced exactly.");
            else report.Warn("PS447",path,name+" can be queried and blended. The Lens camera does not draw this effect.");
        }

        void CaptureParameters(ScriptableObject component,JObject fields,string path,bool prototype)
        {
            var type=component.GetType();
            fields["active"]=ReadMember(component,"active",true)?1:0;
            var keys=new JArray();
            // VolumeComponent.FindParameters includes non-public parameters
            // and orders the resulting list by declaration token. HDRP exposes
            // several of these through properties on the component.
            const BindingFlags flags=BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic;
            foreach(var f in type.GetFields(flags).OrderBy(f=>f.MetadataToken))
            {
                if(!ScriptCompiler.PipelineType(f.FieldType,"VolumeParameter"))continue;
                var parameter=f.GetValue(component);
                if(parameter==null)continue;
                var kind=parameter.GetType();
                var value=PropertyOrField(parameter,"value");
                var active=ReadMember(parameter,"overrideState",false);
                var row=new JObject{{"$type",TypeKey(kind)},{"overrideState",active?1:0}};
                if(value is UnityEngine.Object unityObject&&!unityObject)value=null;
                if(value?.GetType().FullName=="UnityEngine.Rendering.TextureCurve")
                    row["value"]=CaptureTextureCurve(value,path+"."+f.Name);
                else if(value!=null&&!VolumeValue(value.GetType()))
                {
                    if(active&&volumeNotices.Add(kind.FullName))
                        report.Warn("PS443",path+"."+f.Name,"Cannot reproduce the "+kind.Name+" value. Check this override separately.");
                    row["value"]=JValue.CreateNull();
                }
                else row["value"]=Value(value,path+"."+f.Name,0);
                foreach(string key in new[]{"min","max","hdr","showAlpha","showEyeDropper","dimension"})
                {
                    var field=PropertyOrField(parameter,key);
                    if(field!=null)row[key]=Value(field,path+"."+f.Name+"."+key,0);
                }
                fields[f.Name]=row;
                keys.Add(f.Name);
            }
            if(prototype)fields["$keys"]=keys;
        }
        // TextureCurve stores authoring keys and its looping interval in
        // serialized fields. Preserve keys for runtime edits and evaluation.
        JObject CaptureTextureCurve(object value,string path)
        {
            const BindingFlags flags=BindingFlags.Instance|BindingFlags.NonPublic|BindingFlags.Public;
            object Read(string name)=>value.GetType().GetField(name,flags)?.GetValue(value);
            if(!(Read("m_Curve") is AnimationCurve curve)||!(Read("m_Loop") is bool loop)||
                !(Read("m_ZeroValue") is float zero)||!(Read("m_Range") is float range))
            {
                report.Error("PS444",path,"Check the render pipeline package. Unable to read the serialized TextureCurve keys.");
                return null;
            }
            data["curves"]=true;
            return new JObject{{"$type","Rendering.TextureCurve"},{"curve",CurveData.Curve(curve)},
                {"loop",loop},{"zero",zero},{"range",range},{"length",curve.length}};
        }

        static bool VolumeValue(Type t)=>t.IsEnum||t.IsPrimitive||t==typeof(string)||t==typeof(Color)||
            t==typeof(Vector2)||t==typeof(Vector3)||t==typeof(Vector4)||t==typeof(LayerMask)||
#if UNITY_6000_7_OR_NEWER
            t==typeof(RenderingLayerMask)||
#endif
            typeof(Texture2D).IsAssignableFrom(t)||typeof(RenderTexture).IsAssignableFrom(t);

        static object PipelineSettings(RenderPipelineAsset pipeline,string name)
        {
            if(!pipeline)return null;
            var type=pipeline.GetType().Assembly.GetType("UnityEngine.Rendering.Universal."+name);
            if(type==null)return null;
            var read=typeof(GraphicsSettings).GetMethods(BindingFlags.Public|BindingFlags.Static)
                .FirstOrDefault(m=>m.Name=="GetRenderPipelineSettings"&&m.IsGenericMethodDefinition&&m.GetParameters().Length==0);
            return read?.MakeGenericMethod(type).Invoke(null,null);
        }
        ScriptableObject GlobalProfile(RenderPipelineAsset pipeline)
        {
            var settings=PipelineSettings(pipeline,"URPDefaultVolumeProfileSettings");
            return PropertyOrField(settings,"volumeProfile") as ScriptableObject;
        }

        bool preparedVolumeProfiles,fixedVolumeExposure;
        JToken defaultVolume,qualityVolume;
        // Discover user code and fields reached only through a renderer's
        // profile while the IL work list is open.
        bool DiscoverVolumeProfiles()
        {
            if(preparedVolumeProfiles)return false;
            var pipeline=GraphicsSettings.currentRenderPipeline;
            var exposure=PipelineSettings(pipeline,"URPExposureSettings");
            fixedVolumeExposure=exposure!=null&&PropertyOrField(exposure,"UseExposure") is true;
            if(fixedVolumeExposure)scripts.RequireVolumeStack();
            if(!scripts.UsesVolumeStack)return false;
            preparedVolumeProfiles=true;
            if(!pipeline)return false;
            var standard=GlobalProfile(pipeline);
            var quality=PropertyOrField(pipeline,"volumeProfile") as ScriptableObject;
            if(standard)defaultVolume=ScriptableReference(standard,"Default volume");
            if(quality)qualityVolume=ScriptableReference(quality,"Quality volume");
            return standard||quality;
        }
        void CompleteVolumes()
        {
            var pipeline=GraphicsSettings.currentRenderPipeline;
            bool fixedExposure=fixedVolumeExposure;
            if(scripts.UsesCameraData)UniversalDefaults();
            if(!scripts.UsesVolumeStack)return;
            var components=new JObject();
            var info=new JObject{{"components",components}};
            if(scripts.VolumePrograms.Count!=0||scripts.ParameterPrograms.Count!=0){
                components.Merge(scripts.VolumePrograms);
                info["parameters"]=scripts.ParameterPrograms;
            }
            data["post"]=info;
            if(fixedExposure){
                info["fixedExposure"]=true;
                report.Warn("PS499","URP Exposure","Forward-lit surfaces use the primary camera exposure. Check secondary views, particles, camera stacks and HDR clipping in Preview.");
            }
            if(imageStack){
                info["classic"]=new JObject{{"profiles",effectProfiles},{"defaults",effectDefaults}};
                info["lutSize"]=32;
            }
            if(defaultVolume!=null)info["global"]=defaultVolume;
            if(qualityVolume!=null)info["quality"]=qualityVolume;
            // The installed player package defines component defaults. Do
            // not run arbitrary project constructors while discovering types.
            foreach(var type in TypeCache.GetTypesDerivedFrom<ScriptableObject>())
                if(type.Namespace=="UnityEngine.Rendering.Universal"&&!type.IsAbstract&&!type.ContainsGenericParameters&&
                    type.Assembly.GetName().Name=="Unity.RenderPipelines.Universal.Runtime"&&
                    ScriptCompiler.PipelineType(type,"VolumeComponent"))requestedOverrides.Add(type);
            foreach(var type in requestedOverrides.OrderBy(t=>t.FullName,StringComparer.Ordinal))
            {
                if(type.Assembly.GetName().Name!="Unity.RenderPipelines.Universal.Runtime"&&
                   type.Assembly.GetName().Name!="Unity.RenderPipelines.Core.Runtime"&&!HighDefinitionComponent(type))
                {
                    report.Error("PS444",type.FullName,"Custom volume components require their own parameter and blending semantics.");
                    continue;
                }
                var prototype=ScriptableObject.CreateInstance(type);
                try
                {
                    var record=new JObject();
                    CaptureParameters(prototype,record,type.Name,true);
                    components[TypeKey(type)]=record;
                }
                finally{UnityEngine.Object.DestroyImmediate(prototype);}
            }
            if(scripts.UsesVolumeColor)
            {
                info["color"]=true;
                if(pipeline&&PropertyOrField(pipeline,"colorGradingLutSize") is int samples)
                    info["lutSize"]=Mathf.Clamp(samples,16,65);
                if(pipeline&&ReadMember(pipeline,"supportsHDR",false)&&
                    PropertyOrField(pipeline,"colorGradingMode")?.ToString()=="HighDynamicRange")
                    info["wide"]=true;
                data["linearPasses"]=QualitySettings.activeColorSpace==ColorSpace.Linear;
            }
        }
    }
}
