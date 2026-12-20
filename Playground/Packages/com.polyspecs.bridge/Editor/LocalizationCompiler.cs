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
            if(t.FullName=="Unity.Localization.ResourceDatabase")
                return m.Name is "Format" or "FormatEntry" or "FormatString" or "PostProcess" or "EntryValue" or
                    "GetEntry" or "GetLocalizedString" or "ResolveEntry" or "ResolveFromReference" or
                    "ResolveFallback" or "Resolve" or "IsSmart" or "CurrentVariantKey" or "IsUsable" or "EntryHasAsset";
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
                    var table=reference.TableReference;
                    var entry=reference.TableEntryReference;
                    payload["table"]=table.TableCollectionName;
                    payload["guid"]=table.TableCollectionNameGuid.ToString();
                    payload["key"]=entry.Key;
                    payload["id"]=Words(entry.KeyId);
                    payload["locale"]=reference.LocaleOverride.Code;
                    payload["fallback"]=reference.EnableFallback;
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
                report.Error("PS581",settings.name,"Use a referenced asset or Resources provider to bundle offline localization tables.");
                return;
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
                        if(row!=null)keys.Add(new JArray(Words(row.Id),row.Key,(int)row.Flags,row.IsSmart));
                    shared.Add(new JObject{{"name",data.name},{"title",data.TableCollectionName},
                        {"guid",data.TableCollectionNameGuid.ToString()},{"keys",keys}});
                }
                var entries=new JArray();
                foreach(var value in table.Entries){
                    if(value==null)continue;
                    if(value is not StringEntry text){
                        report.Error("PS581",table.name,"Use a string table. Asset entries require an offline asset provider.");
                        continue;
                    }
                    var row=new JArray(Words(text.KeyId),text.Value);
                    if(text.GetType().Name=="VariantStringEntry"){
                        var choices=new JArray();
                        var values=text.GetType().GetField("m_Variants",fields)?.GetValue(text) as System.Collections.IEnumerable;
                        if(values==null)report.Error("PS581",table.name,"The string variants could not be read.");
                        else foreach(var choice in values){
                            var t=choice.GetType();
                            choices.Add(new JArray(t.GetField("m_Key",fields).GetValue(choice),
                                t.GetField("m_Value",fields).GetValue(choice)));
                        }
                        row.Add(choices);
                        var selector=typeof(SharedTableData).GetMethod("GetVariantSelector",fields)?.Invoke(data,new object[]{text.KeyId});
                        if(selector!=null)report.Error("PS581",table.name,"Runtime variant selectors require an explicit device key. Select a variant with GetValue in script.");
                    }
                    entries.Add(row);
                }
                var code=table.LocaleIdentifier.Code;
                literalNames.Add(code);
                tables.Add(new JObject{{"name",table.name},{"locale",code},{"shared",index},{"entries",entries},
                    {"addresses",new JArray(group.Select(g=>g.Key))}});
            }
        }
#endif
    }
}
