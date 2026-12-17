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
        internal bool UsesFixedValues {get;private set;}
        static readonly Regex FixedName=new Regex(@"^Fixed(String|List)(32|64|128|512|4096)Bytes(`1)?$");
        internal static bool InlineStorage(Type type)=>type.Namespace=="Unity.Collections"&&
            !type.IsNested&&FixedName.IsMatch(type.Name)&&ScriptCompiler.ModuleName(type.Assembly)=="Unity.Collections";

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
        string InlineCall(MethodBase method,string self,string args)
        {
            UsesFixedValues=true;
            var t=method.DeclaringType;
            var pars=method.GetParameters().Select(p=>p.ParameterType.IsByRef?p.ParameterType.GetElementType():p.ParameterType).ToArray();
            var result=method is MethodInfo m?m.ReturnType:t;
            if(result.IsByRef)result=result.GetElementType();
            bool supported(Type a)=>a.IsPrimitive||a.IsEnum||a==typeof(object)||a==typeof(string)||
                InlineStorage(a)||TypeKey(a) is "Unity.Collections.Unicode+Rune" or "Unity.Collections.AllocatorManager+AllocatorHandle";
            var list=t.IsGenericType&&t.Name.StartsWith("FixedList",StringComparison.Ordinal);
            if(pars.Any(a=>!supported(a)&&(!list||a!=t.GetGenericArguments()[0]))||
                t.Name=="FixedStringMethods"&&(!InlineStorage(pars[0])||pars[0].IsGenericType))
                throw new NotSupportedException("Use a supported FixedString or FixedList overload without pointers, spans or custom encodings.");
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
