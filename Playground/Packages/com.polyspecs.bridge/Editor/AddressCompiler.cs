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
            public string path, address, guid, primary, catalogId;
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

        // Schema-driven builds write each catalog in ordinal InternalId order.
        // Only retain the rank. Paths and bundle names stay in the Editor.
        // Use the installed package's load-path policy even when addresses are
        // aliases or suppressed. Discovery by script or label can happen later.
        void OrderCatalogGroup(object group,object schema,List<object> entries)
        {
            const string ns="UnityEditor.AddressableAssets.Build.DataBuilders.";
            var assembly=schema.GetType().Assembly;
            if(entries.Count==0||assembly.GetType(ns+"BuildScriptSchemaDriven")==null)return;
            var method=entries[0].GetType().GetMethod("GetAssetLoadPath",new[]{typeof(bool),typeof(HashSet<string>)});
            if(method==null)throw new NotSupportedException("Update Addressables to a package with entry load paths.");
            var paths=new Dictionary<string,object>(StringComparer.Ordinal);
            foreach(var entry in entries)
            {
                var path=(string)PropertyOf(entry,"AssetPath");
                if(!string.IsNullOrEmpty(path)&&supplyByPath.ContainsKey(path))paths[path]=entry;
            }
            void Assign(string path,HashSet<string> ids)
            {
                var row=supplyByPath[path];
                row.catalogId=(string)method.Invoke(paths[path],new object[]{true,ids});
            }
            if(PropertyOf(schema,"InternalIdNamingMode").ToString()!="Dynamic"){
                foreach(var path in paths.Keys)Assign(path,null);
                return;
            }
            // Dynamic IDs share prefixes within a bundle only. Ask the package
            // to group folders, scenes and labels without building any bundles.
            var prepare=assembly.GetType(ns+"BuildScriptPackedMode")?.GetMethods(BindingFlags.Public|BindingFlags.Static)
                .FirstOrDefault(m=>m.Name=="PrepGroupBundlePacking"&&m.GetParameters().Length==4);
            if(prepare==null)throw new NotSupportedException("The installed Addressables builder cannot describe dynamic bundle packing.");
            var bundles=new List<AssetBundleBuild>();
            prepare.Invoke(null,new object[]{group,bundles,schema,null});
            foreach(var bundle in bundles)
            {
                var ids=new HashSet<string>(StringComparer.Ordinal);
                foreach(var path in bundle.assetNames.Where(paths.ContainsKey).OrderBy(p=>new GUID(supplyByPath[p].guid)))
                    Assign(path,ids);
            }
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
                var entries=new List<object>();
                foreach(var entry in (IEnumerable)PropertyOf(group,"entries"))
                    foreach(var child in Entries(entry)){
                        RegisterEntry(child,schema,included,local);
                        if(included&&local)entries.Add(child);
                    }
                if(entries.Count!=0)OrderCatalogGroup(group,schema,entries);
            }
            int order=0;
            foreach(var row in supplyByPath.Values.OrderBy(entry=>entry.catalogId,StringComparer.Ordinal).ThenBy(entry=>entry.order))
                row.order=order++;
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
            int start=key.IndexOf('[');
            if(start>0&&key.LastIndexOf(']')>start&&!supplyByKey.ContainsKey(key))key=key.Substring(0,start);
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
                if(!AddressableObject(source))
                    throw new NotSupportedException("Unsupported Addressables asset "+key+". Use a local prefab, texture, material or supported game asset.");
                var types=ResourceTypes(source);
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
                else {
                    item.row["asset"]=Reference(source,"Addressables/"+key);
                    CaptureRepresentations(item,source);
                }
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
            var name=(string)PropertyOf(value,"SubObjectName");
            if(guid.Length>0)CaptureAddress(guid);
            var result=new JObject{{"$address",guid},{"kind",TypeKey(value.GetType())}};
            if(name!=null)result["part"]=name;
            for(Type t=value.GetType();t!=null;t=t.BaseType)
                if(t.IsGenericType&&t.GetGenericTypeDefinition().FullName=="UnityEngine.AddressableAssets.AssetReferenceT`1"){
                    result["assetType"]=TypeKey(t.GetGenericArguments()[0]);
                    break;
                }
            return result;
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
            // No later duplicate may expose the array for another write.
            for(int i=start+2+count*4;i<end;i++)
                if(body[i].code=="dup"&&body[i].height==body[start].height+1)return false;
            for(int j=0;j<count;j++)IncludeAddress((string)body[start+4+j*4].operand);
            return true;
        }

        string AddressResult(Type result)
        {
            if(result.IsGenericType&&result.GetGenericTypeDefinition()==typeof(IList<>)){
                UsesCollections=true;
                return TypeKey(result)+"<"+TypeKey(result.GetGenericArguments()[0])+">";
            }
            return TypeKey(result);
        }

        // The instruction that first placed a value in this slot need
        // not be the producer of the key. Concat, for example, consumes
        // its literal prefix before replacing it with the whole address.
        static int DirectKey(List<Instruction> il,int site,int below,HashSet<int> branches)
        {
            int height=il[site].height-1-below;
            for(int i=site-1;i>=0&&!branches.Contains(il[i+1].offset);i--){
                var op=il[i];
                if(op.height<0||il[i+1].height<=height)return -1;
                if(il[i+1].height!=height+1||op.opcode.StackBehaviourPush==System.Reflection.Emit.StackBehaviour.Push0)
                    continue;
                if(op.code is "call" or "callvirt"&&op.operand is MethodBase method&&
                   (!(method is MethodInfo candidate)||candidate.ReturnType==typeof(void)))continue;
                return i;
            }
            return -1;
        }
        void ComputedAddress(MethodBase owner,MethodBody body,List<Instruction> il,int index,int below)
        {
            var keys=new KeyChoices(owner,body,il).Choices<string>(index,below);
            if(keys==null||keys.Any(k=>k.Length==0||k.Length>1024)){
                IncludeAddress(null);
                return;
            }
            foreach(string key in keys.OrderBy(k=>k,StringComparer.Ordinal))IncludeAddress(key);
        }
        void AddressCall(MethodBase call,List<Instruction> body,int index,HashSet<int> branches,MethodBase ownerMethod,MethodBody source)
        {
            var owner=call.DeclaringType;
            if(owner.Namespace!="UnityEngine.AddressableAssets"&&
               owner.Namespace!="UnityEngine.AddressableAssets.ResourceLocators"&&
               owner.Namespace!="UnityEngine.ResourceManagement.ResourceLocations"&&
               owner.Namespace!="UnityEngine.ResourceManagement.ResourceProviders"&&
               owner.Namespace!="UnityEngine.ResourceManagement.AsyncOperations")return;
            UsesAddressables=true;
            if(call.Name=="RuntimeKeyIsValid")UsesGuid=true;
            if(call.IsConstructor&&SceneCompiler.IsAddressReference(owner)&&call.GetParameters().Length==1){
                var prev=index>0?body[index-1]:null;
                if(prev!=null&&prev.code=="ldstr"&&!branches.Contains(body[index].offset)){
                    var literal=(string)prev.operand;
                    if(!string.IsNullOrEmpty(literal))IncludeAddress(literal);
                }else ComputedAddress(ownerMethod,source,body,index,0);
            }
            if(call.Name is "LoadSceneAsync" or "UnloadSceneAsync" or "UnLoadScene"||owner.Name=="SceneInstance")
                UsesScenes=true;
            if(call.Name=="get_Task")UsesTasks=UsesScheduling=UsesCollections=true;
            if(call.Name=="GetAwaiter"||call.Name=="ToAwaitable")UsesAwaitables=UsesScheduling=true;
            if(call.Name=="InstantiateAsync")RecordCopy(null);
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
            int producer=DirectKey(body,index,parameters.Length-1,branches);
            if(producer>=0){
                var step=body[producer];
                if(step.code=="ldstr"){
                    IncludeAddress((string)step.operand);
                    return;
                }
                if(step.code is "ldfld" or "ldsfld"&&step.operand is FieldInfo field&&
                    SceneCompiler.IsAddressReference(field.FieldType))return;
                if(step.code is "call" or "callvirt"&&step.operand is MethodInfo method&&
                    method.Name=="get_RuntimeKey"&&SceneCompiler.IsAddressReference(method.DeclaringType))return;
                if(keyType==typeof(IEnumerable)&&step.code=="newarr"&&producer>0&&
                    !branches.Contains(step.offset)&&AddressArray(body,producer-1,index,branches))return;
            }
            ComputedAddress(ownerMethod,source,body,index,parameters.Length-1);
        }
    }
}
