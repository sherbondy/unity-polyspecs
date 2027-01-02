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
        // Collection registration has overloads with a leading owner
        // parameter. It is the closed collection, not the owner, that
        // Unity.Properties registers. Preserve type arguments across the
        // erased List<T> and Dictionary<K,V> runtime implementations.
        string CollectionRegistration(MethodBase method)
        {
            var args=method.GetGenericArguments();
            var value=args.Last();
            Type key=null,container=null;
            string kind=null;
            switch(method.Name){
                case "RegisterArray":
                    container=value.MakeArrayType();kind="array";break;
                case "RegisterList":
                    container=typeof(List<>).MakeGenericType(value);kind="list";break;
                case "RegisterIList":
                    container=args[args.Length-2];kind="list";break;
                case "RegisterHashSet":
                    container=typeof(HashSet<>).MakeGenericType(value);kind="set";break;
                case "RegisterISet":
                    container=args[args.Length-2];kind="set";break;
                case "RegisterDictionary":case "RegisterIDictionary":
                    key=args[args.Length-2];
                    container=method.Name=="RegisterDictionary"?typeof(Dictionary<,>).MakeGenericType(key,value):
                        args[args.Length-3];
                    kind="dictionary";break;
                default:throw new NotSupportedException("Unknown property bag registration: "+method);
            }
            return CollectionSpec(container,kind,key,value).ToString(Newtonsoft.Json.Formatting.None);
        }

        JObject CollectionSpec(Type container,string kind,Type key,Type value)
        {
            var item=key==null?value:typeof(KeyValuePair<,>).MakeGenericType(key,value);
            MayVisit(container,item);
            if(kind!="array")UsesCollections=true;
            var spec=new JObject{{"container",RuntimeKey(container)},{"kind",kind},
                {"value",RuntimeKey(item)},{"shape",ValueShape(item)}};
            if(kind=="list"&&!ClosedFamily(container,typeof(List<>))){
                var list=typeof(IList<>).MakeGenericType(value);
                var collection=typeof(ICollection<>).MakeGenericType(value);
                spec["index"]=new JObject {
                    ["count"]=VirtualSlot(collection.GetMethod("get_Count")),
                    ["get"]=VirtualSlot(list.GetMethod("get_Item")),
                    ["set"]=VirtualSlot(list.GetMethod("set_Item"))
                };
            }
            if(kind=="set"&&!ClosedFamily(container,typeof(HashSet<>))||
                kind=="dictionary"&&!ClosedFamily(container,typeof(Dictionary<,>))){
                // A custom comparer can give the same keys different spellings.
                // Ask the container for membership and enumerate its Keys view.
                var group=key==null?typeof(ICollection<>).MakeGenericType(value):
                    typeof(IDictionary<,>).MakeGenericType(key,value);
                var sequence=typeof(IEnumerable<>).MakeGenericType(key??value);
                var cursor=typeof(IEnumerator<>).MakeGenericType(key??value);
                LinkDisposal();
                int Slot(Type owner,string name)=>VirtualSlot(owner.GetMethod(name,Instance|BindingFlags.DeclaredOnly));
                var access=new JObject{
                    ["contains"]=Slot(group,key==null?"Contains":"ContainsKey"),
                    ["open"]=Slot(sequence,"GetEnumerator"),
                    ["move"]=Slot(typeof(System.Collections.IEnumerator),"MoveNext"),
                    ["current"]=Slot(cursor,"get_Current")
                };
                if(key!=null){
                    access["get"]=Slot(group,"get_Item");
                    access["set"]=Slot(group,"set_Item");
                    access["keys"]=Slot(group,"get_Keys");
                }
                spec["keyed"]=access;
            }
            if(key!=null){
                spec["key"]=ValueShape(key);
                spec["data"]=ValueShape(value);
                MayVisit(item,key);MayVisit(item,value);
            }
            return spec;
        }

        // PropertyBag.GetPropertyBag is lazy. Record the concrete types that
        // can reach a lookup, but do not register them until the first read.
        // This keeps Exists<T> correct and permits explicit bags to take priority.
        readonly HashSet<Type> propertyRequests=new HashSet<Type>();
        readonly HashSet<Type> propertyInspected=new HashSet<Type>();
        bool dynamicBags;

        string PropertyRequest(MethodBase method)
        {
            if(method.IsGenericMethod){
                if(method.Name.StartsWith("Register",StringComparison.Ordinal)&&method.Name!="Register")
                    return CollectionRegistration(method);
                var t=method.GetGenericArguments()[0];
                if(method.Name=="GetPropertyBag"||method.Name=="TryGetPropertyBagForValue"){
                    propertyRequests.Add(t);
                    if(method.Name=="TryGetPropertyBagForValue"&&!t.IsSealed)dynamicBags=true;
                }
                return Quote(RuntimeKey(t));
            }
            if(method.Name=="GetPropertyBag")dynamicBags=true;
            return "null";
        }

        void CaptureCollectionBags()
        {
            if(!readsBags||!dynamicBags&&!visitBags&&propertyRequests.Count==0)return;
            IEnumerable<Type> candidates=propertyRequests;
            if(dynamicBags||visitBags)candidates=candidates.Concat(runtimeSources).Concat(nativeLiterals);
            foreach(var t in candidates.Where(x=>!x.ContainsGenericParameters&&(x.IsArray||x.IsGenericType))
                    .Where(x=>!propertyInspected.Contains(x)).Distinct().OrderBy(RuntimeKey,StringComparer.Ordinal).ToArray()){
                propertyInspected.Add(t);
                string kind;
                Type value,key=null;
                if(t.IsArray){
                    if(t.GetArrayRank()!=1)continue;
                    value=t.GetElementType();
                    if(value.IsPointer||value.IsByRefLike)continue;
                    kind="array";
                }else{
                    var def=t.GetGenericTypeDefinition();
                    var args=t.GetGenericArguments();
                    if(def==typeof(List<>))kind="list";
                    else if(def==typeof(HashSet<>))kind="set";
                    else if(def==typeof(Dictionary<,>)){kind="dictionary";key=args[0];}
                    else if(def==typeof(KeyValuePair<,>)){kind="pair";key=args[0];}
                    else continue;
                    value=args.Last();
                }
                types["$collections"]??=new JObject();
                types["$collections"][RuntimeKey(t)]=CollectionSpec(t,kind,key,value);
            }
        }

        string ReflectedProperty(MethodBase method)
        {
            var pair=method.DeclaringType.GetGenericArguments();
            var args=method.GetParameters();
            if(args.Length!=2||args[1].ParameterType!=typeof(string)||
                args[0].ParameterType!=typeof(FieldInfo)&&args[0].ParameterType!=typeof(PropertyInfo))
                throw new NotSupportedException("Expected a retained FieldInfo or PropertyInfo.");
            MayVisit(pair[0],pair[1]);
            memberRoots.Add(pair[0]);
            typeRequests.Add("$members");
            typeRequests.Add("get_BaseType");
            if(args[0].ParameterType==typeof(FieldInfo))reflectFields=true;
            else reflectProperties=readProperties=writeProperties=true;
            return new JObject{{"container",RuntimeKey(pair[0])},{"value",RuntimeKey(pair[1])},
                {"shape",ValueShape(pair[1])},{"owner",ValueShape(pair[0])}}.ToString(Newtonsoft.Json.Formatting.None);
        }

        bool readsBags;
        internal void CaptureBagEntry(Type t)
        {
            if(!readsBags||t.IsAbstract||t.IsInterface||t.ContainsGenericParameters)return;
            for(var b=t.BaseType;b!=null;b=b.BaseType){
                if(!b.IsGenericType)continue;
                // ReflectedMemberProperty supplies the accessor through its
                // constructor's MemberInfo. User overrides still dispatch.
                if(b.GetGenericTypeDefinition().FullName=="Unity.Properties.ReflectedMemberProperty`2")return;
                if(b.GetGenericTypeDefinition().FullName!="Unity.Properties.Property`2")continue;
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
            if(type.IsGenericType&&!type.ContainsGenericParameters)return RuntimeKey(type);
            return name;
        }

        // A path can begin on a collection without a separate GetPropertyBag
        // call. Keep its closed key/value types for both lookup and conversion.
        void PathTypes(Type root)
        {
            if(root.IsByRef)root=root.GetElementType();
            if(root.IsPointer||root.IsByRefLike||root.ContainsGenericParameters||!propertyRequests.Add(root))return;
            if(root.IsArray)PathTypes(root.GetElementType());
            if(root.IsGenericType)
                foreach(var leaf in root.GetGenericArguments())PathTypes(leaf);
        }

        // Primitive conversion uses the same invariant parser and managed
        // integer implementation as a direct call to TryParse. Preserve the
        // declared generic types when a converter crosses an object boundary.
        string ConversionDescriptor(MethodBase method)
        {
            var args=method.GetGenericArguments();
            if(args.Length!=2)throw new NotSupportedException("Unrecognized converter signature: "+method);
            var pair=new JArray();
            foreach(var t in args){
                var actual=Nullable.GetUnderlyingType(t)??t;
                if(actual.IsEnum){
                    typeRequests.Add("$enums");
                    typeLiterals.Add(actual);
                }
                if(actual.IsPrimitive||actual==typeof(string)||actual==typeof(decimal))UsesNumbers=UsesInt64=true;
                var shape=ValueShape(t);
                shape.Add(RuntimeKey(t));
                pair.Add(shape);
            }
            return pair.ToString(Newtonsoft.Json.Formatting.None);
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
            CaptureCollectionBags();
            // The reflected provider can return an empty bag. A direct
            // GetPropertyBag<T> also works before T has any instances.
            var requested=propertyRequests.Where(t=>!t.ContainsGenericParameters&&!t.IsAbstract&&!t.IsInterface&&
                !t.IsEnum&&!t.IsArray&&!t.IsByRefLike&&!t.IsPointer&&!t.IsByRef&&
                (scripts.Contains(t.Assembly)||ContractAccepts(typeof(System.Collections.IList),t)));
            foreach(var t in receivers.Concat(requested).Distinct().OrderBy(TypeKey,StringComparer.Ordinal).ToArray()){
                if(!sourceTypes.Add(t))continue;
                CaptureBagEntry(t);
                var members=new JObject();
                var record=new JObject{{"members",members}};
                // Match the player's reflected property bag. It visits declared
                // fields and properties together by token, then each base class.
                // Never invoke an attribute or accessor while inspecting a type.
                static bool Valid(Type type)=>!type.IsPointer&&!type.IsByRefLike&&
                    (!type.IsGenericType||type.GetGenericArguments().All(Valid));
                for(var c=t;c!=null&&scripts.Contains(c.Assembly);c=c.BaseType){
                    foreach(var m in c.GetMembers(Instance|BindingFlags.DeclaredOnly)
                        .Where(m=>m is FieldInfo or PropertyInfo).OrderBy(m=>m.MetadataToken)){
                        bool Has(string attribute)=>m.CustomAttributes.Any(a=>a.AttributeType.FullName=="Unity.Properties."+attribute+"Attribute");
                        if(members[m.Name]!=null||Has("DontCreateProperty"))continue;
                        var field=m as FieldInfo;
                        var property=m as PropertyInfo;
                        if(!Has("CreateProperty")&&(field==null||field.IsNotSerialized||
                            !field.IsPublic&&!field.IsDefined(typeof(UnityEngine.SerializeField),false)&&
                            !field.IsDefined(typeof(UnityEngine.SerializeReference),false)))continue;
                        if(property!=null&&(property.GetIndexParameters().Length!=0||property.GetGetMethod(true)==null))continue;
                        var value=field?.FieldType??property.PropertyType;
                        if(!Valid(value))continue;
                        var member=new JObject{{"type",BindingType(value)}};
                        MayVisit(t,value);
                        if(readsBags){
                            member["shape"]=ValueShape(value);
                            if(value.IsArray||value.IsGenericType)PathTypes(value);
                        }
                        if(readsBags&&reflectAttributes)AttributeFacts(m,member);
                        var readOnly=PropertyReadOnly(m);
                        if(field!=null){
                            member["field"]=true;
                            member["readOnly"]=readOnly||field.IsInitOnly;
                        }else{
                            member["get"]=Id(property.GetGetMethod(true));
                            if(!readOnly&&property.GetSetMethod(true) is MethodInfo setter)member["set"]=Id(setter);
                        }
                        members[m.Name]=member;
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
                if(!members.HasValues&&record.Count==1){
                    bool request=readsBags&&(dynamicBags||visitBags||propertyRequests.Contains(t));
                    if(!request||!scripts.Contains(t.Assembly)&&!ContractAccepts(typeof(System.Collections.IList),t))continue;
                }
                if(types["$sources"]==null)types["$sources"]=new JObject();
                types["$sources"][TypeKey(t)]=record;
            }
            CaptureCollectionBags();
            LinkVisitors();
        }

        void PanelDataCall(string type,string name)
        {
            if(type=="Unity.Properties.PropertyPath"||type=="Unity.Properties.PropertyPathPart")UsesValueContracts=true;
            if(type=="Unity.Properties.PropertyContainer"&&name is "GetValue" or "TryGetValue" or "SetValue" or "TrySetValue")
                readsBags=UsesValueContracts=UsesNumbers=UsesInt64=true;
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
                if(info.binding is Unity.Localization.LocalizedReference reference&&
                   (reference is Unity.Localization.LocalizedString||ScriptCompiler.AssetReference(reference.GetType()))){
                    if(node["bindings"]==null)node["bindings"]=new JArray();
                    ((JArray)node["bindings"]).Add(new JObject{{"id",info.bindingId.ToString()},
                        {"localized",Value(reference,path,1)}});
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
