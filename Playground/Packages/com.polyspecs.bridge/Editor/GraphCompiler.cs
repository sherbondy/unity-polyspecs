using System;
using System.Collections.Generic;
using System.IO;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.VFX;
using static PolySpecs.Editor.Format;
using Object=UnityEngine.Object;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        readonly Dictionary<string,string> graphKeys=new Dictionary<string,string>();

        readonly Dictionary<VisualEffectAsset,string> graphAssets=new Dictionary<VisualEffectAsset,string>();
        readonly Dictionary<VisualEffectAsset,List<VFXExposedProperty>> graphProperties=
            new Dictionary<VisualEffectAsset,List<VFXExposedProperty>>();

        void LinkGraphSystems(string scene)
        {
            // A new VFXSpawnerState is an output buffer. Reading spawnCount
            // before GetSpawnSystemInfo fills it can terminate the Editor.
            if(scripts.UsesVfxStates)GraphServices();
            if(!(data["graphs"] is JObject list))return;
            LinkGraphLiterals(list);
            foreach(var pair in list.Properties()){
                if(!(pair.Value["clip"] is JObject clip))continue;
                if(!scripts.UsesGraphCounters&&!scripts.UsesGraphAwake)clip.Remove("counters");
                else if(!(clip["counters"] is JObject stream))
                    report.Warn("PS515",scene,"No per-system VFX samples for "+pair.Name+". Refresh the effect bake before querying particle or spawn systems.");
                else if(!scripts.UsesGraphCounters){
                    // Awake/alive queries don't need individual bounds and timers.
                    foreach(var run in stream["runs"]){
                        var sample=(JArray)run[1];
                        while(sample.Count>2)sample.RemoveAt(sample.Count-1);
                    }
                    stream.Remove("particles");stream.Remove("spawn");
                }
            }
        }

        void GraphServices()
        {
            if(data["graphs"]!=null)return;
            data["graphs"]=new JObject();
            data["particles"]=data["curves"]=true;
            data["graphTime"]=new JObject{{"step",VFXManager.fixedTimeStep},{"limit",VFXManager.maxDeltaTime}};
        }

        static string PropertyKind(Type type)
        {
            if(type==typeof(float))return "Float";
            if(type==typeof(Color))return "Vector4";
            if(type==typeof(int))return "Int";
            if(type==typeof(uint))return "UInt";
            if(type==typeof(bool))return "Bool";
            if(typeof(Texture).IsAssignableFrom(type))return "Texture";
            return type?.Name??"";
        }

        JObject GraphValues(VisualEffect fx,string path,List<VFXExposedProperty> names)
        {
            var values=new JObject();
            foreach(var p in names){
                string k=p.name;
                object value;
                switch(PropertyKind(p.type)){
                    case "Float":value=fx.GetFloat(k);break;
                    case "Int":value=fx.GetInt(k);break;
                    case "UInt":value=fx.GetUInt(k);break;
                    case "Bool":value=fx.GetBool(k)?1:0;break;
                    case "Vector2":value=fx.GetVector2(k);break;
                    case "Vector3":value=fx.GetVector3(k);break;
                    case "Vector4":value=fx.GetVector4(k);break;
                    case "Texture":value=fx.GetTexture(k);break;
                    case "Matrix4x4":value=fx.GetMatrix4x4(k);break;
                    case "AnimationCurve":value=fx.GetAnimationCurve(k);break;
                    case "Gradient":value=fx.GetGradient(k);break;
                    case "Mesh":value=fx.GetMesh(k);break;
                    case "SkinnedMeshRenderer":value=fx.GetSkinnedMeshRenderer(k);break;
                    case "GraphicsBuffer":value=null;break;
                    default:
                        report.Warn("PS512",path,"No exposed VFX property representation for "+k+" ("+p.type+").");
                        continue;
                }
                values[k]=value==null?JValue.CreateNull():Value(value,path+"."+k,0);
            }
            return values;
        }

        // Graph imports need not expose their resource as a subasset.
        // Look up the importer's existing object without instantiating or
        // unloading the asset. Older editors can omit this API entirely.
        static Object GraphResource(string file,VisualEffectAsset asset)
        {
            foreach(var resource in UnityEditor.AssetDatabase.LoadAllAssetsAtPath(file))
                if(resource&&resource.GetType().FullName=="UnityEditor.VFX.VisualEffectResource")return resource;
            var type=Type.GetType("UnityEditor.VFX.VisualEffectResource, UnityEditor.VFXModule",false);
            var find=type?.GetMethod("GetResourceAtPath",new[]{typeof(string)});
            var owner=type?.GetProperty("asset");
            if(find==null||!find.IsStatic||find.ReturnType!=type||owner?.PropertyType!=typeof(VisualEffectAsset))return null;
            try{
                var imported=find.Invoke(null,new object[]{file}) as Object;
                return imported&&owner.GetValue(imported) as VisualEffectAsset==asset?imported:null;
            }
            catch(System.Reflection.TargetInvocationException){return null;}
        }

        // A graph asset can be shared by components with different
        // overrides. Read the asset defaults on a disabled instance in
        // an isolated scene so ResetOverride never uses another emitter.
        string GraphAsset(VisualEffectAsset asset,string path)
        {
            GraphServices();
            if(!asset)return null;
            if(graphAssets.TryGetValue(asset,out string key))return key;
            key="g"+graphAssets.Count;
            graphAssets.Add(asset,key);
            var props=new List<VFXExposedProperty>();
            asset.GetExposedProperties(props);
            graphProperties.Add(asset,props);
            var properties=new JArray();
            foreach(var p in props){
                var row=new JObject{{"name",p.name},{"type",p.type==null?"":TypeKey(p.type)},{"kind",PropertyKind(p.type)},
                    {"space",(int)asset.GetExposedSpace(p.name)}};
                if(typeof(Texture).IsAssignableFrom(p.type))row["dimension"]=(int)asset.GetTextureDimension(p.name);
                properties.Add(row);
            }
            var events=new List<string>();
            asset.GetEvents(events);
            var meta=new JObject{{"name",asset.name},{"properties",properties},{"events",new JArray(events)}};
            ((JObject)(data["graphAssets"]??(data["graphAssets"]=new JObject())))[key]=meta;
            var file=UnityEditor.AssetDatabase.GetAssetPath(asset);
            // The graph importer owns the resource. Use its serialized
            // schedule instead of assuming every effect uses scaled time.
            if(!string.IsNullOrEmpty(file)){
                var resource=GraphResource(file,asset);
                if(resource){
                    using var settings=new UnityEditor.SerializedObject(resource);
                    var update=settings.FindProperty("m_Infos.m_UpdateMode");
                    var culling=settings.FindProperty("m_Infos.m_CullingFlags");
                    if(update!=null)meta["update"]=update.intValue;
                    if(culling!=null)meta["culling"]=culling.intValue;
                }
            }
            if(meta["update"]==null)report.Warn("PS514",path,"VFX update mode unavailable. Playback uses scaled frame time.");
            var scene=UnityEditor.SceneManagement.EditorSceneManager.NewPreviewScene();
            try{
                var go=new GameObject("VFX reference");
                go.SetActive(false);
                UnityEngine.SceneManagement.SceneManager.MoveGameObjectToScene(go,scene);
                var fx=go.AddComponent<VisualEffect>();
                fx.visualEffectAsset=asset;
                meta["defaults"]=GraphValues(fx,path,props);
                void Names(string id,Action<List<string>> read){
                    var list=new List<string>();
                    read(list);
                    meta[id]=new JArray(list);
                }
                Names("systems",fx.GetSystemNames);
                Names("particles",fx.GetParticleSystemNames);
                Names("output",fx.GetOutputEventNames);
                Names("spawn",fx.GetSpawnSystemNames);
            }finally{UnityEditor.SceneManagement.EditorSceneManager.ClosePreviewScene(scene);}
            return key;
        }

        // A value equal to the default can still be an explicit override.
        // Keep that distinction when scripts change the component's asset.
        static JArray GraphOverrides(VisualEffect fx)
        {
            var names=new JArray();
            using var record=new UnityEditor.SerializedObject(fx);
            var sheet=record.FindProperty("m_PropertySheet");
            if(sheet==null)return null;
            var end=sheet.GetEndProperty();
            for(bool more=sheet.Next(true);more&&!UnityEditor.SerializedProperty.EqualContents(sheet,end);more=sheet.Next(false)){
                var items=sheet.FindPropertyRelative("m_Array");
                if(items==null||!items.isArray)continue;
                for(int i=0;i<items.arraySize;++i){
                    var field=items.GetArrayElementAtIndex(i);
                    var name=field.FindPropertyRelative("m_Name");
                    if(name!=null&&field.FindPropertyRelative("m_Overridden")?.boolValue==true)names.Add(name.stringValue);
                }
            }
            return names;
        }

        JToken GraphReference(VisualEffectAsset asset,string path)=>
            new JObject{{"$graphAsset",GraphAsset(asset,path)}};

        readonly List<(GraphSignature signature,JObject record,string path)> graphSources=
            new List<(GraphSignature,JObject,string)>();
        void LinkGraphLiterals(JObject clips)
        {
            // The closed method set is available only after script linking.
            // Exclude stale cache entries and constants from unreachable code.
            if(!Standalone||scripts.GraphWrites.values.Count==0)return;
            foreach(var source in graphSources){
                var cases=source.signature.Cases(scripts.GraphWrites,out var limited);
                int missing=0;
                foreach(var changes in cases){
                    string key=source.signature.Key(changes);
                    if(graphKeys.ContainsKey(key))continue;
                    if(!VfxBaker.Silent(key)&&(!File.Exists(VfxBaker.Manifest(key))||!File.Exists(VfxBaker.Image(key)))){
                        missing++;
                        continue;
                    }
                    var entry=(JObject)clips[GraphClip(clips,key,source.path)];
                    entry["asset"]=source.record["asset"].DeepClone();
                    entry["initial"]=source.record["initial"].DeepClone();
                    var values=(JObject)source.record["values"].DeepClone();
                    foreach(var edit in changes){
                        object value=edit.value;
                        if(value is bool flag)value=flag?1:0;
                        values[edit.name]=Value(value,source.path+"."+edit.name,0);
                    }
                    entry["values"]=values;
                }
                if(limited||missing>0)
                    report.Warn("PS520",source.path,"Uncaptured visual effect states. "+missing+
                        " literal combinations need a bake."+(limited?" Automatic state search reached its limit.":"")+
                        " Run Bake Visual Effects and author explicit variants for other values.");
            }
        }
        string GraphClip(JObject clips,string key,string path)
        {
            if(!graphKeys.TryGetValue(key,out string index)){
                index="v"+graphKeys.Count;
                graphKeys[key]=index;
                var entry=new JObject();
                clips[index]=entry;
                if(VfxBaker.Silent(key)){
                    entry["silent"]=true;
                    report.Warn("PS154",path,"No visible pixels in this captured effect state. Other captured states can still play. Check emission, color, timing and the active render pipeline.");
                    return index;
                }
                if(File.Exists(VfxBaker.Manifest(key))&&File.Exists(VfxBaker.Image(key))){
                    try{
                        var image=new Texture2D(2,2,TextureFormat.RGBA32,false){name="Effect "+index,wrapMode=TextureWrapMode.Clamp};
                        try{
                            var meta=VfxBaker.ReadFrames(key,out var colorBytes,out var flowBytes);
                            if(!image.LoadImage(colorBytes))throw new IOException("Invalid cache image.");
                            meta["texture"]=assets.TextureId(image);
                            var warning=(bool)meta["edge"]?" Some frames reach the capture boundary.":"";
                            if((bool?)meta["flow"]==true){
                                var field=new Texture2D(2,2,TextureFormat.RGBA32,false,true){name="Refraction "+index,wrapMode=TextureWrapMode.Clamp};
                                try{
                                    if(!field.LoadImage(flowBytes)||field.width!=image.width||field.height!=image.height)
                                        throw new IOException("Invalid refraction cache.");
                                    meta["flow"]=assets.FlowTexture(field);
                                    data["captureLayer"]=(int)meta["bound"];
                                    warning+=" Refraction samples the primary panel through the baked sorting layer. Other cameras and overlapping distortions can differ.";
                                }finally{Object.DestroyImmediate(field);}
                            }
                            entry["clip"]=meta;
                            report.Warn("PS155",path,"Baked planar effect. Timing, view-dependent shading and parameter edits are approximate. Output events require the Unity host."+warning);
                        }finally{Object.DestroyImmediate(image);}
                    }catch(Exception ex){report.Warn("PS154",path,"Could not load the baked graph. "+ex.Message);}
                }
                if(entry["clip"]==null)
                    report.Warn("PS154",path,"No visible frame cache for this graph. Only its controls and properties are available. Bake Visual Effects with the project render pipeline active.");
            }
            return index;
        }
        void Graph(JObject node,VisualEffect fx,string path)
        {
            GraphServices();
            var clips=(JObject)data["graphs"];
            var asset=fx.visualEffectAsset;
            var signature=asset?VfxBaker.Signature(fx):null;
            var index=GraphClip(clips,signature?.Key()??"none",path);
            if(Standalone&&asset&&clips[index] is JObject record&&record["asset"]==null){
                record["asset"]=GraphAsset(asset,path);
                record["initial"]=fx.initialEventName;
                record["values"]=GraphValues(fx,path,graphProperties[asset]);
                graphSources.Add((signature,record,path));
            }
            node["graph"]=new JObject{{"key",index},{"enabled",fx.enabled},{"auto",fx.initialEventName=="OnPlay"||
                    (asset&&!string.IsNullOrEmpty(fx.initialEventName)&&fx.initialEventName!="OnStop")},
                {"initial",fx.initialEventName},{"speed",fx.playRate},{"pause",fx.pause},{"seed",fx.startSeed},
                {"overrides",GraphOverrides(fx)},{"resetSeed",fx.resetSeedOnPlay},{"instancing",fx.allowInstancing},{"release",fx.releaseInstanceWhenDisabled}};
            node["kind"]="VFX.VFXRenderer";
            node["parts"]=new JArray(new JObject{{"color",V(Color.white)},{"transparent",true}});
        }

        bool GraphOutput(Type type,string path)
        {
            for(var t=type;t!=null;t=t.BaseType)if(t.FullName=="UnityEngine.VFX.Utility.VFXOutputEventAbstractHandler"){
                report.Warn("PS156",path,"Graph output events require the Unity host. Skipped "+type.Name+".");
                return true;
            }
            return false;
        }
    }
}
