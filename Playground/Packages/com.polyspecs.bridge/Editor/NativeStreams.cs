using System;
using System.Reflection;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesNativeStreams {get;private set;}

        static bool StreamType(Type type)
        {
            var root=type.IsNested?type.DeclaringType:type;
            return TypeKey(root) is "Unity.Collections.NativeStream"
                or "Unity.Collections.LowLevel.Unsafe.UnsafeStream"
                or "Unity.Collections.LowLevel.Unsafe.NativeStreamUnsafeUtility";
        }

        string StreamCall(MethodBase method,string self,string args)
        {
            UsesBuffers=UsesNativeStreams=true;
            EnableAddresses();
            if(method.Name=="ScheduleConstruct"||method.Name=="Dispose"&&method.GetParameters().Length!=0)
                UsesJobs=true;
            string spec="";
            if(method.IsGenericMethod&&method.Name!="ScheduleConstruct"){
                var element=method.GetGenericArguments()[0];
                CheckNativeElement(element);
                spec=","+RawLayout(element);
                if(method.Name=="ToNativeArray")spec+=","+Default(element);
            }
            return "R.nativeStreams.call("+Quote(TypeKey(method.DeclaringType))+","+Quote(method.Name)+","+self+","+args+spec+")";
        }
    }
}
