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

        ScriptableObject GlobalProfile(RenderPipelineAsset pipeline)
        {
            if(!pipeline)return null;
            var type=pipeline.GetType().Assembly.GetType("UnityEngine.Rendering.Universal.URPDefaultVolumeProfileSettings");
            if(type==null)return null;
            var read=typeof(GraphicsSettings).GetMethods(BindingFlags.Public|BindingFlags.Static)
                .FirstOrDefault(m=>m.Name=="GetRenderPipelineSettings"&&m.IsGenericMethodDefinition&&m.GetParameters().Length==0);
            var settings=read?.MakeGenericMethod(type).Invoke(null,null);
            return PropertyOrField(settings,"volumeProfile") as ScriptableObject;
        }

        void CompleteVolumes()
        {
            if(scripts.UsesCameraData)UniversalDefaults();
            if(!scripts.UsesVolumeStack)return;
            var pipeline=GraphicsSettings.currentRenderPipeline;
            var components=new JObject();
            var info=new JObject{{"components",components}};
            data["post"]=info;
            if(imageStack){
                info["classic"]=new JObject{{"profiles",effectProfiles},{"defaults",effectDefaults}};
                info["lutSize"]=32;
            }
            if(pipeline)
            {
                var standard=GlobalProfile(pipeline);
                var quality=PropertyOrField(pipeline,"volumeProfile") as ScriptableObject;
                if(standard)info["global"]=ScriptableReference(standard,"Default volume");
                if(quality)info["quality"]=ScriptableReference(quality,"Quality volume");
            }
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
