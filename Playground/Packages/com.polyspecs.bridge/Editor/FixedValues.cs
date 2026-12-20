using System;
using System.Linq;
using System.Reflection;
using System.Text.RegularExpressions;
using Unity.Collections.LowLevel.Unsafe;
using Newtonsoft.Json.Linq;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesNativeText {get;private set;}
        static bool NativeTextType(Type t)=>TypeKey(t) is "Unity.Collections.NativeText" or
            "Unity.Collections.NativeText+ReadOnly" or "Unity.Collections.NativeText+Enumerator" or
            "Unity.Collections.LowLevel.Unsafe.UnsafeText";

        void EnableTextStorage()
        {
            EnableAddresses();
            UsesBuffers=UsesUnsafeContainers=UsesFixedValues=UsesNativeText=true;
        }

        string NativeTextCall(MethodBase m,string self,string args)
        {
            EnableTextStorage();
            var t=m.DeclaringType;
            var pars=m.GetParameters();
            if(m.Name=="Dispose"&&pars.Length>0)UsesJobs=true;
            return "R.nativeText.call("+Quote(TypeKey(t))+","+Quote(m.Name)+","+self+","+args+")";
        }

        // The convenience Substring overload obtains the source allocator
        // by dereferencing a native header. Supply the same handle to the
        // explicit-allocator overload and execute that method's player IL.
        string OwnedSubstring(MethodBase m,string[] args)
        {
            if(m.Name!="Substring"||m.IsGenericMethod||
                m.DeclaringType.FullName!="Unity.Collections.FixedStringMethods")return null;
            var pars=m.GetParameters();
            if(pars.Length!=3||pars[2].ParameterType!=typeof(int)||
                pars[0].ParameterType.GetElementType()?.FullName!="Unity.Collections.NativeText")return null;
            var withAllocator=m.DeclaringType.GetMethods(BindingFlags.Static|BindingFlags.Public)
                .Single(x=>x.Name==m.Name&&!x.IsGenericMethod&&x.GetParameters().Length==4&&
                    TypeKey(x.GetParameters()[3].ParameterType)=="Unity.Collections.AllocatorManager+AllocatorHandle");
            EnableTextStorage();
            return "R.run("+Id(withAllocator)+",["+string.Join(",",args)+",R.nativeText.allocator("+args[0]+")])";
        }

        internal bool UsesFixedValues {get;private set;}
        static readonly Regex FixedName=new Regex(@"^Fixed(String|List)(32|64|128|512|4096)Bytes(`1)?$");
        internal static bool InlineStorage(Type type)=>type.Namespace=="Unity.Collections"&&
            !type.IsNested&&FixedName.IsMatch(type.Name)&&CollectionsModule(type);

        internal static int InlineCapacity(Type type)
        {
            var capacity=type.GetProperty("Capacity",BindingFlags.Public|BindingFlags.Instance);
            if(capacity==null||!InlineStorage(type))
                throw new NotSupportedException("Use a built-in FixedString or FixedList.");
            return (int)capacity.GetValue(Activator.CreateInstance(type));
        }
        string InlineDefault(Type t)
        {
            UsesFixedValues=true;
            var element=t.IsGenericType?t.GetGenericArguments()[0]:typeof(byte);
            CheckNativeElement(element);
            return "R.fixedValues.zero("+Quote(TypeKey(t))+","+InlineCapacity(t)+","+Default(element)+","+
                UnsafeUtility.SizeOf(element)+")";
        }
        internal static bool FixedFamily(Type t)=>InlineStorage(t)||t.IsNested&&InlineStorage(t.DeclaringType)||
            TypeKey(t) is "Unity.Collections.FixedStringMethods" or "Unity.Collections.Unicode+Rune";
        string InlineCall(MethodBase method,string self,string args,string[] operands)
        {
            UsesFixedValues=true;
            var t=method.DeclaringType;
            var pars=method.GetParameters().Select(p=>p.ParameterType.IsByRef?p.ParameterType.GetElementType():p.ParameterType).ToArray();
            var result=method is MethodInfo m?m.ReturnType:t;
            if(result.IsByRef)result=result.GetElementType();
            // Typed fixed storage has one representation across all element
            // layouts. Avoid argument arrays and late overload selection on
            // the inner loop while keeping range checks and byte-backed refs.
            if(InlineStorage(t)&&!method.IsStatic){
                if(pars.Length==0){
                    if(method.Name=="get_Length")return "R.get("+self+").values.length";
                    if(method.Name=="get_IsEmpty")return "+!R.get("+self+").values.length";
                    if(method.Name=="get_Capacity")return "R.get("+self+").capacity";
                }
                if(pars.Length==1&&pars[0]==typeof(int)){
                    if(method.Name=="ElementAt")return "R.fixedValues.element("+self+","+operands[0]+")";
                    if(method.Name=="get_Item")return "R.fixedValues.readItem("+self+","+operands[0]+")";
                }
            }
            if(method.Name=="AsFixedList"&&InlineStorage(t)&&InlineStorage(result)){
                EnableAddresses();
                return "R.fixedValues.asList("+self+","+RawLayout(t)+","+RawLayout(result)+")";
            }
            if(InlineStorage(t)&&t.IsGenericType&&method.Name is "CompareTo" or "Equals" or "GetHashCode" or "op_Equality" or "op_Inequality"){
                EnableAddresses();
                return "R.fixedValues.records("+Quote(method.Name)+","+self+","+args+","+RawLayout(t.GetGenericArguments()[0])+")";
            }
            if(InlineStorage(t)&&method.Name is "GetUnsafePtr" or "GetUnsafeReadOnlyPtr" or
                "AsSpan" or "AsReadOnlySpan" or "AddRange" or "AddRangeNoResize"){
                EnableAddresses();
                if(result.IsByRefLike||pars.Any(p=>p.IsByRefLike))UsesSpans=UsesMemoryViews=true;
                return "R.fixedValues.address("+Quote(method.Name)+","+self+","+args+","+RawLayout(t)+")";
            }
            bool supported(Type a)=>a.IsPrimitive||a.IsEnum||a==typeof(object)||a==typeof(string)||
                InlineStorage(a)||NativeTextType(a)||TypeKey(a) is "Unity.Collections.Unicode+Rune" or "Unity.Collections.AllocatorManager+AllocatorHandle";
            var list=t.IsGenericType&&t.Name.StartsWith("FixedList",StringComparison.Ordinal);
            if(pars.Any(a=>!supported(a)&&(!list||a!=t.GetGenericArguments()[0]))||
                t.Name=="FixedStringMethods"&&(!InlineStorage(pars[0])||pars[0].IsGenericType))
                throw new NotSupportedException("Use a supported FixedString or FixedList overload without pointers, spans or custom encodings.");
            if(pars.Any(NativeTextType))EnableTextStorage();
            if(method.Name=="ToNativeArray")UsesBuffers=true;
            if(pars.Contains(typeof(long))||pars.Contains(typeof(ulong)))UsesInt64=true;
            string signature=string.Join(",",pars.Select(p=>p.Name));
            string spec=(method.Name==".ctor"||method.Name=="op_Implicit")&&InlineStorage(result)?
                ","+InlineDefault(result):"";
            return "R.fixedValues.call("+Quote(TypeKey(t))+","+Quote(method.Name)+","+self+","+args+","+
                Quote(signature)+spec+")";
        }
    }

    internal sealed partial class SceneCompiler
    {
        JToken InlineValue(object value,string path,int depth)
        {
            var type=value.GetType();
            var count=(int)type.GetProperty("Length").GetValue(value);
            var index=type.GetProperty("Item");
            int capacity=ScriptCompiler.InlineCapacity(type);
            if(count<0||count>capacity)throw new NotSupportedException("Invalid fixed storage length at "+path);
            var element=index.PropertyType;
            var items=new JArray();
            for(int i=0;i<count;i++)items.Add(Value(index.GetValue(value,new object[]{i}),path+"["+i+"]",depth+1));
            return new JObject{{"$type",TypeKey(type)},{"$struct",true},{"$fixed",true},{"capacity",capacity},
                {"stride",UnsafeUtility.SizeOf(element)},{"text",!type.IsGenericType},{"values",items},
                {"zero",Value(Activator.CreateInstance(element),path+".zero",depth+1)}};
        }
    }
}
