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
                bool claimed=CaptureVolumeAsset(asset,fields,path)||CapturePlayableAsset(asset,fields,path)||TileAsset(asset,fields,path)||LibraryAsset(asset,fields)||ToolkitAsset(asset,fields,path)||adapters.OfType<IAssetAdapter>().Any(a=>a.CaptureAsset(asset,fields,this,path));
                if(!claimed)
                {
                    var assembly=ScriptCompiler.ModuleName(type.Assembly);
                    var source=UnityEditor.MonoScript.FromScriptableObject(asset);
                    var project=source&&UnityEditor.AssetDatabase.GetAssetPath(source).StartsWith("Assets/",StringComparison.Ordinal);
                    if(!project)scripts.IncludeAssetBody(type);
                    if(!project&&!scripts.Compiles(type)&&assembly.StartsWith("Unity.",StringComparison.Ordinal)||assembly.StartsWith("UnityEngine.",StringComparison.Ordinal)||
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

        // Reflection on the derived type alone excludes private fields
        // inherited from a base. Unity serializes those fields even inside a
        // list of records nested in a ScriptableObject or scene component.
        // Arrays and lists can report IsSerializable even when their
        // element is a runtime-only engine value. Those fields get their
        // contents from the managed initializer, including in nested data.
        static bool RuntimeRayField(Type type)
        {
            while(type.IsArray||type.IsGenericType&&type.GetGenericTypeDefinition()==typeof(List<>))
                type=type.IsArray?type.GetElementType():type.GetGenericArguments()[0];
            return type==typeof(Ray)||type==typeof(Ray2D);
        }

        IEnumerable<FieldInfo> SerializedInstanceFields(Type type,Type boundary=null)
        {
            for(var owner=type;owner!=null&&owner!=boundary&&owner!=typeof(object)&&owner!=typeof(ValueType);owner=owner.BaseType)
                foreach(var field in owner.GetFields(BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance|BindingFlags.DeclaredOnly)){
                    if(field.IsLiteral||field.IsNotSerialized||field.IsInitOnly||ScriptCompiler.DelegateField(field.FieldType))continue;
                    if(RuntimeRayField(field.FieldType))continue;
                    if(field.IsPublic||field.IsDefined(typeof(SerializeField),false)||field.IsDefined(typeof(SerializeReference),false))
                        if(ScriptCompiler.DictionaryField(field)&&scripts.HasPlayerField(field))yield return field;
                }
        }

        JObject CaptureFields(object instance,Type boundary,string path)
        {
            var fields=new JObject();
            using var serialized=instance is UnityEngine.Object obj&&obj?new UnityEditor.SerializedObject(obj):null;
            var graph=new ManagedGraph(serialized);
            foreach(var field in SerializedInstanceFields(instance.GetType(),boundary))
            {
                var at=path+"."+field.Name;
                if(fields.ContainsKey(field.Name)){report.Error("PS203",at,"Duplicate field on a base type.");continue;}
                try{
                    var value=field.GetValue(instance);
                    if(options.preparedAssets!=null&&instance is ScriptableObject asset&&serialized!=null)
                        value=options.preparedAssets.Original(asset,serialized,field.Name,field.FieldType,value);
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
                    // Non-serializable public structs and objects are
                    // ordinary runtime fields. Check Unity's serialized
                    // schema so custom engine records still round trip.
                    if(serialized!=null&&!field.FieldType.IsSerializable&&
                        !typeof(UnityEngine.Object).IsAssignableFrom(field.FieldType)&&
                        !field.IsDefined(typeof(SerializeReference),true)&&serialized.FindProperty(field.Name)==null)continue;
                    fields[field.Name]=Value(value,at,0,instance as UnityEngine.Object,field.Name,graph,
                        field.IsDefined(typeof(SerializeReference),false));
                }
                catch(Exception ex){report.Error("PS202",at,ex.Message);}
            }
            WriteReferences(graph,fields,instance as UnityEngine.Object);
            return fields;
        }
    }
}
