using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using static PolySpecs.Editor.Format;
using Object = UnityEngine.Object;

namespace PolySpecs.Editor
{
    // Addressables is an optional UPM dependency. Read its public Editor API only
    // when an address or serialized reference is reachable in a standalone scene.
    internal sealed partial class SceneCompiler
    {
        sealed class SupplyEntry
        {
            public string path, address, guid;
            public bool included, local;
            public JObject row;
        }

        readonly Dictionary<string,SupplyEntry> supplyByKey = new Dictionary<string,SupplyEntry>(StringComparer.Ordinal);
        readonly HashSet<string> ambiguousKeys = new HashSet<string>(StringComparer.Ordinal);
        readonly Dictionary<string,SupplyEntry> supplyByPath = new Dictionary<string,SupplyEntry>(StringComparer.Ordinal);
        readonly Dictionary<string,int> dependencyIds = new Dictionary<string,int>(StringComparer.Ordinal);
        JArray addressRows;
        bool triedSettings;

        static object PropertyOf(object obj,string key)
        {
            var prop=obj.GetType().GetProperty(key,BindingFlags.Instance|BindingFlags.Public);
            if(prop==null)throw new NotSupportedException("Update the installed Addressables package. Missing "+key+".");
            return prop.GetValue(obj);
        }
        internal static bool IsAddressReference(Type type)
        {
            for(var t=type;t!=null;t=t.BaseType)
                if(t.FullName=="UnityEngine.AddressableAssets.AssetReference")return true;
            return false;
        }

        void RegisterKey(string key,SupplyEntry record)
        {
            if(string.IsNullOrEmpty(key))return;
            if(supplyByKey.TryGetValue(key,out var previous)&&previous!=record)ambiguousKeys.Add(key);
            else supplyByKey[key]=record;
        }

        void OpenCatalog()
        {
            if(addressRows==null)data["addresses"]=addressRows=new JArray();
            if(triedSettings)return;
            var origin=Type.GetType("UnityEditor.AddressableAssets.AddressableAssetSettingsDefaultObject, Unity.Addressables.Editor");
            var settings=origin?.GetProperty("Settings")?.GetValue(null);
            if(settings==null)
                throw new NotSupportedException("Create Addressables settings and use a local group.");
            triedSettings=true;
            var package=UnityEditor.PackageManager.PackageInfo.FindForAssembly(origin.Assembly);
            if(package!=null)data["addressablesVersion"]=package.version;
            var schemaType=origin.Assembly.GetType("UnityEditor.AddressableAssets.Settings.GroupSchemas.BundledAssetGroupSchema",true);
            foreach(var group in (IEnumerable)PropertyOf(settings,"groups"))
            {
                if(group==null||group is Object obj&&!obj)continue;
                var schema=group.GetType().GetMethod("GetSchema",new[]{typeof(Type)})?.Invoke(group,new object[]{schemaType});
                bool included=schema!=null&&(bool)PropertyOf(schema,"IncludeInBuild");
                bool local=false;
                if(included)
                {
                    var reference=PropertyOf(schema,"LoadPath");
                    var load=reference.GetType().GetMethod("GetValue",new[]{settings.GetType(),typeof(bool)})
                        ?.Invoke(reference,new object[]{settings,true}) as string;
                    // An overridden Local.LoadPath can point at a remote server.
                    local=load!=null && load.StartsWith("{UnityEngine.AddressableAssets.Addressables.RuntimePath}/",StringComparison.Ordinal)
                        && !load.Contains("..")&&!load.Contains("://");
                }
                foreach(var e in (IEnumerable)PropertyOf(group,"entries"))
                {
                    var item=new SupplyEntry{included=included,local=local,
                        path=(string)PropertyOf(e,"AssetPath"),guid=(string)PropertyOf(e,"guid"),
                        address=(string)PropertyOf(e,"address")};
                    if(!string.IsNullOrEmpty(item.path))supplyByPath[item.path]=item;
                    if(schema==null|| (bool)PropertyOf(schema,"IncludeAddressInCatalog"))RegisterKey(item.address,item);
                    if(schema==null|| (bool)PropertyOf(schema,"IncludeGUIDInCatalog"))RegisterKey(item.guid,item);
                    if(schema==null|| (bool)PropertyOf(schema,"IncludeLabelsInCatalog"))
                        foreach(string label in (IEnumerable)PropertyOf(e,"labels"))RegisterKey(label,item);
                }
            }
        }

        int DependencyId(string path)
        {
            if(!dependencyIds.TryGetValue(path,out int id))dependencyIds[path]=id=dependencyIds.Count;
            return id;
        }

        static void CheckLocal(SupplyEntry record)
        {
            if(!record.included||!record.local)
                throw new NotSupportedException("Use an included local Addressables group under RuntimePath for "+record.address+". Remote and excluded entries are unavailable.");
        }

        void CaptureAddress(string key)
        {
            OpenCatalog();
            if(string.IsNullOrEmpty(key)||key.Length>1024)
                throw new NotSupportedException("Use an Addressables key between 1 and 1,024 characters.");
            if(ambiguousKeys.Contains(key))
                throw new NotSupportedException("Use a unique address or label. Multiple entries match "+key+".");
            if(!supplyByKey.TryGetValue(key,out var item))
            {
                report.Warn("PS199",key,"No explicit Addressables entry matches this key. The operation will fail. Check the group and its catalog keys.");
                return;
            }
            CheckLocal(item);
            if(item.row==null)
            {
                var path=item.path;
                if(string.IsNullOrEmpty(path)||AssetDatabase.IsValidFolder(path))
                    throw new NotSupportedException("Add an individual Addressables entry for "+key+". Folders need explicit entries.");
                var source=AssetDatabase.LoadMainAssetAtPath(path);
                if(!(source is GameObject||source is Texture2D||source is Material||source is Sprite||
                     source is ScriptableObject||source?.GetType()==typeof(TextAsset)||source is AudioClip||source is Mesh||source is AnimationClip))
                    throw new NotSupportedException("Unsupported Addressables asset "+key+". Use a local prefab, texture, material or supported game asset.");
                var types=new JArray();
                for(Type t=source.GetType();t!=null&&typeof(Object).IsAssignableFrom(t);t=t.BaseType)types.Add(TypeKey(t));
                var dependencies=new SortedSet<int>{DependencyId(path)};
                foreach(var used in AssetDatabase.GetDependencies(path,true).OrderBy(p=>p,StringComparer.Ordinal))
                {
                    if(supplyByPath.TryGetValue(used,out var other))CheckLocal(other);
                    var t=AssetDatabase.GetMainAssetTypeAtPath(used);
                    if(t!=null && (typeof(Texture).IsAssignableFrom(t)||t==typeof(Material)||t==typeof(GameObject)||
                        t==typeof(Mesh)||t==typeof(TextAsset)||t==typeof(AudioClip)||typeof(ScriptableObject).IsAssignableFrom(t)))
                        dependencies.Add(DependencyId(used));
                }
                // Register before visiting scripts on nested prefabs. This breaks
                // cycles without copying Unity paths, group names or unrelated keys.
                item.row=new JObject{{"keys",new JArray()},{"types",types},{"dependencies",new JArray(dependencies)}};
                addressRows.Add(item.row);
                item.row["asset"]=Reference(source,"Addressables/"+key);
            }
            var keys=(JArray)item.row["keys"];
            if(!keys.Values<string>().Contains(key))keys.Add(key);
        }

        JToken AddressReference(object value)
        {
            var guid=(string)PropertyOf(value,"AssetGUID")??"";
            if(!string.IsNullOrEmpty((string)PropertyOf(value,"SubObjectName")))
                throw new NotSupportedException("Use the main Addressables entry. Subobjects require their own address.");
            if(guid.Length>0)CaptureAddress(guid);
            return new JObject{{"$address",guid},{"kind",TypeKey(value.GetType())}};
        }
    }
    internal sealed partial class ScriptCompiler
    {
        internal Action<string> IncludeAddress;
        internal bool UsesAddressables { get; private set; }

        void AddressCall(MethodBase call, List<Instruction> body,int index,HashSet<int> branches)
        {
            var owner=call.DeclaringType;
            if(owner.Namespace!="UnityEngine.AddressableAssets"&&
               owner.Namespace!="UnityEngine.ResourceManagement.AsyncOperations")return;
            UsesAddressables=true;
            if(call.Name=="InstantiateAsync")copies=true;
            if(owner.Name!="Addressables"||call.Name!="LoadAssetAsync"&&call.Name!="InstantiateAsync")return;
            var parameters=call.GetParameters();
            if(parameters.Length==0||parameters[0].ParameterType!=typeof(object)||
                call.Name=="InstantiateAsync"&&(parameters.Length!=4&&parameters.Length!=5))
                throw new NotSupportedException("Use an Addressables key and a Transform or a world pose.");
            // The key is the first argument. For InstantiateAsync there are
            // optional placement and tracking arguments on the stack as well.
            int height=body[index].height-parameters.Length;
            for(int i=index-1;i>=0&&!branches.Contains(body[i+1].offset);i--)
            {
                var step=body[i];
                if(step.height==height+1){
                    if(step.code=="ldfld"&&step.operand is FieldInfo field&&SceneCompiler.IsAddressReference(field.FieldType))return;
                    if(step.operand is MethodInfo method&&method.Name=="get_RuntimeKey"&&
                        SceneCompiler.IsAddressReference(method.DeclaringType))return;
                }
                if(step.height>height)continue;
                if(step.height==height&&step.code=="ldstr")
                {
                    IncludeAddress((string)step.operand);
                    return;
                }
                if(step.height==height&&step.operand is FieldInfo f&&
                    SceneCompiler.IsAddressReference(f.FieldType))return;
                break;
            }
            IncludeAddress(null);
        }
    }
}
