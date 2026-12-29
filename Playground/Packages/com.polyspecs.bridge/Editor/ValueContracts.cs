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
        static string RuntimeKey(Type t)=>t.IsByRef?RuntimeKey(t.GetElementType()):t.IsArray?RuntimeKey(t.GetElementType())+"["+new string(',',t.GetArrayRank()-1)+"]":
            t.IsGenericType&&!t.ContainsGenericParameters&&TypeKey(t)==TypeKey(t.GetGenericTypeDefinition())?
                TypeKey(t.GetGenericTypeDefinition())+"<"+string.Join(",",t.GetGenericArguments().Select(RuntimeKey))+">":TypeKey(t);
        string EnumTable(Type t)
        {
            var key=TypeKey(t);
            types["$enums"]??=new JObject();
            if(types["$enums"][key]==null){
                var table=new JObject();
                foreach(var value in Enum.GetValues(t))
                    table[Convert.ToDecimal(value,CultureInfo.InvariantCulture).ToString(CultureInfo.InvariantCulture)]=value.ToString();
                types["$enums"][key]=table;
                types["$enumStorage"]??=new JObject();
                types["$enumStorage"][key]=TypeKey(Enum.GetUnderlyingType(t));
                if(Enum.GetUnderlyingType(t)==typeof(ulong)){
                    types["$unsigned"]??=new JObject();types["$unsigned"][key]=true;
                }
                if(t.IsDefined(typeof(FlagsAttribute),false)){
                    types["$flags"]??=new JObject();
                    var masks=new JArray();
                    foreach(var value in Enum.GetValues(t).Cast<object>().Reverse()){
                        ulong bits=Enum.GetUnderlyingType(t)==typeof(ulong)?Convert.ToUInt64(value):unchecked((ulong)Convert.ToInt64(value));
                        if(bits!=0)masks.Add(new JArray((uint)bits,(uint)(bits>>32),value.ToString()));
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

        void ObjectSlot(string name)
        {
            UsesValueContracts=true;
            types["$objectSlots"]??=new JObject();
            if(types["$objectSlots"][name]!=null)return;
            var method=typeof(object).GetMethod(name,name=="Equals"?new[]{typeof(object)}:Type.EmptyTypes);
            types["$objectSlots"][name]=VirtualSlot(method);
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
            if(owner==typeof(UnityEngine.Object)&&(name=="Equals"||name=="GetHashCode"))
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
            var links=new JObject();
            var names=new JObject();
            var delegates=runtimeTargets.Where(t=>typeof(Delegate).IsAssignableFrom(t)).Select(RuntimeKey).Distinct().OrderBy(x=>x,StringComparer.Ordinal).ToArray();
            if(delegates.Length>0)types["$delegates"]=new JArray(delegates);
            var tests=ContractForms(runtimeTargets).Where(t=>t!=typeof(object)).ToArray();
            foreach(var type in runtimeSources.Concat(receivers).Concat(sceneTypes).Append(typeof(string)).Distinct().OrderBy(RuntimeKey,StringComparer.Ordinal)){
                var id=RuntimeKey(type);
                if(TypeKey(type)!=id)names[id]=TypeKey(type);
                var targets=tests.Where(t=>t!=type&&t.IsAssignableFrom(type))
                    .Select(RuntimeKey).Where(target=>target!=id)
                    .Concat(links[id]?.Values<string>()??Enumerable.Empty<string>())
                    .Distinct().OrderBy(x=>x,StringComparer.Ordinal).ToArray();
                if(targets.Length>0)links[id]=new JArray(targets);
            }
            PanelEnumTables();
            if(links.Count!=0)types["$assign"]=links;
            if(names.Count!=0)types["$aliases"]=names;
        }
    }
}
