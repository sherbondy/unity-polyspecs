using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        readonly Dictionary<ScriptableObject,int> assetIds=new Dictionary<ScriptableObject,int>();
        int assetDepth;
        JToken ScriptableReference(ScriptableObject asset,string path)
        {
            var type=asset.GetType();
            scripts.SceneType(type);
            if(assetIds.TryGetValue(asset,out var index))return new JObject{{"$asset",index}};
            if(assetIds.Count>=4096||assetDepth>=64)
                throw new NotSupportedException("The asset graph exceeds 4,096 assets or 64 nested references.");
            index=assetIds.Count;
            // Reserve before walking fields. Shared references and cycles must
            // resolve to a single object even across different prefab instances.
            assetIds.Add(asset,index);
            var catalog=(JArray)(data["assets"]??(data["assets"]=new JArray()));
            var record=new JObject{{"name",asset.name},{"type",TypeKey(type)}};
            catalog.Add(record);
            assetDepth++;
            try
            {
                var fields=new JObject();
                bool claimed=CapturePlayableAsset(asset,fields,path)||TileAsset(asset,fields,path)||LibraryAsset(asset,fields)||ToolkitAsset(asset,fields,path)||adapters.OfType<IAssetAdapter>().Any(a=>a.CaptureAsset(asset,fields,this,path));
                if(!claimed)
                {
                    var assembly=type.Assembly.GetName().Name;
                    var source=UnityEditor.MonoScript.FromScriptableObject(asset);
                    var project=source&&UnityEditor.AssetDatabase.GetAssetPath(source).StartsWith("Assets/",StringComparison.Ordinal);
                    if(!project&&assembly.StartsWith("Unity.",StringComparison.Ordinal)||assembly.StartsWith("UnityEngine.",StringComparison.Ordinal)||
                       assembly.StartsWith("UnityEditor.",StringComparison.Ordinal)||asset is UnityEngine.Rendering.RenderPipelineAsset)
                        throw new NotSupportedException("No standalone asset adapter for "+type.FullName+".");
                    scripts.Register(type);
                    fields=CaptureFields(asset,typeof(ScriptableObject),path);
                }
                record["fields"]=fields;
                return new JObject{{"$asset",index}};
            }
            finally{assetDepth--;}
        }

        static string CollectionKind(Type type)
        {
            if(!type.IsGenericType)return null;
            var def=type.GetGenericTypeDefinition();
            if(def==typeof(Dictionary<,>))return "Dictionary";
            if(def==typeof(Queue<>))return "Queue";
            if(def==typeof(Stack<>))return "Stack";
            if(def==typeof(HashSet<>))return "HashSet";
            return null;
        }

        JObject CaptureFields(object instance,Type boundary,string path)
        {
            var fields=new JObject();
            for(var owner=instance.GetType();owner!=boundary&&owner!=null;owner=owner.BaseType)
                foreach(var field in owner.GetFields(BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance|BindingFlags.DeclaredOnly))
                {
                    if(field.IsLiteral||field.IsNotSerialized||ScriptCompiler.DelegateField(field.FieldType))continue;
                    // Preserve value initializers and scratch lists for Awake.
                    bool list=typeof(IList).IsAssignableFrom(field.FieldType)||CollectionKind(field.FieldType)!=null;
                    bool serialized=field.IsPublic||field.IsDefined(typeof(SerializeField),true)||
                        field.IsDefined(typeof(SerializeReference),true);
                    if(!serialized&&ScriptCompiler.JobStorage(field.FieldType))continue;
                    // A non-serializable helper struct (for example a knob's
                    // tracked angles) is runtime state. The emitted constructor
                    // and typed field default initialize it, including ref use.
                    if(!serialized&&field.FieldType.IsValueType&&!field.FieldType.IsSerializable&&
                        scripts.Observe(field.FieldType))continue;
                    if((field.IsInitOnly||!serialized)&&!list&&!field.FieldType.IsValueType&&field.FieldType!=typeof(string))continue;
                    var at=path+"."+field.Name;
                    if(fields.ContainsKey(field.Name)){report.Error("PS203",at,"Duplicate field on a base type.");continue;}
                    try{
                        var value=field.GetValue(instance);
                        // Containers in fields are runtime state. Leave default
                        // handles to the translated initializer or Awake. A live
                        // Editor allocation cannot be captured as serialized data.
                        if(ScriptCompiler.NativeStorage(field.FieldType)){
                            var type=field.FieldType;
                            if(type.GetProperty("IsCreated")?.GetValue(value) is true||
                                type.Name.StartsWith("NativeSlice",StringComparison.Ordinal)&&type.GetProperty("Length")?.GetValue(value) is int n&&n>0)
                                throw new NotSupportedException("Allocate native containers in Awake or Start. Initialize them from serialized data.");
                            continue;
                        }
                        fields[field.Name]=Value(value,at,0,instance as UnityEngine.Object,field.Name);
                    }
                    catch(Exception ex){report.Error("PS202",at,ex.Message);}
                }
            return fields;
        }
    }
}
