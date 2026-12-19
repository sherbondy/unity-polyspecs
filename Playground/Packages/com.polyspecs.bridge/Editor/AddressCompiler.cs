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
            public string path, address, guid, primary;
            public int order;
            public bool included, local;
            public readonly List<string> keys=new List<string>();
            public JObject row;
        }

        readonly Dictionary<string,List<SupplyEntry>> supplyByKey = new Dictionary<string,List<SupplyEntry>>(StringComparer.Ordinal);
        readonly Dictionary<string,SupplyEntry> supplyByPath = new Dictionary<string,SupplyEntry>(StringComparer.Ordinal);
        readonly Dictionary<string,int> dependencyIds = new Dictionary<string,int>(StringComparer.Ordinal);
        JArray addressRows;
        bool triedSettings, expandedAddresses;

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
            if(!supplyByKey.TryGetValue(key,out var records))
                supplyByKey.Add(key,records=new List<SupplyEntry>());
            if(!records.Contains(record)){
                records.Add(record);
                record.keys.Add(key);
            }
            record.primary??=key;
        }

        // Let the installed Editor package decide which descendants belong
        // to a folder. Explicit entries in other groups must keep their owner.
        static IEnumerable<object> Entries(object entry)
        {
            if(!AssetDatabase.IsValidFolder((string)PropertyOf(entry,"AssetPath"))){
                yield return entry;
                yield break;
            }
            var gather=entry.GetType().GetMethods(BindingFlags.Public|BindingFlags.Instance)
                .FirstOrDefault(m=>m.Name=="GatherAllAssets"&&m.GetParameters().Length==5);
            if(gather==null)throw new NotSupportedException("The installed Addressables package cannot enumerate folders.");
            var rows=(IList)Activator.CreateInstance(gather.GetParameters()[0].ParameterType);
            gather.Invoke(entry,new object[]{rows,true,true,false,null});
            foreach(var child in rows)yield return child;
        }

        static bool CatalogOption(object schema,string key,bool fallback=true)
        {
            return schema?.GetType().GetProperty(key)?.GetValue(schema) as bool? ?? fallback;
        }

        void RegisterEntry(object entry,object schema,bool included,bool local)
        {
            var path=(string)PropertyOf(entry,"AssetPath");
            if(!string.IsNullOrEmpty(path)&&supplyByPath.ContainsKey(path))return;
            var item=new SupplyEntry{included=included,local=local,path=path,order=supplyByPath.Count,
                guid=(string)PropertyOf(entry,"guid"),address=(string)PropertyOf(entry,"address")};
            if(!string.IsNullOrEmpty(path))supplyByPath[path]=item;
            var flags=new object[]{CatalogOption(schema,"IncludeFolderKeysInCatalog",false),
                CatalogOption(schema,"IncludeAddressesForFolderChildren"),true};
            var folder=entry.GetType().GetMethod("GetCatalogFolderKey",new[]{typeof(bool),typeof(bool),typeof(bool).MakeByRefType()})
                ?.Invoke(entry,flags) as string;
            if((bool)flags[2]&&CatalogOption(schema,"IncludeAddressInCatalog"))RegisterKey(item.address,item);
            if(CatalogOption(schema,"IncludeGUIDInCatalog"))RegisterKey(item.guid,item);
            if(CatalogOption(schema,"IncludeLabelsInCatalog"))
                foreach(string label in (IEnumerable)PropertyOf(entry,"labels"))RegisterKey(label,item);
            RegisterKey(folder,item);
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
                foreach(var entry in (IEnumerable)PropertyOf(group,"entries"))
                    foreach(var child in Entries(entry))RegisterEntry(child,schema,included,local);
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

        // Enumeration and run-time keys cannot be reduced to string literals.
        // An explicit key list bounds the catalog. Without one, preserve all
        // included entries and let the ordinary size and asset checks apply.
        void CaptureCatalog()
        {
            if(expandedAddresses)return;
            expandedAddresses=true;
            OpenCatalog();
            var rows=supplyByPath.Values.Where(e=>e.included&&e.primary!=null)
                .OrderBy(e=>e.order).ToArray();
            report.Warn("PS486","Addressables","Computed or enumerated keys include all "+rows.Length+
                " addressable main assets. To limit them, set Addressable keys in Build and Preview.");
            foreach(var entry in rows)CaptureEntry(entry.primary,entry,true);
        }

        void CaptureAddress(string key)
        {
            OpenCatalog();
            if(string.IsNullOrEmpty(key)||key.Length>1024)
                throw new NotSupportedException("Use an Addressables key between 1 and 1,024 characters.");
            if(!supplyByKey.TryGetValue(key,out var rows))
            {
                report.Warn("PS199",key,"No local Addressables entries match. Location queries return an empty list. Check the group and its catalog keys.");
                return;
            }
            foreach(var item in rows)CaptureEntry(key,item);
        }

        void CaptureEntry(string key,SupplyEntry item,bool allKeys=false)
        {
            CheckLocal(item);
            if(item.row==null)
            {
                var path=item.path;
                if(string.IsNullOrEmpty(path)||AssetDatabase.IsValidFolder(path))
                    throw new NotSupportedException("Add an individual Addressables entry for "+key+". Folders need explicit entries.");
                var source=AssetDatabase.LoadMainAssetAtPath(path);
                if(!(source is SceneAsset||source is GameObject||source is Texture2D||source is Material||source is Sprite||
                     source is ScriptableObject||source?.GetType()==typeof(TextAsset)||source is AudioClip||source is Mesh||source is AnimationClip))
                    throw new NotSupportedException("Unsupported Addressables asset "+key+". Use a local prefab, texture, material or supported game asset.");
                var types=new JArray();
                if(source is SceneAsset)types.Add("ResourceManagement.ResourceProviders.SceneInstance");
                else for(Type t=source.GetType();t!=null&&typeof(Object).IsAssignableFrom(t);t=t.BaseType)types.Add(TypeKey(t));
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
                item.row=new JObject{{"keys",new JArray()},{"primary",item.primary},{"order",item.order},{"types",types},{"dependencies",new JArray(dependencies)}};
                addressRows.Add(item.row);
                if(source is SceneAsset)item.row["scene"]=IncludeAddressScene(path);
                else item.row["asset"]=Reference(source,"Addressables/"+key);
            }
            var keys=(JArray)item.row["keys"];
            if(allKeys)item.row["keys"]=new JArray(item.keys);
            else{
                // A returned IResourceLocation.PrimaryKey can be used for
                // another load even when the original request used a label.
                if(!keys.Values<string>().Contains(key))keys.Add(key);
                if(!keys.Values<string>().Contains(item.primary))keys.Add(item.primary);
            }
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

        // Require the actual initializer shape, including every store and
        // its array index. All other shapes use the dynamic catalog.
        bool AddressArray(List<Instruction> body,int start,int end,HashSet<int> branches)
        {
            static int Constant(Instruction step)
            {
                if(!step.code.StartsWith("ldc.i4",StringComparison.Ordinal))return -1;
                return step.operand!=null?Convert.ToInt32(step.operand):
                    step.code=="ldc.i4.m1"?-1:step.code[step.code.Length-1]-'0';
            }
            int count=Constant(body[start]);
            if(start+2>end||count<0||count>(end-start-2)/4||body[start+1].code!="newarr")return false;
            var element=body[start+1].operand as Type;
            if(element!=typeof(string)&&element!=typeof(object))return false;
            for(int j=0;j<count;j++){
                var i=start+2+j*4;
                if(body[i].code!="dup"||Constant(body[i+1])!=j||body[i+2].code!="ldstr"||body[i+3].code!="stelem.ref")
                    return false;
                for(int k=0;k<4;k++)if(branches.Contains(body[i+k].offset))return false;
            }
            for(int j=0;j<count;j++)IncludeAddress((string)body[start+4+j*4].operand);
            return true;
        }

        void AddressCall(MethodBase call,List<Instruction> body,int index,HashSet<int> branches)
        {
            var owner=call.DeclaringType;
            if(owner.Namespace!="UnityEngine.AddressableAssets"&&
               owner.Namespace!="UnityEngine.AddressableAssets.ResourceLocators"&&
               owner.Namespace!="UnityEngine.ResourceManagement.ResourceLocations"&&
               owner.Namespace!="UnityEngine.ResourceManagement.ResourceProviders"&&
               owner.Namespace!="UnityEngine.ResourceManagement.AsyncOperations")return;
            UsesAddressables=true;
            if(call.Name is "LoadSceneAsync" or "UnloadSceneAsync" or "UnLoadScene"||owner.Name=="SceneInstance")
                UsesScenes=true;
            if(call.Name=="get_Task")UsesTasks=UsesScheduling=UsesCollections=true;
            if(call.Name=="GetAwaiter"||call.Name=="ToAwaitable")UsesAwaitables=UsesScheduling=true;
            if(call.Name=="InstantiateAsync")copies=true;
            if(call.Name is "GetDependencies" or "Locate" or "get_Keys" or "get_AllLocations")UsesCollections=true;
            bool locator=owner.Name=="IResourceLocator";
            if(locator&&call.Name is "get_Keys" or "get_AllLocations"){
                IncludeAddress(null);
                return;
            }
            if(owner.Name!="Addressables"&&!(locator&&call.Name=="Locate"))return;
            if(call.Name is "LoadAssetsAsync" or "LoadResourceLocationsAsync" or "DownloadDependenciesAsync" or
                "GetDownloadSizeAsync" or "get_ResourceLocators" or "InitializeAsync")UsesCollections=true;
            if(!locator&&call.Name is not ("LoadSceneAsync" or "LoadAssetAsync" or "InstantiateAsync" or "LoadAssetsAsync" or
                "LoadResourceLocationsAsync" or "DownloadDependenciesAsync" or "GetDownloadSizeAsync"))return;
            var parameters=call.GetParameters();
            const string location="UnityEngine.ResourceManagement.ResourceLocations.IResourceLocation";
            if(call.Name=="InstantiateAsync"&&parameters.Length!=4&&parameters.Length!=5)
                throw new NotSupportedException("Use a key or a resource location and a Transform or a world pose.");
            var keyType=parameters[0].ParameterType;
            if(keyType.FullName==location||keyType.IsGenericType&&keyType.GetGenericTypeDefinition()==typeof(IList<>)&&
                keyType.GetGenericArguments()[0].FullName==location)return;
            if(keyType!=typeof(string)&&keyType!=typeof(object)&&keyType!=typeof(IEnumerable))
                throw new NotSupportedException("Unsupported Addressables key overload.");
            int height=body[index].height-parameters.Length;
            for(int i=index-1;i>=0&&!branches.Contains(body[i+1].offset);i--){
                var step=body[i];
                if(step.height==height+1){
                    if(step.code=="ldfld"&&step.operand is FieldInfo field&&SceneCompiler.IsAddressReference(field.FieldType))return;
                    if(step.operand is MethodInfo method&&method.Name=="get_RuntimeKey"&&
                        SceneCompiler.IsAddressReference(method.DeclaringType))return;
                }
                if(step.height>height)continue;
                if(step.height==height&&step.code=="ldstr"){
                    IncludeAddress((string)step.operand);
                    return;
                }
                if(step.height==height&&step.operand is FieldInfo f&&SceneCompiler.IsAddressReference(f.FieldType))return;
                if(step.height==height&&keyType==typeof(IEnumerable)&&AddressArray(body,i,index,branches))return;
                break;
            }
            IncludeAddress(null);
        }
    }
}
