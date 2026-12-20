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
        // BaseField<T>.value calls a virtual SetValueWithoutNotify. A
        // custom control often updates a second label or meter there. Keep
        // the actual closed value type and dispatch through the player slot
        // even when the caller only sees INotifyValueChanged<T>.
        string FieldContract(Type field)
        {
            UsesValueContracts=true;
            var value=field.GetGenericArguments()[0];
            const BindingFlags all=BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic;
            string Slot(string name,params Type[] args)
            {
                var m=field.GetMethod(name,all,null,args,null);
                if(m==null||!m.IsVirtual||m.IsFinal)return "-1";
                return VirtualSlot(m).ToString(System.Globalization.CultureInfo.InvariantCulture);
            }
            return "{type:"+Quote(TypeKey(value))+",initial:"+Default(value)+
                ",setter:"+Slot("SetValueWithoutNotify",value)+",equals:"+Slot("EqualsCurrentValue",value)+
                ",before:"+Slot("GetValueBeforeChange")+",mixed:"+Slot("UpdateMixedValueContent")+"}";
        }

        // An EnumField can receive any boxed enum. Keep Unity's own
        // declaration order and InspectorName / Obsolete handling without
        // shipping the Editor type database or assuming sequential values.
        bool panelEnums;
        internal JToken EnumBits(Enum value)
        {
            var scalar=Enum.GetUnderlyingType(value.GetType());
            if(scalar==typeof(long)||scalar==typeof(ulong)){
                UsesInt64=true;
                var bits=scalar==typeof(ulong)?Convert.ToUInt64(value):unchecked((ulong)Convert.ToInt64(value));
                return new JArray((uint)bits,(uint)(bits>>32));
            }
            return new JValue(Convert.ToInt64(value));
        }
        internal void CaptureEnumField(UIE.EnumField field,JObject node)
        {
            UsesValueContracts=panelEnums=true;
            if(field.value==null)return;
            var t=field.value.GetType();
            runtimeSources.Add(t);
            EnumTable(t);
            node["enumType"]=RuntimeKey(t);
            node["selection"]=EnumBits(field.value);
            const BindingFlags all=BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic;
            if(typeof(UIE.EnumField).GetProperty("includeObsoleteValues",all)?.GetValue(field) is true)
                node["includeObsolete"]=true;
        }
        void PanelEnumTables()
        {
            if(!panelEnums)return;
            var menu=new JObject();
            const BindingFlags all=BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic;
            var info=typeof(UIE.EnumField).GetField("m_EnumData",all);
            foreach(var t in runtimeSources.Where(x=>x.IsEnum&&!x.ContainsGenericParameters).OrderBy(RuntimeKey,StringComparer.Ordinal)){
                var first=Enum.GetValues(t).Cast<Enum>().FirstOrDefault();
                var choices=new JArray();
                menu[RuntimeKey(t)]=choices;
                if(first==null)continue;
                var field=new UIE.EnumField();
                // Read both filters. Obsolete entries can use different
                // captions when visible and must preserve their real value.
                for(int pass=0;pass<2;pass++){
                    field.Init(first,pass==1);
                    var saved=info?.GetValue(field);
                    if(!(info?.FieldType.GetField("values",all)?.GetValue(saved) is Enum[] values)||
                       !(info.FieldType.GetField("displayNames",all)?.GetValue(saved) is string[] labels)||
                       labels.Length!=values.Length)
                        throw new NotSupportedException("The Editor did not expose enum menu data for "+t.FullName+".");
                    var entries=new JArray();
                    for(int i=0;i<values.Length;i++)entries.Add(new JArray(labels[i],EnumBits(values[i])));
                    if(pass==1&&JToken.DeepEquals(entries,choices[0]))continue;
                    choices.Add(entries);
                }
            }
            types["$enumChoices"]=menu;
        }

        // A UXML declaration can be the only call site of the constructor.
        // Treat it just like newobj in game code, using the player image.
        internal int PanelConstructor(Type type)
        {
            IncludeModule(type.Assembly);
            scripts.Add(type.Assembly);
            var player=PlayerType(type);
            if(!Observe(player))throw new NotSupportedException("Cannot construct UXML element "+type.FullName+" in this player.");
            var ctor=player.GetConstructor(Instance,null,Type.EmptyTypes,null);
            if(ctor==null)throw new NotSupportedException("Use a parameterless UXML constructor on "+type.FullName+".");
            EnsureInitializer(player);
            return Id(ctor);
        }
        readonly HashSet<Type> panelParts=new HashSet<Type>();
        internal void RequirePanelComponent(Type type)
        {
            RequirePanelData();
            IncludeModule(type.Assembly);
            scripts.Add(type.Assembly);
            var player=PlayerType(type);
            if(!panelParts.Add(player))return;
            var contract=player.GetInterfaces().FirstOrDefault(x=>x.FullName=="UnityEngine.UIElements.IVisualElementComponent");
            if(contract==null||!player.IsValueType||!Observe(player))
                throw new NotSupportedException("Expected a visual element component struct, got "+type.FullName+".");
            EnsureInitializer(player);
            // Unity's source generator supplies per-type validation, component
            // requirements and typed callback wrappers. Root those methods
            // on demand, including for components only instantiated by UXML.
            var info=player.GetInterfaceMap(contract);
            var entry=new JObject{{"name",player.Name}};
            var attr=type.GetCustomAttributes(false).FirstOrDefault(a=>a.GetType().FullName=="UnityEngine.UIElements.VisualElementComponentAttribute");
            if(attr?.GetType().GetField("name")?.GetValue(attr) is string label&&!string.IsNullOrEmpty(label))entry["name"]=label;
            var slots=new Dictionary<string,string>{
                {"__RegisterComponentCallbacks","register"},{"__UnregisterComponentCallbacks","unregister"},
                {"__ValidateOwnerType","validate"},{"__GetComponentChangedDispatcher","change"},
                {"__ResolveComponentRequirements","requires"},{"__GetComponentCreateInstanceFactory","create"},
                {"__InvokeComponentAdded","added"},{"__InvokeComponentRemoved","removed"},
                {"__GetComponentResourceReleaseHandler","release"}
            };
            for(int i=0;i<info.InterfaceMethods.Length;i++){
                if(!slots.TryGetValue(info.InterfaceMethods[i].Name,out var key))continue;
                var target=info.TargetMethods[i];
                if(target.DeclaringType==contract||target.IsAbstract)continue;
                entry[key]=Id(target);
            }
            types["$panelComponents"]??=new JObject();
            types["$panelComponents"][TypeKey(player)]=entry;
        }

        internal int PanelSetter(MethodInfo method)
        {
            var player=PlayerMethod(method);
            if(!ScriptBody(player.DeclaringType))throw new NotSupportedException("Cannot assign "+method.Name+" in this player.");
            return Id(player);
        }
    }

    internal sealed partial class SceneCompiler
    {
        const BindingFlags ElementFlags=BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic;
        static readonly PropertyInfo UxmlSource=typeof(UIE.VisualElement).GetProperty("visualElementAsset",ElementFlags);

        static object UxmlData(UIE.VisualElement element)
        {
            var asset=UxmlSource?.GetValue(element);
            return asset?.GetType().GetProperty("serializedData",ElementFlags)?.GetValue(asset);
        }

        // Each enclosing instance has its own list. Unity deserializes the
        // inner overrides first, then applies the outer overrides. A name or
        // leaf ID alone cannot distinguish two clones of the same template.
        static IEnumerable<object> ElementOverrides(UIE.VisualElement element)
        {
            var source=UxmlSource?.GetValue(element);
            if(source==null)yield break;
            int Id(object asset)=>(int)asset.GetType().GetProperty("id",ElementFlags).GetValue(asset);
            var ids=new List<int>{Id(source)};
            for(var p=element.parent;p!=null;p=p.parent){
                if(!(p is UIE.TemplateContainer))continue;
                var template=UxmlSource.GetValue(p);
                var list=template?.GetType().GetProperty("serializedDataOverrides",ElementFlags);
                if(list==null)continue;
                if(list.GetValue(template) is System.Collections.IEnumerable rows){
                    foreach(var row in rows){
                        var t=row.GetType();
                        var address=t.GetField("m_ElementIdsPath",ElementFlags);
                        if(address==null)throw new NotSupportedException("Cannot resolve template overrides in this Unity version.");
                        if(address.GetValue(row) is IEnumerable<int> route&&ids.SequenceEqual(route))yield return row;
                    }
                }
                ids.Insert(0,Id(template));
            }
        }

        void CaptureElementFactory(UIE.VisualElement element,JObject node,string path)
        {
            var type=element.GetType();
            var native=type;
            while(native.Assembly!=typeof(UIE.VisualElement).Assembly)native=native.BaseType;
            var factory=new JObject{{"type",TypeKey(native)},{"ctor",scripts.PanelConstructor(type)}};
            node["factory"]=factory;
            var setters=new JArray();
            ElementAssignments(type,UxmlData(element),path,setters);
            foreach(var row in ElementOverrides(element)){
                var value=row.GetType().GetField("m_SerializedData",ElementFlags)?.GetValue(row);
                ElementAssignments(type,value,path,setters);
            }
            if(setters.Count>0)factory["set"]=setters;
        }

        bool CapturePanelComponents(UIE.VisualElement element,JObject node,string path)
        {
            var source=UxmlSource?.GetValue(element);
            if(!(source?.GetType().GetProperty("componentData",ElementFlags)?.GetValue(source)
                is System.Collections.IList components)||components.Count==0)return false;
            var slots=new JArray();
            var assignments=new Dictionary<Type,JArray>();
            void Save(object saved,bool replace)
            {
                var type=saved?.GetType().DeclaringType;
                if(type==null)throw new NotSupportedException("Missing UXML component data on "+element.name+".");
                if(!assignments.TryGetValue(type,out var values)){
                    if(replace)return;
                    scripts.RequirePanelComponent(type);
                    assignments[type]=values=new JArray();
                    slots.Add(new JObject{{"type",TypeKey(type)},{"set",values}});
                }
                ElementAssignments(type,saved,path,values);
            }
            foreach(var item in components)Save(item,false);
            foreach(var row in ElementOverrides(element))
                if(row.GetType().GetField("m_ComponentOverrides",ElementFlags)?.GetValue(row) is System.Collections.IEnumerable changes)
                    foreach(var item in changes)Save(item,true);
            node["components"]=slots;
            return true;
        }

        void ElementAssignments(Type type,object saved,string path,JArray setters)
        {
            if(saved==null)return;
            // Read only assignments Unity's generated Deserialize would issue.
            // A default-value flag must not trigger a property setter. Apply
            // inherited fields before the leaf class, in generated field order.
            var chain=new Stack<Type>();
            for(var t=saved.GetType();t!=null&&t.Assembly!=typeof(UIE.VisualElement).Assembly;t=t.BaseType)
                chain.Push(t);
            const string suffix="_UxmlAttributeFlags";
            while(chain.Count!=0){
                var t=chain.Pop();
                var owner=t.DeclaringType;
                if(owner==null||!owner.IsAssignableFrom(type))throw new NotSupportedException("Check UXML data for "+type.FullName+".");
                const BindingFlags declared=ElementFlags|BindingFlags.DeclaredOnly;
                foreach(var flag in t.GetFields(declared).OrderBy(f=>f.MetadataToken)){
                    if(!flag.Name.EndsWith(suffix,StringComparison.Ordinal))continue;
                    var active=flag.GetValue(saved);
                    if((Convert.ToInt32(active)&Convert.ToInt32(Enum.Parse(flag.FieldType,"OverriddenInUxml")))==0)continue;
                    var name=flag.Name.Substring(0,flag.Name.Length-suffix.Length);
                    var field=t.GetField(name,declared);
                    var property=owner.GetProperty(name,declared);
                    var setter=property?.GetSetMethod(true);
                    var target=owner.GetField(name,declared);
                    if(field==null||setter==null&&(target==null||target.IsInitOnly))
                        throw new NotSupportedException("No writable UXML member "+owner.FullName+"."+name+".");
                    var value=field.GetValue(saved);
                    var expected=property?.PropertyType??target.FieldType;
                    if(value!=null&&!expected.IsInstanceOfType(value))
                        throw new NotSupportedException("Check conversion of UXML member "+owner.FullName+"."+name+" from "+field.FieldType+".");
                    setters.Add(new JArray(setter!=null?(JToken)scripts.PanelSetter(setter):name,
                        Value(value,path+"."+name,0)));
                }
            }
        }
    }
}
