using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesComparisons {get;private set;}

        // Dispatch to the closed interfaces implemented by application code.
        // The collection, the comparer and a boxed struct may all have
        // different receivers. No reflection is needed at run time.
        void ComparisonSlots(Type entry,bool order,bool custom)
        {
            UsesComparisons=UsesCollections=UsesValueContracts=true;
            if(entry==typeof(ulong)||entry==typeof(long))UsesInt64=true;
            var key=RuntimeKey(entry);
            types["$comparisons"]??=new JObject();
            types["$comparisons"][key]??=new JObject();
            var slots=(JObject)types["$comparisons"][key];
            // Nullable entries are represented by null or the actual T.
            // Retain T's own closed contracts as well as a custom comparer
            // that accepts nullable values. Enums compare by storage width.
            if(Nullable.GetUnderlyingType(entry) is Type value){
                slots["nullable"]=RuntimeKey(value);
                ComparisonSlots(value,order,false);
            }
            if(entry.IsEnum){
                var storage=Enum.GetUnderlyingType(entry);
                slots["numeric"]=RuntimeKey(storage);
                if(storage==typeof(long)||storage==typeof(ulong))UsesInt64=true;
            }
            // The default ValueType methods compare fields, even when the
            // runtime uses an untagged value record (e.g. a ray).
            if(!order&&ValueTypeDefault(entry,"GetHashCode"))
                slots["record"]=true;
            if(!order)RetainRecordFields(entry);
            if(order)RetainUnityComparer(entry,"CompareTo");
            else{
                RetainUnityComparer(entry,"Equals");
                RetainUnityComparer(entry,"GetHashCode");
            }
            void BindMember(string field,Type open,string method)
            {
                if(slots[field]!=null)return;
                var contract=open.MakeGenericType(entry);
                var member=contract.GetMethods().Single(x=>x.Name==method);
                slots[field]=VirtualSlot(member);
            }
            if(custom){
                if(order)BindMember("order",typeof(IComparer<>),"Compare");
                else{
                    BindMember("equal",typeof(IEqualityComparer<>),"Equals");
                    BindMember("hash",typeof(IEqualityComparer<>),"GetHashCode");
                }
            }
            if(order){
                if(ContractAccepts(typeof(IComparable<>).MakeGenericType(entry),entry))
                    BindMember("compareTo",typeof(IComparable<>),"CompareTo");
                else if(!entry.IsSealed||Compiles(entry)&&ContractAccepts(typeof(IComparable),entry))
                    slots["legacy"]=VirtualSlot(typeof(IComparable).GetMethod("CompareTo"));
            }else{
                if(ContractAccepts(typeof(IEquatable<>).MakeGenericType(entry),entry))
                    BindMember("equatable",typeof(IEquatable<>),"Equals");
                if(Compiles(entry)||entry==typeof(object)||entry.IsInterface){
                    ObjectSlot("Equals");
                    ObjectSlot("GetHashCode");
                }
            }
        }
        static bool ClosedFamily(Type type,Type open)=>type.IsGenericType&&type.GetGenericTypeDefinition()==open;
        string ComparisonCall(Type owner,string name,string receiver,string args)
        {
            if(ClosedFamily(owner,typeof(IEquatable<>))&&name=="Equals"||
               ClosedFamily(owner,typeof(IComparable<>))&&name=="CompareTo"){
                var value=owner.GetGenericArguments()[0];
                ComparisonSlots(value,name=="CompareTo",false);
                return "R.comparisons.typed("+Quote(RuntimeKey(value))+","+(name=="CompareTo"?"true":"false")+
                    ","+receiver+",..."+args+")";
            }
            if(owner==typeof(IComparable)&&name=="CompareTo"){
                ComparisonSlots(typeof(object),true,false);
                return "R.comparisons.compare('System.Object',null,R.get("+receiver+"),..."+args+")";
            }
            // The framework's structural tuple contracts erase the entry
            // type. DispatchCompiler still selects a user implementation
            // when the receiver supplies an explicit interface method.
            if(owner==typeof(System.Collections.IEqualityComparer)||owner==typeof(System.Collections.IComparer)){
                var order=owner==typeof(System.Collections.IComparer);
                ComparisonSlots(typeof(object),order,false);
                return "R.comparisons.call("+Quote(RuntimeKey(typeof(object)))+","+Quote(order?"order":"equality")+
                    ","+Quote(name)+","+receiver+","+args+")";
            }
            var ordering=ClosedFamily(owner,typeof(IComparer<>))||ClosedFamily(owner,typeof(Comparer<>));
            if(!ordering&&owner!=typeof(StringComparer)&&!ClosedFamily(owner,typeof(IEqualityComparer<>))&&
                !ClosedFamily(owner,typeof(EqualityComparer<>)))return null;
            if(name==".ctor")return "void 0";
            var entry=owner==typeof(StringComparer)?typeof(string):owner.GetGenericArguments()[0];
            ComparisonSlots(entry,ordering||name=="Compare",name!="get_Default"&&(owner!=typeof(StringComparer)||name is "Equals" or "Compare" or "GetHashCode"));
            return "R.comparisons.call("+Quote(RuntimeKey(entry))+","+Quote(ordering?"order":owner==typeof(StringComparer)?"string":"equality")+
                ","+Quote(name)+","+receiver+","+args+")";
        }
        string CollectionComparison(MethodBase method,Type owner,string name,ParameterInfo[] parameters)
        {
            var index=Array.FindIndex(parameters,p=>ClosedFamily(p.ParameterType,typeof(IEqualityComparer<>))||
                ClosedFamily(p.ParameterType,typeof(IComparer<>)));
            if(ClosedFamily(owner,typeof(System.Collections.Concurrent.ConcurrentDictionary<,>))){
                var slots=owner.GetGenericArguments();
                ComparisonSlots(slots[0],false,index>=0);
                ComparisonSlots(slots[1],false,false);
                bool factory=name is "AddOrUpdate" or "GetOrAdd"&&
                    method.MetadataToken!=0&&owner.GetGenericTypeDefinition().GetMethods().Any(p=>p.MetadataToken==method.MetadataToken&&
                        p.GetParameters()[1].ParameterType.IsGenericType);
                string shapes=name==".ctor"?","+new Newtonsoft.Json.Linq.JArray(ValueShape(slots[0]),ValueShape(slots[1])).ToString(Newtonsoft.Json.Formatting.None):"";
                return ",["+Quote(RuntimeKey(slots[0]))+","+index+","+Quote(RuntimeKey(slots[1]))+","+(factory?"true":"false")+shapes+"]";
            }
            var order=name=="Sort"||name=="BinarySearch"||name=="OrderBy"||name=="OrderByDescending"||name=="ThenBy"||name=="ThenByDescending";
            if(index<0&&!order&&!(name==".ctor"&&(ClosedFamily(owner,typeof(Dictionary<,>))||ClosedFamily(owner,typeof(HashSet<>))))&&
                name!="Contains"&&name!="ContainsValue"&&name!="Remove"&&name!="IndexOf"&&name!="LastIndexOf"&&name!="SequenceEqual"&&
                name!="ToHashSet"&&name!="ToDictionary"&&name!="Distinct"&&name!="get_Comparer"&&name!="CreateSetComparer")return null;
            var types=method.IsGenericMethod?method.GetGenericArguments():owner.GetGenericArguments();
            if(types.Length==0)return null;
            int key=types.Length>1&&(name=="ToDictionary"||name=="ContainsValue"||owner.Name=="ValueCollection"||
                name.StartsWith("OrderBy",StringComparison.Ordinal)||name.StartsWith("ThenBy",StringComparison.Ordinal))?1:0;
            var entry=index<0?types[key]:parameters[index].ParameterType.GetGenericArguments()[0];
            ComparisonSlots(entry,order,index>=0);
            string value="";
            if(name==".ctor"&&ClosedFamily(owner,typeof(Dictionary<,>))){
                value=",null,false,"+new Newtonsoft.Json.Linq.JArray(ValueShape(types[0]),ValueShape(types[1])).ToString(Newtonsoft.Json.Formatting.None);
            }
            if(ClosedFamily(owner,typeof(ICollection<>))&&ClosedFamily(entry,typeof(KeyValuePair<,>))){
                // ICollection<KeyValuePair<K,V>> can wrap either a list of
                // pairs or a dictionary. The latter compares V separately.
                Type payload=entry.GetGenericArguments()[1];
                ComparisonSlots(payload,false,false);
                value=","+Quote(RuntimeKey(payload));
            }
            return ",["+Quote(RuntimeKey(entry))+","+index+value+"]";
        }
    }
}
