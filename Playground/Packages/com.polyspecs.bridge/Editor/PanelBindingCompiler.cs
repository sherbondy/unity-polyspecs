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
        void FinishPanelData()
        {
            if(!UsesPanelData)return;
            foreach(var t in receivers.OrderBy(TypeKey,StringComparer.Ordinal).ToArray()){
                if(!sourceTypes.Add(t))continue;
                var members=new JObject();
                var record=new JObject{{"members",members}};
                bool Has(MemberInfo m,string attribute)=>m.CustomAttributes.Any(a=>a.AttributeType.FullName=="Unity.Properties."+attribute+"Attribute");
                for(var c=t;c!=null&&scripts.Contains(c.Assembly);c=c.BaseType){
                    foreach(var p in c.GetProperties(Instance|BindingFlags.DeclaredOnly).OrderBy(p=>p.MetadataToken)){
                        if(!Has(p,"CreateProperty")||p.GetIndexParameters().Length>0||members[p.Name]!=null||Has(p,"DontCreateProperty"))continue;
                        var getter=p.GetGetMethod(true);
                        var setter=p.GetSetMethod(true);
                        var member=new JObject{{"type",TypeKey(p.PropertyType)}};
                        if(getter!=null)member["get"]=Id(getter);
                        if(setter!=null)member["set"]=Id(setter);
                        members[p.Name]=member;
                    }
                    foreach(var f in c.GetFields(Instance|BindingFlags.DeclaredOnly).OrderBy(f=>f.MetadataToken)){
                        if((!f.IsPublic&&!Has(f,"CreateProperty"))||Has(f,"DontCreateProperty")||members[f.Name]!=null)continue;
                        if(f.FieldType.IsPointer||typeof(Delegate).IsAssignableFrom(f.FieldType))continue;
                        members[f.Name]=new JObject{{"type",TypeKey(f.FieldType)},{"field",true},{"readOnly",f.IsInitOnly}};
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
        }

        void PanelDataCall(string type,string name)
        {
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
