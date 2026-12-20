using System;
using System.Reflection;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesBitStorage {get;private set;}
        static bool BitStorageType(Type t)
        {
            if(t.IsNested)t=t.DeclaringType;
            return TypeKey(t) is "Unity.Collections.NativeBitArray" or "Unity.Collections.LowLevel.Unsafe.UnsafeBitArray"
                or "Unity.Collections.LowLevel.Unsafe.UnsafeAtomicCounter32" or "Unity.Collections.LowLevel.Unsafe.UnsafeAtomicCounter64"
                or "Unity.Collections.LowLevel.Unsafe.NativeBitArrayUnsafeUtility";
        }
        string BitStorageCall(MethodBase m,string self,string args)
        {
            var pars=m.GetParameters();
            var key=TypeKey(m.DeclaringType);
            string name=m.Name,layout="";
            UsesBitStorage=true;
            EnableAddresses();
            if(name=="Dispose"&&pars.Length!=0)UsesJobs=true;
            if(name=="AsNativeArray"){
                UsesMemoryViews=UsesBuffers=true;
                layout=","+RawLayout(m.GetGenericArguments()[0]);
            }
            if(name=="SetBits"&&pars[1].ParameterType==typeof(bool))name="SetRange";
            if(name=="Set"&&m.IsStatic)name="SetAt";
            if(name=="ConvertExistingDataToNativeBitArray"){
                key="Unity.Collections.NativeBitArray";
                name="Borrow";
            }
            if(name==".ctor"&&pars[0].ParameterType.IsPointer&&pars.Length>1)name="Borrow";
            return "R.bitStorage.call("+Quote(key)+","+Quote(name)+","+self+","+args+layout+")";
        }
    }
}
