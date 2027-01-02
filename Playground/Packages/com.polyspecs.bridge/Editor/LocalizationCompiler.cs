using System;
using System.Reflection;
#if UNITY_6000_7_OR_NEWER
using System.Collections.Generic;
using System.Linq;
using Unity.Localization;
using Unity.Localization.Providers;
using UnityEditor;
#endif
using Newtonsoft.Json.Linq;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal JObject Localization {get;private set;}

        // Resolution and formatting run from the engine module. The host owns
        // the per-player database, table cache and loading lifecycle.
        static bool LocalizedBody(MethodBase m)
        {
            var t=m.DeclaringType;
            if(t.Assembly.GetName().Name!="UnityEngine.LocalizationRuntimeModule")return false;
            if(t.FullName is "Unity.Localization.SharedTableData" or "Unity.Localization.ResourceTable")return true;
            if(t.FullName=="Unity.Localization.ResourceDatabase")
                return m.Name is "Format" or "FormatEntry" or "FormatString" or "PostProcess" or "EntryValue" or
                    "GetEntry" or "GetLocalizedString" or "ResolveEntry" or "ResolveFromReference" or
                    "ResolveFallback" or "Resolve" or "IsSmart" or "CurrentVariantKey" or "IsUsable" or "EntryHasAsset" or
                    "GetLocalizedAsset" or "GetLocalizedAssetAsync" or "LoadLocalizedAsset" or "LoadLocalizedAssetAsync" or
                    "get_Cache" or "AssetCacheId" or "TableAddress" or "OnLocaleChanged" or "ReleaseLocaleAssetsNextFrame" or
                    "ReleaseAssets" or "ReleaseAllAssets" or "get_ContentVersion" or "ResolveEntryAsync" or "EntryLoader" or "VariantEntryLoader";
            return t.FullName=="Unity.Localization.LocalizationSettings"&&m.Name=="GetLocale";
        }
        internal void RequireLocalization(Type t)
        {
            if(Localization!=null)return;
            var assembly=t.Assembly;
            if(assembly.GetName().Name!="UnityEngine.LocalizationRuntimeModule")
                throw new NotSupportedException("Expected the built-in Localization module.");
            Localization=new JObject();
            UsesInt64=UsesCollections=UsesGuid=UsesAwaitables=UsesScheduling=UsesValueContracts=true;
            UsesCivilTime=needsNamedCultures=needsDatePatterns=dateProviders=UsesNumbers=true;
            RequirePanelData();
#if UNITY_6000_7_OR_NEWER
            LocalizationAssets();
            var evt=typeof(LocalizedString).GetEvent(nameof(LocalizedString.StringChanged));
            Localization["start"]=Id(evt.AddMethod);
            Localization["stop"]=Id(evt.RemoveMethod);
            Localization["default"]=Id(typeof(Unity.SmartStrings.Smart).GetProperty("Default").GetMethod);
            Localization["entry"]=Id(typeof(ResourceDatabase).GetMethod("ResolveEntry",BindingFlags.Instance|BindingFlags.NonPublic));
            Localization["localeChanged"]=Id(typeof(ResourceDatabase).GetMethod("OnLocaleChanged",BindingFlags.Instance|BindingFlags.NonPublic));
            Localization["format"]=Id(typeof(ResourceDatabase).GetMethod("GetLocalizedString"));
#endif
            var entry=assembly.GetType("Unity.Localization.StringEntry",true);
            Observe(entry);
            foreach(var name in new[]{"VariantStringEntry","AssetEntry","VariantAssetEntry","PseudoLocale"}){
                var extra=assembly.GetType("Unity.Localization."+name);
                if(extra!=null)Observe(extra);
            }
            Observe(assembly.GetType("Unity.Localization.Locale",true));
            var text=assembly.GetType("Unity.Localization.LocalizedString",true);
            Observe(text);
            Localization["string"]=Id(text.GetConstructor(Type.EmptyTypes));
            Localization["resolve"]=Id(text.GetMethod("GetLocalizedString",new[]{typeof(object[])}));
        }
#if UNITY_6000_7_OR_NEWER
        // Entry ids are signed 64-bit snowflakes. Adjacent keys often differ
        // in bits below the precision of a JS number.
        static JArray Words(long value)=>new JArray(unchecked((uint)value),unchecked((int)(value>>32)));

        // Keep named variables as their declared managed types. Code in
        // these types owns value change notifications and Smart Format.
        internal JObject LocalizedValue(LocalizedString text,Func<object,JToken> save)
        {
            RequireLocalization(typeof(LocalizedString));
            var items=new List<object>{text};
            var variables=new JArray();
            int Slot(object item)
            {
                for(int i=0;i<items.Count;i++)if(ReferenceEquals(item,items[i]))return i;
                items.Add(item);
                return items.Count-1;
            }
            for(int index=0;index<items.Count;index++){
                var item=items[index];
                var payload=new JObject();
                variables.Add(payload);
                if(item is LocalizedString reference){
                    ReferenceFields(reference,reference.TableEntryReference,payload);
                    if(reference is LocalizedStringList list){
                        var t=PlayerType(list.GetType());
                        Observe(t);
                        payload["list"]=Id(t.GetConstructor(Type.EmptyTypes));
                        payload["separator"]=list.Separator;
                    }
                    if(reference.LocalVariables?.Count>0){
                        var group=reference.LocalVariables.GetType();
                        Localization["add"]=Id(group.GetMethod("Add"));
                        var entries=group.GetField("m_Variables",BindingFlags.Instance|BindingFlags.NonPublic)
                            ?.GetValue(reference.LocalVariables) as System.Collections.IEnumerable;
                        var members=new JArray();
                        payload["members"]=members;
                        if(entries==null)throw new NotSupportedException("LocalizedString variable list is unavailable.");
                        const BindingFlags fields=BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance;
                        foreach(var pair in entries){
                            if(pair==null)continue;
                            var name=(string)pair.GetType().GetField("name",fields).GetValue(pair);
                            var value=pair.GetType().GetField("variable",fields).GetValue(pair);
                            if(value!=null)members.Add(new JArray(name,Slot(value)));
                        }
                    }
                }else{
                    var t=item.GetType();
                    var property=t.GetProperty("Value");
                    if(t.Assembly!=typeof(Unity.SmartStrings.Smart).Assembly||property==null||t.GetConstructor(Type.EmptyTypes)==null){
                        report.Error("PS581",t.Name,"Create custom local variables in code. Serialized local variables require a built-in type.");
                        continue;
                    }
                    Observe(t);
                    payload["type"]=TypeKey(t);
                    payload["ctor"]=Id(t.GetConstructor(Type.EmptyTypes));
                    payload["set"]=Id(property.SetMethod);
                    payload["value"]=save(property.GetValue(item));
                }
            }
            return new JObject{{"$localized",variables}};
        }

        static void ReferenceFields(LocalizedReference reference,TableEntryReference entry,JObject payload)
        {
            var table=reference.TableReference;
            payload["table"]=table.TableCollectionName;
            payload["guid"]=table.TableCollectionNameGuid.ToString();
            payload["key"]=entry.Key;
            payload["id"]=Words(entry.KeyId);
            payload["locale"]=reference.LocaleOverride.Code;
            payload["fallback"]=reference.EnableFallback;
        }

        internal static bool AssetReference(Type t)=>t.IsGenericType&&t.GetGenericTypeDefinition().FullName=="Unity.Localization.LocalizedAsset`1"&&
            t.Assembly.GetName().Name=="UnityEngine.LocalizationRuntimeModule";

        void ObserveAssetReference(Type type)
        {
            RequireLocalization(type);
            // Retain the event delegates for the exact closed asset type.
            var bindings=Localization["assetBindings"] as JObject;
            if(bindings==null)Localization["assetBindings"]=bindings=new JObject();
            var changed=type.GetEvent("AssetChanged");
            bindings[TypeKey(type)]=new JObject{
                {"type",TypeKey(type.GetGenericArguments()[0])},{"handler",RuntimeKey(changed.EventHandlerType)},
                {"start",Id(changed.AddMethod)},{"stop",Id(changed.RemoveMethod)}};
        }

        internal JObject LocalizedAssetValue(LocalizedReference reference)
        {
            RequireLocalization(typeof(LocalizedReference));
            var source=reference.GetType();
            var type=PlayerType(source);
            Observe(type);
            var entry=(TableEntryReference)source.GetProperty(nameof(LocalizedString.TableEntryReference)).GetValue(reference);
            var payload=new JObject{{"type",TypeKey(type)},{"ctor",Id(type.GetConstructor(Type.EmptyTypes))}};
            ReferenceFields(reference,entry,payload);
            return new JObject{{"$localizedAsset",payload}};
        }

        internal Func<UnityEngine.Object,string,JToken> CaptureLocaleAsset;
        // Use the ordinary SerializeReference graph for each table. Selector
        // implementations and other IMetadata records can refer to each other.
        internal Func<UnityEngine.Object,IReadOnlyList<MetadataCollection>,JObject> CaptureMetadata;
        void SaveMetadata(JObject record,UnityEngine.Object owner,List<MetadataCollection> values)
        {
            if(!values.Any(v=>v!=null&&v.Entries.Count!=0))return;
            if(CaptureMetadata==null)throw new NotSupportedException("Export table metadata from a scene.");
            record["metadata"]=CaptureMetadata(owner,values);
        }

        // The module resolves a stored path with Load<Object> and optionally
        // LoadAll<Object> for a [subasset]. Link only authored paths if this
        // player has no way to change the stores. A reachable writer, custom
        // data, reflection or deserialization restores ordinary dynamic lookup.
        readonly SortedSet<string> localeStores=new SortedSet<string>(StringComparer.Ordinal);
        bool readStore,readSubassets,liveStores;
        int capturedStores=-1;
        int captureKinds;
        internal void LocaleStore(string address)
        {
            if(!string.IsNullOrEmpty(address))localeStores.Add(address);
        }

        bool LocaleLookup(MethodBase owner,Type type,bool all)
        {
            if(type!=typeof(UnityEngine.Object)||owner.Name!="LoadFromResources"||
               owner.DeclaringType.FullName!="Unity.Localization.SubAssetAddress"||
               owner.DeclaringType.Assembly.GetName().Name!="UnityEngine.LocalizationRuntimeModule")return false;
            if(all)readSubassets=true;
            else readStore=true;
            return true;
        }

        void LinkLocaleStores()
        {
            if(!readStore&&!readSubassets)return;
            int kinds=(readStore?1:0)|(readSubassets?2:0);
            bool dynamic=localeStores.Count==0||reflectFields||UsesJson||
                methods.Any(m=>m.Name=="set_Default"&&m.DeclaringType.IsConstructedGenericType&&
                    m.DeclaringType.GetGenericTypeDefinition().FullName=="Unity.Localization.AssetEntryBase`1"&&
                    m.DeclaringType.GetGenericArguments()[0]==typeof(string));
            if(captureKinds==kinds&&(liveStores||!dynamic&&capturedStores==localeStores.Count))return;
            captureKinds=kinds;
            capturedStores=localeStores.Count;
            liveStores|=dynamic;
            var addresses=liveStores?null:localeStores.ToArray();
            if(readStore)RetainResource(typeof(UnityEngine.Object),addresses,false,null);
            if(!readSubassets)return;
            var paths=addresses?.Where(s=>s.EndsWith("]",StringComparison.Ordinal)&&s.LastIndexOf('[')>0)
                .Select(s=>s.Substring(0,s.LastIndexOf('['))).Distinct(StringComparer.Ordinal).ToArray();
            if(paths==null||paths.Length>0)RetainResource(typeof(UnityEngine.Object),paths,true,null);
        }

        void LocalizationAssets()
        {
            const string key="com.unity.localization.runtime.settings";
            if(!EditorBuildSettings.TryGetConfigObject<LocalizationSettings>(key,out var settings)||!settings)return;
            var db=Localization;
            var locales=new JArray();
            db["locales"]=locales;
            db["project"]=settings.ProjectLocale?.Code??"";
            using(var asset=new SerializedObject(settings))db["loading"]=asset.FindProperty("m_PreferredLoading").intValue;
            db["defer"]=settings.DeferInitialization;
            foreach(var l in settings.AvailableLocales){
                if(l==null||string.IsNullOrEmpty(l.Code))continue;
                literalNames.Add(l.Code);
                if(l.GetType()!=typeof(Locale))report.Error("PS581",l.Code,"The target requires a concrete locale. Bake post-processing and pseudo-localization before export.");
                locales.Add(new JArray(l.Code,l.LocaleName,l.FallbackCode??"",l.Enabled));
            }
            if(settings.SmartStringsSettings)
                report.Error("PS581",settings.name,"Custom Smart Strings settings require retained extensions. Use the project default formatter.");
            if(settings.StartupSelectors.Any(s=>s!=null&&s.GetType().Name!="CommandLineLocaleSelector"))
                report.Warn("PS581",settings.name,"The offline Lens starts in the project locale. Set SelectedLocale in script to choose a language on launch.");
            var tables=new JArray();
            var shared=new JArray();
            db["tables"]=tables;
            db["shared"]=shared;
            // Resolve the active provider only. Never pull in other projects'
            // tables or infer missing GUID aliases from an asset's filename.
            var provider=settings.SelectedProvider;
            var assets=new SortedDictionary<string,ResourceTable>(StringComparer.Ordinal);
            const BindingFlags fields=BindingFlags.NonPublic|BindingFlags.Instance;
            if(provider is ReferencedAssetProvider){
                var map=provider.GetType().GetField("m_ByAddress",fields)?.GetValue(provider)
                    as IDictionary<string,UnityEngine.Object>;
                if(map==null)report.Error("PS581",settings.name,"The referenced provider's address map is unavailable.");
                else foreach(var pair in map)if(pair.Value is ResourceTable table)assets.Add(pair.Key,table);
            }else if(provider is ResourceFolderProvider folder){
                var aliases=provider.GetType().GetField("m_AliasByAddress",fields)?.GetValue(provider) as IDictionary<string,string>;
                var paths=new SortedSet<string>(StringComparer.Ordinal);
                foreach(var id in AssetDatabase.FindAssets("t:ResourceTable")){
                    var path=AssetDatabase.GUIDToAssetPath(id);
                    int start=path.LastIndexOf("/Resources/",StringComparison.Ordinal);
                    if(start>=0)paths.Add(path.Substring(start+11,path.LastIndexOf('.')-start-11));
                }
                if(aliases!=null)paths.UnionWith(aliases.Keys);
                foreach(var address in paths)
                    if(folder.TryLoadAsset<ResourceTable>(new AssetKey(address,typeof(ResourceTable),null),out var table)&&table)
                        assets.Add(address,table);
            }else{
                report.Error("PS581",settings.name,provider==null?
                    "No localization provider is selected. Register it with settings.Database.AssetProvider.AddProvider(provider) before assigning settings.SelectedProvider.":
                    "Use a referenced asset or Resources provider to bundle offline localization tables. Found "+provider.GetType().FullName+".");
                return;
            }
            // The variant entry classes are internal to the player module.
            var module=typeof(ResourceTable).Assembly;
            var variantString=module.GetType("Unity.Localization.VariantStringEntry");
            var variantAsset=module.GetType("Unity.Localization.VariantAssetEntry");
            JArray Variants(object entry,string assetPath=null)
            {
                var values=entry.GetType().GetField("m_Variants",fields)?.GetValue(entry) as System.Collections.IEnumerable;
                if(values==null)throw new NotSupportedException("The localization variants could not be read.");
                var choices=new JArray();
                foreach(var choice in values){
                    var t=choice.GetType();
                    var label=(string)t.GetField("m_Key",fields).GetValue(choice);
                    var item=t.GetField("m_Value",fields).GetValue(choice);
                    JToken token=assetPath==null?new JValue((string)item):CaptureLocaleAsset((UnityEngine.Object)item,assetPath+"/"+label);
                    choices.Add(new JArray(label,token));
                }
                return choices;
            }
            var collections=new Dictionary<SharedTableData,int>();
            foreach(var group in assets.GroupBy(pair=>pair.Value)){
                var table=group.Key;
                var data=table.SharedData;
                if(!data){
                    report.Error("PS581",table.name,"Assign shared table data before exporting.");
                    continue;
                }
                if(!collections.TryGetValue(data,out int index)){
                    index=shared.Count;
                    collections.Add(data,index);
                    var keys=new JArray();
                    foreach(var row in data.Entries)
                        if(row!=null)keys.Add(new JArray(Words(row.Id),row.Key,(int)row.Flags));
                    var description=new JObject{{"name",data.name},{"title",data.TableCollectionName},
                        {"guid",data.TableCollectionNameGuid.ToString()},{"keys",keys}};
                    var annotations=new List<MetadataCollection>{data.Metadata};
                    annotations.AddRange(data.Entries.Where(row=>row!=null).Select(row=>row.Metadata));
                    SaveMetadata(description,data,annotations);
                    shared.Add(description);
                }
                var entries=new JArray();
                var metadata=new List<MetadataCollection>{table.Metadata};
                foreach(var value in table.Entries){
                    if(value==null)continue;
                    var type=value.GetType();
                    var row=new JArray{Words(value.KeyId)};
                    if(value is StringEntry text&&(type==typeof(StringEntry)||type==variantString)){
                        row.Add(text.Value);
                        if(type==variantString)row.Add(Variants(text));
                    }else if(value is AssetEntry asset&&(type==typeof(AssetEntry)||type==variantAsset)){
                        if(CaptureLocaleAsset==null)throw new NotSupportedException("Export localized assets from a scene.");
                        var path=table.name+"/"+value.KeyId;
                        row.Add(CaptureLocaleAsset(asset.DirectAsset,path));
                        row.Add(type==variantAsset?(JToken)Variants(asset,path):JValue.CreateNull());
                        row.Add(type.Name);
                    }else if(type==typeof(ResourceAssetEntry)){
                        // Its managed loader uses Resources.Load and LoadAll
                        // including Unity's sub-asset address selection.
                        Observe(type);
                        var address=((ResourceAssetEntry)value).Default;
                        LocaleStore(address);
                        row.Add(address);
                        row.Add(JValue.CreateNull());
                        row.Add(type.Name);
                    }else{
                        report.Error("PS581",table.name,"Unsupported offline localization entry "+type.FullName+
                            ". Use string, direct asset, variant or Resources entries.");
                        continue;
                    }
                    entries.Add(row);
                    metadata.Add(value.Metadata);
                }
                var code=table.LocaleIdentifier.Code;
                literalNames.Add(code);
                var resource=new JObject{{"name",table.name},{"locale",code},{"shared",index},{"entries",entries},
                    {"addresses",new JArray(group.Select(g=>g.Key))}};
                SaveMetadata(resource,table,metadata);
                tables.Add(resource);
            }
        }
#endif
    }
}
