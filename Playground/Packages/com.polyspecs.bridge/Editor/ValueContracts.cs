using System;
using System.Collections.Generic;
using System.Linq;
using System.Globalization;
using System.Reflection;
using Newtonsoft.Json.Linq;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        // Keep the closed signature at object boundaries, including generic
        // arguments that share a native implementation (e.g. List<T>).
        readonly HashSet<Type> testedContracts=new HashSet<Type>();
        readonly HashSet<Type> runtimeTargets=new HashSet<Type>();
        readonly HashSet<Type> runtimeSources=new HashSet<Type>();
        internal bool UsesValueContracts {get;private set;}
        // Asset references cross the same object boundary as factory
        // results. The concrete type may appear only in the scene (a
        // Texture2D assigned to a Texture field, for example).
        internal void AssetType(Type type)
        {
            if(typeof(UnityEngine.Object).IsAssignableFrom(type)&&
               !typeof(UnityEngine.Component).IsAssignableFrom(type)&&
               !type.Assembly.GetName().Name.StartsWith("UnityEditor",StringComparison.Ordinal))
                runtimeSources.Add(PlayerType(type));
        }
        static string RuntimeKey(Type t)=>t.IsByRef?RuntimeKey(t.GetElementType()):t.IsArray?RuntimeKey(t.GetElementType())+"["+new string(',',t.GetArrayRank()-1)+"]":
            t.IsGenericType&&!t.ContainsGenericParameters&&TypeKey(t)==TypeKey(t.GetGenericTypeDefinition())?
                TypeKey(t.GetGenericTypeDefinition())+"<"+string.Join(",",t.GetGenericArguments().Select(RuntimeKey))+">":TypeKey(t);
        // Mono can read literal fields of a nested generic enum but
        // cannot allocate an array of the open type. GetNames preserves
        // the unsigned storage order including aliases and negative flags.
        internal static object[] EnumConstants(Type t,string[] names=null)
        {
            if(!t.ContainsGenericParameters)return Enum.GetValues(t).Cast<object>().ToArray();
            const BindingFlags literal=BindingFlags.Public|BindingFlags.Static;
            return (names??Enum.GetNames(t)).Select(key=>t.GetField(key,literal).GetRawConstantValue()).ToArray();
        }
        string EnumTable(Type t)
        {
            var key=TypeKey(t);
            types["$enums"]??=new JObject();
            if(types["$enums"][key]==null){
                var table=new JObject();
                var constants=EnumConstants(t);
                string Render(object value)=>t.ContainsGenericParameters?Enum.GetName(t,value):value.ToString();
                foreach(var value in constants)
                    table[Convert.ToDecimal(value,CultureInfo.InvariantCulture).ToString(CultureInfo.InvariantCulture)]=Render(value);
                types["$enums"][key]=table;
                types["$enumStorage"]??=new JObject();
                types["$enumStorage"][key]=TypeKey(Enum.GetUnderlyingType(t));
                if(Enum.GetUnderlyingType(t)==typeof(ulong)){
                    types["$unsigned"]??=new JObject();types["$unsigned"][key]=true;
                }
                if(t.IsDefined(typeof(FlagsAttribute),false)){
                    types["$flags"]??=new JObject();
                    var masks=new JArray();
                    foreach(var value in constants.Reverse()){
                        ulong bits=Enum.GetUnderlyingType(t)==typeof(ulong)?Convert.ToUInt64(value):unchecked((ulong)Convert.ToInt64(value));
                        if(bits!=0)masks.Add(new JArray((uint)bits,(uint)(bits>>32),Render(value)));
                    }
                    types["$flags"][key]=masks;
                }
            }
            return key;
        }
        // Early Unity 6 Editors do not expose EntityId. Inspect the actual
        // return type before referring to a field or compiling its methods.
        static readonly Type EntityType=typeof(UnityEngine.Object).GetMethod("GetEntityId",Type.EmptyTypes)?.ReturnType;
        internal static readonly bool WideEntityIds =
            EntityType?.GetField("m_rawData",BindingFlags.NonPublic|BindingFlags.Instance)?.FieldType==typeof(ulong);

        // Constrained calls, comparisons and boxing must all resolve the
        // same CLR slot. The default binder can admit wider parameters or
        // an unrelated generic overload such as GetHashCode<T>().
        static MethodInfo ValueMethod(Type t,string name,Type[] signature,bool requireObjectOverride)
        {
            foreach(var method in t.GetMethods(BindingFlags.DeclaredOnly|BindingFlags.Instance|BindingFlags.Public)){
                if(method.Name!=name||method.IsGenericMethod)continue;
                if(requireObjectOverride&&(!method.IsVirtual||method.GetBaseDefinition().DeclaringType!=typeof(object)))continue;
                var args=method.GetParameters();
                if(args.Length==signature.Length&&args.Select(p=>p.ParameterType).SequenceEqual(signature))
                    return method;
            }
            return null;
        }
        static bool ValueTypeDefault(Type t,string name)
        {
            if(!t.IsValueType||t.IsEnum||Nullable.GetUnderlyingType(t)!=null)return false;
            var signature=name=="GetHashCode"?Type.EmptyTypes:new[]{typeof(object)};
            return ValueMethod(t,name,signature,true)==null;
        }
        // Many Unity structs override ValueType through ordinary player IL.
        // Discover the closed override even when the only call is indirect
        // through a collection or an object reference. Use the same slot for
        // a native binding, without introducing a managed method or proxy.
        void RetainUnityComparer(Type value,string name)
        {
            if(value==null||!value.IsValueType||value.IsEnum||value.IsGenericType||
                value.Assembly!=typeof(UnityEngine.Vector3).Assembly)return;
            var key=RuntimeKey(value);
            string op=name=="GetHashCode"?"hash":name=="CompareTo"?"order":"equal";
            if(types["$valueOps"]?[key]?[op]!=null)return;
            var parameter=op=="hash"?Type.EmptyTypes:new[]{value};
            var method=ValueMethod(value,name,parameter,op=="hash");
            if(method==null)return;
            bool il=EngineValueBody(method);
            if(!il){
                // Scalar math structs have a direct runtime representation.
                // Methods that require an optional module use the module's
                // own typed route, registered alongside that module.
                if(value!=typeof(UnityEngine.Vector2)&&value!=typeof(UnityEngine.Vector3)&&
                    value!=typeof(UnityEngine.Quaternion)&&value!=typeof(UnityEngine.Vector4)&&
                    value!=typeof(UnityEngine.Color)&&value!=typeof(UnityEngine.Color32)&&
                    value!=typeof(UnityEngine.Pose))return;
                if(!bindings.TryGetValue(TypeKey(value),out var names)||!names.Split(' ').Contains(name))return;
                if(value==typeof(UnityEngine.Vector4))UsesValues=true;
            }
            types["$valueOps"]??=new JObject();
            types["$valueOps"][key]??=new JObject();
            types["$valueOps"][key][op]=il?Id(method):-1;
        }
        // ValueType follows instance fields, including private fields.
        // Store only layouts whose default equality or hashing is reachable.
        // Nested references dispatch through Object, never IEquatable<T>.
        readonly HashSet<Type> recordedEquality=new HashSet<Type>();
        void RetainRecordFields(Type t)
        {
            if(!t.IsValueType||t.IsPrimitive||t.IsEnum||t.ContainsGenericParameters||t.IsByRefLike||
                !Compiles(t)||!recordedEquality.Add(t))return;
            if(!ValueTypeDefault(t,"Equals")&&!ValueTypeDefault(t,"GetHashCode"))return;
            var values=new JArray();
            foreach(var field in t.GetFields(BindingFlags.Instance|BindingFlags.NonPublic|BindingFlags.Public)
                .OrderBy(f=>f.MetadataToken)){
                string member=ValueMember(field);
                var value=Nullable.GetUnderlyingType(field.FieldType)??field.FieldType;
                if(!value.IsValueType){
                    values.Add(new JArray(member));
                    continue;
                }
                var key=RuntimeKey(value);
                int tag=field.FieldType!=value?0:value.IsPrimitive||value.IsEnum?1:2;
                values.Add(new JArray(member,key,tag));
                if(value.IsEnum)EnumTable(value);
                if(value==typeof(long)||value==typeof(ulong))UsesInt64=true;
                if(value==typeof(decimal))UsesDecimal=UsesInt64=true;
                if(!value.IsPrimitive&&!value.IsEnum){
                    TrackValue(value);
                    Observe(value);
                    RetainUnityComparer(value,"GetHashCode");
                    RetainUnityComparer(value,"Equals");
                    RetainRecordFields(value);
                }
            }
            types["$valueFields"]??=new JObject();
            types["$valueFields"][RuntimeKey(t)]=values;
        }
        void RetainBoxedComparers(Type value)
        {
            if(types["$objectSlots"]?["Equals"]!=null||types["$objectSlots"]?["GetHashCode"]!=null)
                RetainRecordFields(value);
            if(types["$objectSlots"]?["Equals"]!=null)RetainUnityComparer(value,"Equals");
            if(types["$objectSlots"]?["GetHashCode"]!=null)RetainUnityComparer(value,"GetHashCode");
        }
        void ObjectSlot(string name)
        {
            UsesValueContracts=true;
            types["$objectSlots"]??=new JObject();
            if(types["$objectSlots"][name]!=null)return;
            var method=typeof(object).GetMethod(name,name=="Equals"?new[]{typeof(object)}:Type.EmptyTypes);
            types["$objectSlots"][name]=VirtualSlot(method);
            if(name=="Equals"||name=="GetHashCode")
                foreach(var type in runtimeSources.OrderBy(RuntimeKey,StringComparer.Ordinal).ToArray())
                {
                    RetainUnityComparer(type,name);
                    RetainRecordFields(type);
                }
            if(name=="GetHashCode"&&WideEntityIds){
                // Object hashes use the Editor's own EntityId implementation,
                // including its version bits, even through System.Object slots.
                runtimeTargets.Add(typeof(UnityEngine.Object));
                RequestContract(typeof(UnityEngine.Object));
                types["$entityHash"]=Id(EntityType.GetMethod(name,Type.EmptyTypes));
            }
        }
        void ContractCall(MethodBase method,Type owner,string name)
        {
            if(owner==typeof(UnityEngine.Object)&&(name=="Equals"||name=="GetHashCode"||name=="ToString"))
                ObjectSlot(name);
            if(owner==typeof(string)&&name=="GetHashCode")UsesValueContracts=true;
            if(owner==typeof(object)||owner==typeof(ValueType)){
                if(name!=".ctor")UsesValueContracts=true;
                if(name=="ToString"||name=="Equals"||name=="GetHashCode")ObjectSlot(name);
            }
            if((owner==typeof(string)||owner==typeof(System.Text.StringBuilder)||owner==typeof(UnityEngine.Debug))&&
                method.GetParameters().Any(p=>p.ParameterType==typeof(object)||p.ParameterType==typeof(object[])))
                ObjectSlot("ToString");
            if(owner.IsGenericType&&owner.Namespace=="System.Collections.Generic"&&owner.GetGenericArguments()[0]==typeof(object)){
                ObjectSlot("Equals");ObjectSlot("GetHashCode");
            }
        }
        // A reflected argument and System.Array.GetValue both cross an
        // object boundary. Record the target's nullability and element kind.
        JArray ValueShape(Type type)
        {
            UsesValueContracts=true;
            if(type.IsByRef)type=type.GetElementType();
            var inner=Nullable.GetUnderlyingType(type);
            var target=inner??type;
            if(target.IsEnum)EnumTable(target);
            if(target==typeof(long)||target==typeof(ulong))UsesInt64=true;
            if(target==typeof(decimal))UsesDecimal=UsesInt64=true;
            if(target.IsValueType){
                runtimeSources.Add(target);
                if(NumericData(target))Observe(target);
            }
            else runtimeTargets.Add(target);
            return new JArray(RuntimeKey(target),inner!=null?2:target.IsValueType?1:0);
        }
        string ValueContract(string op,Type t,string source)
        {
            if(t.IsByRefLike||t.IsPointer||t.ContainsGenericParameters)
                throw new NotSupportedException("An object boundary requires a closed, boxable type: "+t);
            if(op=="box"&&!t.IsValueType)return source;
            UsesValueContracts=true;
            var underlying=Nullable.GetUnderlyingType(t);
            var target=underlying??t;
            var key=Quote(RuntimeKey(target));
            if(t.IsValueType){
                if(target.IsEnum)EnumTable(target);
                if(target==typeof(long)||target==typeof(ulong))UsesInt64=true;
                if(target==typeof(decimal))UsesDecimal=UsesInt64=true;
                Observe(target);
                if(op=="box"){
                    runtimeSources.Add(target);
                    RetainBoxedComparers(target);
                    if(NumericData(target))Observe(target);
                    return "R.boxes.wrap("+key+","+source+")";
                }
                if(op=="unbox"||op=="unbox.any")
                    return "R.boxes.read("+key+","+source+","+(underlying!=null?"true":"false")+
                        (op=="unbox"?",true":"")+")";
            }
            RequestContract(target);
            if(op=="isinst")testedContracts.Add(target);
            runtimeTargets.Add(target);
            string cast="R.boxes.test("+source+","+key;
            return cast+(op=="isinst"?")":",true)");
        }
        string TypeTag(Type type,string value,bool preserve=false)
        {
            runtimeSources.Add(type);
            if(type.IsArray){
                types["$elements"]??=new JObject();
                types["$elements"][RuntimeKey(type)]=ValueShape(type.GetElementType());
            }
            UsesValueContracts=true;
            return "R.boxes.tag("+value+","+Quote(RuntimeKey(type))+(preserve?",true)":")");
        }
        // Use the player's CLR type system to compute assignment
        // compatibility, including inheritance and variant interfaces.
        bool usesObjectLists;
        void FinishValueContracts()
        {
            ArrayLayouts();
            if(!UsesValueContracts)return;
            // IList exposes objects to ListView. Keep the closed element
            // type for selection, controller resizing and boxed defaults.
            if(UsesLists||usesObjectLists){
                foreach(var list in runtimeSources.Where(t=>t.IsGenericType&&!t.ContainsGenericParameters&&
                    t.GetGenericTypeDefinition()==typeof(List<>)).OrderBy(RuntimeKey,StringComparer.Ordinal).ToArray()){
                    types["$elements"]??=new JObject();
                    types["$elements"][RuntimeKey(list)]=ValueShape(list.GetGenericArguments()[0]);
                }
            }
            // A UXML element, built-in control part or dispatched input
            // event can reach isinst/castclass without ever passing through
            // a newobj instruction in the retained managed call graph.
            // Retain only the assignments with an actual cast target.
            if(UsesToolkit){
                var ve=typeof(UnityEngine.UIElements.VisualElement);
                var evt=typeof(UnityEngine.UIElements.EventBase);
                foreach(var type in ve.Assembly.GetTypes()){
                    if(type.IsAbstract||type.ContainsGenericParameters||!type.IsVisible)continue;
                    if(ve.IsAssignableFrom(type)||evt.IsAssignableFrom(type))runtimeSources.Add(type);
                }
            }
            var links=new JObject();
            var names=new JObject();
            // The wire key loses UnityEngine's prefix. Keep the actual type
            // for objects that can reach string conversion, including
            // user components and assets from other namespaces.
            var labels=types["$objectSlots"]?["ToString"]==null?null:new JObject();
            var delegates=runtimeTargets.Where(t=>typeof(Delegate).IsAssignableFrom(t)).Select(RuntimeKey).Distinct().OrderBy(x=>x,StringComparer.Ordinal).ToArray();
            if(delegates.Length>0)types["$delegates"]=new JArray(delegates);
            var tests=new ContractIndex(ContractForms(runtimeTargets).Where(t=>t!=typeof(object)));
            foreach(var type in runtimeSources.Concat(receivers).Concat(sceneTypes).Append(typeof(string)).Distinct().OrderBy(RuntimeKey,StringComparer.Ordinal)){
                var id=RuntimeKey(type);
                if(TypeKey(type)!=id)names[id]=TypeKey(type);
                if(labels!=null&&!type.ContainsGenericParameters&&typeof(UnityEngine.Object).IsAssignableFrom(type))
                    labels[id]=PublicName(type.FullName);
                var targets=tests.Matches(type)
                    .Select(RuntimeKey).Where(target=>target!=id)
                    .Concat(links[id]?.Values<string>()??Enumerable.Empty<string>())
                    .Distinct().OrderBy(x=>x,StringComparer.Ordinal).ToArray();
                if(targets.Length>0)links[id]=new JArray(targets);
            }
            PanelEnumTables();
            if(links.Count!=0)types["$assign"]=links;
            if(names.Count!=0)types["$aliases"]=names;
            if(labels?.Count>0)types["$objectNames"]=labels;
        }
    }
}
