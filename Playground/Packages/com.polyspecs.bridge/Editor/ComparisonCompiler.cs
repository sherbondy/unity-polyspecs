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
                if(typeof(IComparable<>).MakeGenericType(entry).IsAssignableFrom(entry))
                    BindMember("compareTo",typeof(IComparable<>),"CompareTo");
            }else{
                if(typeof(IEquatable<>).MakeGenericType(entry).IsAssignableFrom(entry))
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
            if(owner==typeof(StringComparer)&&name!="get_Ordinal"&&name!="get_OrdinalIgnoreCase"&&
                name!="Compare"&&name!="Equals"&&name!="GetHashCode"&&name!="FromComparison")
                throw new NotSupportedException("Use ordinal string comparison for deterministic standalone sorting.");
            var entry=owner==typeof(StringComparer)?typeof(string):owner.GetGenericArguments()[0];
            ComparisonSlots(entry,ordering||name=="Compare",name!="get_Default"&&owner!=typeof(StringComparer));
            return "R.comparisons.call("+Quote(RuntimeKey(entry))+","+Quote(ordering?"order":owner==typeof(StringComparer)?"string":"equality")+
                ","+Quote(name)+","+receiver+","+args+")";
        }
        string CollectionComparison(MethodBase method,Type owner,string name,ParameterInfo[] parameters)
        {
            var index=Array.FindIndex(parameters,p=>ClosedFamily(p.ParameterType,typeof(IEqualityComparer<>))||
                ClosedFamily(p.ParameterType,typeof(IComparer<>)));
            var order=name=="Sort"||name=="BinarySearch"||name=="OrderBy"||name=="OrderByDescending"||name=="ThenBy"||name=="ThenByDescending";
            if(index<0&&!order&&!(name==".ctor"&&(ClosedFamily(owner,typeof(Dictionary<,>))||ClosedFamily(owner,typeof(HashSet<>))))&&
                name!="Contains"&&name!="ContainsValue"&&name!="Remove"&&name!="IndexOf"&&name!="LastIndexOf"&&name!="SequenceEqual"&&
                name!="ToHashSet"&&name!="ToDictionary"&&name!="Distinct"&&name!="get_Comparer")return null;
            var types=method.IsGenericMethod?method.GetGenericArguments():owner.GetGenericArguments();
            if(types.Length==0)return null;
            int key=types.Length>1&&(name=="ToDictionary"||name=="ContainsValue"||name.StartsWith("OrderBy",StringComparison.Ordinal)||name.StartsWith("ThenBy",StringComparison.Ordinal))?1:0;
            var entry=index<0?types[key]:parameters[index].ParameterType.GetGenericArguments()[0];
            ComparisonSlots(entry,order,index>=0);
            return ",["+Quote(RuntimeKey(entry))+","+index+"]";
        }
    }
}
