using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesOrdering {get;private set;}

        // Disambiguate Sort(keys, items), Sort(array, comparison) and the
        // comparer overloads here. The second argument can legally be null.
        string ArraySequence(MethodBase method,string arguments)
        {
            var name=method.Name;
            if(name!="Sort"&&name!="BinarySearch"&&name!="Reverse"&&name!="IndexOf"&&name!="LastIndexOf"&&
                name!="Fill"&&name!="ForEach"&&name!="Exists"&&name!="TrueForAll"&&name!="ConvertAll"&&
                !name.StartsWith("Find",StringComparison.Ordinal))return null;
            UsesOrdering=UsesRectArrays=UsesValueContracts=true;
            var parameters=method.GetParameters();
            var types=method.GetGenericArguments();
            var entry=types.FirstOrDefault()??typeof(object);
            var result=(MethodInfo)method;
            var end=parameters.Last().ParameterType;
            bool paired=name=="Sort"&&parameters.Length>=2&&
                (parameters[1].ParameterType.IsArray||parameters[1].ParameterType==typeof(Array));
            bool compare=end.IsGenericType&&end.GetGenericTypeDefinition()==typeof(Comparison<>);
            bool generic=end.IsGenericType&&end.GetGenericTypeDefinition()==typeof(IComparer<>);
            bool legacy=end==typeof(System.Collections.IComparer);
            if(name=="Sort"||name=="BinarySearch")ComparisonSlots(entry,true,generic);
            if(name=="IndexOf"||name=="LastIndexOf")ComparisonSlots(entry,false,false);
            int mode=(paired?1:0)|(compare?2:0)|(generic||legacy?4:0)|(types.Length==0?8:0);
            string dispatch=legacy?","+VirtualSlot(typeof(System.Collections.IComparer).GetMethod("Compare")):"";
            var output=types.LastOrDefault()??entry;
            var scalar=output.IsEnum?Enum.GetUnderlyingType(output):output;
            string code="R.ordering.call("+Quote(name)+","+arguments+","+Quote(RuntimeKey(entry))+","+mode+","+
                (result.ReturnType==typeof(void)?"null":Default(output))+","+
                (scalar==typeof(int)?"1":scalar==typeof(uint)?"2":"0")+dispatch+")";
            return result.ReturnType.IsArray?TypeTag(result.ReturnType,code):code;
        }
    }
}
