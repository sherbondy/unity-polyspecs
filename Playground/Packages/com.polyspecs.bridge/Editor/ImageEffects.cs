using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Rendering;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        const string StackNamespace="UnityEngine.Rendering.PostProcessing.";
        const string StackAssembly="Unity.Postprocessing.Runtime";
        readonly Dictionary<ScriptableObject,int> effectIndices=new Dictionary<ScriptableObject,int>();
        readonly JArray effectProfiles=new JArray();
        readonly JObject effectDefaults=new JObject();
        bool imageStack;
        static bool StackType(Type type,string name)=>type.Assembly.GetName().Name==StackAssembly&&type.FullName==StackNamespace+name;

        // The Built-in Render Pipeline stores its camera configuration and
        // profile assets separately from SRP. Only inspect genuine Unity
        // effect types. Never construct custom user effects during export.
        bool CaptureImageEffects(Behaviour behaviour,JObject node,string path)
        {
            var type=behaviour.GetType();
            bool layer=StackType(type,"PostProcessLayer");
            if(!layer&&!StackType(type,"PostProcessVolume"))return false;
            if(!Standalone)return true;
            if(GraphicsSettings.currentRenderPipeline){
                if(volumeNotices.Add(type.FullName))
                    report.Warn("PS447",path,"The active Scriptable Render Pipeline does not use the built-in post-processing stack. Check its renderer features.");
                return true;
            }
            imageStack=true;
            scripts.RequireVolumeStack(layer);
            if(layer){
                var mask=ReadMember(behaviour,"volumeLayer",(LayerMask)0);
                var item=new JObject{{"enabled",behaviour.enabled},{"mask",mask.value}};
                if(PropertyOrField(behaviour,"volumeTrigger") is Transform trigger&&trigger){
                    int id=Id(trigger);
                    if(id!=0)item["trigger"]=id;
                    else report.Warn("PS442",path,"The volume trigger lies outside this export. Only global image effects will contribute.");
                }
                node["imageLayer"]=item;
                var aa=PropertyOrField(behaviour,"antialiasingMode");
                if(aa!=null&&Convert.ToInt32(aa)!=0)
                    report.Warn("PS442",path,"Lens Studio supplies antialiasing. The built-in pipeline's post-process antialiasing pass is unavailable.");
                return true;
            }
            var record=new JObject{{"isGlobal",ReadMember(behaviour,"isGlobal",false)},
                {"priority",ReadMember(behaviour,"priority",0f)},{"weight",ReadMember(behaviour,"weight",1f)},
                {"blendDistance",ReadMember(behaviour,"blendDistance",0f)},{"enabled",behaviour.enabled},{"effects",-1}};
            if(PropertyOrField(behaviour,"sharedProfile") is ScriptableObject profile&&profile){
                if(!effectIndices.TryGetValue(profile,out int index)){
                    effectIndices[profile]=index=effectProfiles.Count;
                    effectProfiles.Add(EffectProfile(profile,path));
                }
                record["effects"]=index;
            }
            node["postVolumes"]??=new JArray();
            ((JArray)node["postVolumes"]).Add(record);
            return true;
        }

        JObject EffectProfile(ScriptableObject profile,string path)
        {
            var result=new JObject();
            if(!StackType(profile.GetType(),"PostProcessProfile")||
               PropertyOrField(profile,"settings") is not IEnumerable list)
                throw new NotSupportedException("Cannot read this Unity post-process profile.");
            if(volumeNotices.Add(StackNamespace))
                report.Warn("PS448",path,"Built-in post-processing uses the saved profile, animated volume transforms and the Lens color pass. Check the image on SPECS. Changes to profile fields in scripts and custom image effects require a separate check.");
            foreach(var entry in list){
                if(entry is not ScriptableObject effect||!effect||!ReadMember(effect,"active",true))continue;
                var type=effect.GetType();
                var name=type.Name;
                string label=path+"."+name;
                if(!StackType(type,name)||name is not ("Bloom" or "ColorGrading" or "Vignette" or
                        "Grain" or "ChromaticAberration" or "LensDistortion")){
                    if(volumeNotices.Add(type.FullName))
                        report.Warn("PS447",label,"The built-in "+name+" pass cannot run in the Lens color pipeline.");
                    continue;
                }
                if(effectDefaults[name]==null){
                    var initial=ScriptableObject.CreateInstance(type);
                    try{effectDefaults[name]=EffectValues(initial,label,true);}
                    finally{UnityEngine.Object.DestroyImmediate(initial);}
                }
                // Evaluating a grading spline fills a mutable cache. Keep
                // the author's profile untouched and re-read it on each build.
                var copy=UnityEngine.Object.Instantiate(effect);
                try{result[name]=EffectValues(copy,label,false);}
                finally{UnityEngine.Object.DestroyImmediate(copy);}
                if(name=="Bloom"&&volumeNotices.Add(type.FullName))
                    report.Warn("PS448",label,"Bloom uses a single neighborhood filter. Check halo width and brightness. Multi-resolution filtering, lens dirt and anamorphic streaks are unavailable.");
                if(name=="Grain"&&volumeNotices.Add(type.FullName))
                    report.Warn("PS448",label,"Grain uses animated noise. Color and pattern size can differ from the camera preview.");
            }
            return result;
        }
        JObject EffectValues(ScriptableObject source,string path,bool defaults)
        {
            var row=new JObject();
            foreach(var field in source.GetType().GetFields(BindingFlags.Instance|BindingFlags.Public)){
                var param=field.GetValue(source);
                if(param==null||param.GetType().Assembly!=source.GetType().Assembly)continue;
                if(!defaults&&!ReadMember(param,"overrideState",false))continue;
                var value=PropertyOrField(param,"value");
                if(value==null||value is UnityEngine.Object obj&&!obj)continue;
                var key=field.Name;
                var label=path+"."+key;
                if(value is float f)row[key]=f;
                else if(value is bool b)row[key]=b;
                else if(value is int||value is Enum)row[key]=Convert.ToInt32(value);
                else if(value is Color c)row[key]=V(c);
                else if(value is Vector2 xy)row[key]=V(xy);
                else if(value is Vector3 xyz)row[key]=V(xyz);
                else if(value is Vector4 xyzw)row[key]=new JArray(xyzw.x,xyzw.y,xyzw.z,xyzw.w);
                else if(StackType(value.GetType(),"Spline")){
                    if(!defaults){
                        // Preserve the player's own sampling, including hue
                        // wrap and the neutral value of an empty curve.
                        value.GetType().GetMethod("Cache",new[]{typeof(int)})?.Invoke(value,new object[]{int.MinValue+1});
                        if(PropertyOrField(value,"cachedData") is not float[] a||a.Length!=128)
                            throw new NotSupportedException("Cannot read the built-in grading curve "+key);
                        row[key]=new JArray(a);
                    }
                }
                else if(!defaults&&key=="ldrLut"&&value is Texture2D lut&&lut.width==1024&&lut.height==32&&!lut.isDataSRGB)
                    row[key]=assets.TextureId(lut);
                else if(!defaults)report.Warn("PS447",label,"The Lens color pass cannot use this "+key+" setting. Use a linear 1024 × 32 LUT for LDR grading.");
                if(!defaults&&((key=="tonemapper"&&(int)row[key]==3)||(key=="gradingMode"&&(int)row[key]==2)||
                    (key=="mode"&&source.GetType().Name=="Vignette"&&(int)row[key]!=0)))
                    report.Warn("PS447",label,"Custom tone mapping, external HDR lookup tables and vignette masks are unavailable in this color pass.");
            }
            return row;
        }
    }
}
