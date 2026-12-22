using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UIE=UnityEngine.UIElements;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesPanelData {get;private set;}
        readonly HashSet<Type> sourceTypes=new HashSet<Type>();

        internal void RequirePanelData()
        {
            UsesPanelData=UsesToolkit=true;
        }

        // Runtime property paths are strings. Restrict resolution to members
        // Unity Properties exposes on reachable game types. Metadata contains
        // method IDs, never an executable expression built from the path.
        bool visitBags;
        readonly Dictionary<Type,HashSet<Type>> visitTypes=new Dictionary<Type,HashSet<Type>>();
        void MayVisit(Type t,Type value=null)
        {
            if(!visitBags||t.ContainsGenericParameters||t.IsByRefLike||t.IsPointer)return;
            if(!visitTypes.TryGetValue(t,out var values))visitTypes[t]=values=new HashSet<Type>();
            if(value!=null&&!value.ContainsGenericParameters&&!value.IsPointer&&!value.IsByRefLike)values.Add(value);
        }
        void LinkVisitors()
        {
            if(!visitBags)return;
            var entries=(JObject)(types["$visitors"]??=new JObject());
            foreach(var visitor in receivers.OrderBy(TypeKey,StringComparer.Ordinal).ToArray()){
                foreach(var contract in visitor.GetInterfaces()){
                    var kind=contract.FullName;
                    if(kind!="Unity.Properties.IPropertyBagVisitor"&&kind!="Unity.Properties.IPropertyVisitor")continue;
                    bool property=kind=="Unity.Properties.IPropertyVisitor";
                    var map=visitor.GetInterfaceMap(contract);
                    var visit=map.TargetMethods.Single();
                    if(visit.IsAbstract||!Compiles(visit.DeclaringType))continue;
                    var row=(JObject)(entries[TypeKey(visitor)]??=new JObject());
                    foreach(var pair in visitTypes.OrderBy(p=>TypeKey(p.Key),StringComparer.Ordinal)){
                        var key=TypeKey(pair.Key);
                        if(!property)row[key]??=Id(visit.MakeGenericMethod(pair.Key));
                        else foreach(var type in pair.Value.OrderBy(TypeKey,StringComparer.Ordinal))
                            row[key+"|"+TypeKey(type)]??=Id(visit.MakeGenericMethod(pair.Key,type));
                    }
                }
            }
        }
        bool readsBags;
        internal void CaptureBagEntry(Type t)
        {
            if(!readsBags||t.IsAbstract||t.IsInterface||t.ContainsGenericParameters)return;
            for(var b=t.BaseType;b!=null;b=b.BaseType){
                if(!b.IsGenericType||b.GetGenericTypeDefinition().FullName!="Unity.Properties.Property`2")continue;
                var pair=b.GetGenericArguments();
                MayVisit(pair[0],pair[1]);
                var descriptor=new JObject{{"container",TypeKey(pair[0])},{"value",TypeKey(pair[1])},{"shape",ValueShape(pair[1])}};
                foreach(var api in b.GetMethods(Instance|BindingFlags.DeclaredOnly)){
                    if(!api.IsAbstract||api.Name is not ("get_Name" or "get_IsReadOnly" or "GetValue" or "SetValue"))continue;
                    var match=t.GetMethods(Instance).FirstOrDefault(f=>f.GetBaseDefinition()==api);
                    if(match==null||match.IsAbstract||!Compiles(match.DeclaringType))
                        throw new NotSupportedException("No property method "+t.FullName+"."+api.Name);
                    descriptor[api.Name]=Id(match);
                }
                types["$bagEntries"]??=new JObject();
                types["$bagEntries"][TypeKey(t)]=descriptor;
                return;
            }
        }

        // Converters are indexed by their closed argument types. A converter
        // for StyleEnum<DisplayStyle> must never handle StyleEnum<Visibility>.
        static string BindingType(Type type)
        {
            var name=TypeKey(type);
            if(type.IsGenericType&&!type.IsGenericTypeDefinition&&
               (name=="UIElements.StyleEnum`1"||name=="UIElements.StyleList`1"))
                return name+"<"+TypeKey(type.GetGenericArguments()[0])+">";
            return name;
        }

        void CaptureStylePaths()
        {
            if(types["$stylePaths"]!=null||!bindings.TryGetValue("UIElements.IStyle",out var access))return;
            var supported=new HashSet<string>(access.Split(' '),StringComparer.Ordinal);
            var inputs=new JObject();
            foreach(var property in typeof(UIE.IStyle).GetProperties(Instance).OrderBy(p=>p.Name,StringComparer.Ordinal)){
                var key=property.Name;
                if(!supported.Contains("set_"+key)||!supported.Contains("get_"+key))continue;
                // Include only descriptors handled by inline and resolved
                // style readers. Additional UI modules are feature-gated.
                var type=property.PropertyType;
                var name=TypeKey(type);
                if(name is not ("UIElements.StyleColor" or "UIElements.StyleFloat" or "UIElements.StyleLength" or
                       "UIElements.StyleEnum`1" or "UIElements.StyleInt" or "UIElements.StyleTextShadow" or
                       "UIElements.StyleTransformOrigin" or "UIElements.StyleScale" or "UIElements.StyleRotate" or "UIElements.StyleTranslate"))
                    continue;
                inputs[key]=BindingType(type);
            }
            types["$stylePaths"]=inputs;
        }

        void FinishPanelData()
        {
            if(!UsesPanelData)return;
            CaptureStylePaths();
            foreach(var t in receivers.OrderBy(TypeKey,StringComparer.Ordinal).ToArray()){
                if(!sourceTypes.Add(t))continue;
                CaptureBagEntry(t);
                var members=new JObject();
                var record=new JObject{{"members",members}};
                bool Has(MemberInfo m,string attribute)=>m.CustomAttributes.Any(a=>a.AttributeType.FullName=="Unity.Properties."+attribute+"Attribute");
                for(var c=t;c!=null&&scripts.Contains(c.Assembly);c=c.BaseType){
                    foreach(var p in c.GetProperties(Instance|BindingFlags.DeclaredOnly).OrderBy(p=>p.MetadataToken)){
                        if(!Has(p,"CreateProperty")||p.GetIndexParameters().Length>0||members[p.Name]!=null||Has(p,"DontCreateProperty"))continue;
                        var getter=p.GetGetMethod(true);
                        var setter=p.GetSetMethod(true);
                        var member=new JObject{{"type",BindingType(p.PropertyType)}};
                        MayVisit(t,p.PropertyType);
                        if(readsBags)member["shape"]=ValueShape(p.PropertyType);
                        if(getter!=null)member["get"]=Id(getter);
                        if(setter!=null)member["set"]=Id(setter);
                        members[p.Name]=member;
                    }
                    foreach(var f in c.GetFields(Instance|BindingFlags.DeclaredOnly).OrderBy(f=>f.MetadataToken)){
                        if((!f.IsPublic&&!Has(f,"CreateProperty"))||Has(f,"DontCreateProperty")||members[f.Name]!=null)continue;
                        if(f.FieldType.IsPointer||typeof(Delegate).IsAssignableFrom(f.FieldType))continue;
                        members[f.Name]=new JObject{{"type",BindingType(f.FieldType)},{"field",true},{"readOnly",f.IsInitOnly}};
                        MayVisit(t,f.FieldType);
                        if(readsBags)members[f.Name]["shape"]=ValueShape(f.FieldType);
                    }
                }
                foreach(var contract in t.GetInterfaces()){
                    if(contract!=typeof(UIE.IDataSourceViewHashProvider)&&contract!=typeof(UIE.INotifyBindablePropertyChanged))continue;
                    var map=t.GetInterfaceMap(contract);
                    for(int i=0;i<map.InterfaceMethods.Length;i++){
                        if(!scripts.Contains(map.TargetMethods[i].DeclaringType.Assembly))continue;
                        if(map.InterfaceMethods[i].Name=="GetViewHashCode")UsesInt64=true;
                        record[map.InterfaceMethods[i].Name]=Id(map.TargetMethods[i]);
                    }
                }
                if(!members.HasValues&&record.Count==1)continue;
                if(types["$sources"]==null)types["$sources"]=new JObject();
                types["$sources"][TypeKey(t)]=record;
            }
            LinkVisitors();
        }

        void PanelDataCall(string type,string name)
        {
            if(type=="Unity.Properties.PropertyContainer"&&name is "GetProperty" or "TryGetProperty")
                readsBags=UsesValueContracts=true;
            if(type=="Unity.Properties.PropertyContainer"&&name is "Accept" or "TryAccept"){
                readsBags=visitBags=UsesValueContracts=true;
            }
            if(type.StartsWith("Unity.Properties.",StringComparison.Ordinal)&&
                type.IndexOf("PropertyPath",StringComparison.Ordinal)<0&&type!="Unity.Properties.PropertyContainer"){
                readsBags=true;
                UsesValueContracts=true;
            }
            if(type.StartsWith("Unity.Properties.",StringComparison.Ordinal)||type=="UIElements.DataBinding"||
               type=="UIElements.Binding"||type=="UIElements.BindingId"||type=="UIElements.DataSourceContext"||
               type=="UIElements.BindingInfo"||type=="UIElements.BindingResult"||
               type=="UIElements.ConverterGroup"||type=="UIElements.ConverterGroups"||
               type=="UIElements.BindablePropertyChangedEventArgs"||type=="UIElements.INotifyBindablePropertyChanged"||
               type=="UIElements.IDataSourceViewHashProvider"||type=="UIElements.CallbackEventHandler"&&name=="NotifyPropertyChanged"||
               type=="UIElements.VisualElement"&&(name.Contains("Binding")||name.Contains("DataSource")||name.Contains("dataSource")))
                RequirePanelData();
        }
    }

    internal sealed partial class SceneCompiler
    {
        void CapturePanelBindings(UIE.VisualElement element,JObject node,string path,HashSet<string> warnings)
        {
            void Source(JObject entry,object source,string prefix)
            {
                if(source is UnityEngine.ScriptableObject asset)entry["source"]=Reference(asset,path);
                else if(source!=null)warnings.Add("a data source outside the asset graph");
                if(!string.IsNullOrEmpty(prefix))entry["sourcePath"]=prefix;
                scripts.RequirePanelData();
            }
            if(element.dataSource!=null||!element.dataSourcePath.IsEmpty)
                Source(node,element.dataSource,element.dataSourcePath.ToString());
            foreach(var info in element.GetBindingInfos()){
#if UNITY_6000_7_OR_NEWER
                if(info.binding is Unity.Localization.LocalizedString text){
                    if(node["bindings"]==null)node["bindings"]=new JArray();
                    ((JArray)node["bindings"]).Add(new JObject{{"id",info.bindingId.ToString()},
                        {"localized",scripts.LocalizedValue(text,v=>Value(v,path,1))}});
                    continue;
                }
#endif
                if(info.binding is not UIE.DataBinding binding){warnings.Add("custom bindings");continue;}
                var entry=new JObject{{"id",info.bindingId.ToString()},{"mode",(int)binding.bindingMode},
                    {"trigger",(int)binding.updateTrigger}};
                Source(entry,binding.dataSource,binding.dataSourcePath.ToString());
                if(node["bindings"]==null)node["bindings"]=new JArray();
                ((JArray)node["bindings"]).Add(entry);
            }
        }
    }
}
