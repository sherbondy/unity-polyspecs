using System;
using System.Buffers;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        // Preserve closed element identities, copy semantics and dispatch for
        // views of managed storage. Native pointers have no managed owner.
        string MemoryCall(MethodBase method,Type owner,string type,string name,bool ctor,
            ParameterInfo[] pars,string self,string arguments)
        {
            bool text=owner==typeof(string)&&(name=="op_Implicit"||name=="Create");
            bool helper=owner==typeof(RuntimeHelpers)&&name=="GetSubArray";
            bool extensions=owner==typeof(MemoryExtensions);
            bool marshal=owner==typeof(MemoryMarshal);
            bool pool=ClosedFamily(owner,typeof(ArrayPool<>));
            bool segment=ClosedFamily(owner,typeof(ArraySegment<>));
            if(!text&&!helper&&!extensions&&!marshal&&!pool&&!segment&&owner!=typeof(Index)&&owner!=typeof(Range)&&
                !ClosedFamily(owner,typeof(Span<>))&&!ClosedFamily(owner,typeof(ReadOnlySpan<>))&&
                !ClosedFamily(owner,typeof(Span<>.Enumerator))&&!ClosedFamily(owner,typeof(ReadOnlySpan<>.Enumerator))&&
                !ClosedFamily(owner,typeof(ArraySegment<>.Enumerator))&&
                !ClosedFamily(owner,typeof(Memory<>))&&!ClosedFamily(owner,typeof(ReadOnlyMemory<>)))return null;
            if(pars.Any(p=>p.ParameterType.IsPointer||p.ParameterType.IsByRef&&!p.IsOut))
                throw new NotSupportedException("Use a view of a managed array or string. Raw pointer spans require native storage.");

            UsesSpans=true;
            var element=text?typeof(char):owner.IsGenericType?owner.GetGenericArguments()[0]:
                method.IsGenericMethod?method.GetGenericArguments()[0]:typeof(char);
            var result=method is MethodInfo mi?mi.ReturnType:owner;
            if(name=="SequenceCompareTo"||name=="BinarySearch")ComparisonSlots(element,true,pars.Length==3);
            if(name=="SequenceEqual"||name=="StartsWith"||name=="EndsWith"||name=="IndexOf"||name=="LastIndexOf"||
                name=="IndexOfAny"||name=="LastIndexOfAny")
                ComparisonSlots(element,false,false);
            var key=RuntimeKey(element);
            string extra="";
            if(name=="BinarySearch"&&pars.Length==2){
                var iface=typeof(IComparable<>).MakeGenericType(element).GetMethod("CompareTo");
                extra=","+VirtualSlot(iface);
            }
            if(name=="GetHashCode"||name=="Equals")UsesValueContracts=true;
            var scalar=element.IsEnum?Enum.GetUnderlyingType(element):element;
            var kind=scalar==typeof(int)?"1":scalar==typeof(uint)?"2":"0";
            var zero=name=="Clear"||result.IsArray||pool&&name=="Return"?Default(element):"null";
            var mode=name=="op_Implicit"||name=="AsSpan"||name=="AsMemory"?TypeKey(result):type;
            string expression="R.spans("+Quote(mode)+","+Quote(name)+","+
                (method.IsStatic||ctor?"null":self)+","+arguments+","+Quote(key)+","+zero+","+kind+extra+")";
            return result.IsArray||pool&&result==owner?TypeTag(result,expression):expression;
        }
    }
}
