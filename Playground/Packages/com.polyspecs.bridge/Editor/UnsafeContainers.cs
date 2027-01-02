using System;
using System.Linq;
using System.Reflection;
using Unity.Collections.LowLevel.Unsafe;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesUnsafeContainers {get;private set;}
        static bool UnsafeContainer(Type t)
        {
            if(t.Namespace!="Unity.Collections.LowLevel.Unsafe")return false;
            var owner=t.IsNested?t.DeclaringType:t;
            return owner.Name is "UnsafeList`1" or "UnsafePtrList`1" or "UnsafeRingQueue`1";
        }

        // Header slots are obtained from the installed Unity version.
        // Data addresses are handles into the Lens allocator, never process
        // addresses. Do not use this layout for plugin or GPU transfers.
        static string ListHeader(Type type)
        {
            var slots=new[]{"Ptr","m_length","m_capacity","Allocator"};
            var address=type.Name=="UnsafePtrList`1"?"ManagedAddress":"Allocation";
            var fields=slots.Select(key=>{
                var field=type.GetField(key,BindingFlags.Public|BindingFlags.Instance);
                if(field==null||UnsafeUtility.SizeOf(field.FieldType.IsPointer?typeof(IntPtr):field.FieldType)!=(key=="Ptr"?8:4))
                    throw new NotSupportedException("Unexpected list field "+key);
                return "["+Quote(key)+","+UnsafeUtility.GetFieldOffset(field)+","+Quote(key=="Ptr"?address:"Int32")+"]";
            });
            return "["+UnsafeUtility.SizeOf(type)+","+Quote(TypeKey(type))+",["+string.Join(",",fields)+"]]";
        }

        string ListViewCall(MethodBase method,string self,string args)
        {
            var owner=method.DeclaringType;
            var key=TypeKey(owner);
            var name=method.Name;
            var pars=method.GetParameters();
            var info=method as MethodInfo;
            if(key=="Unity.Collections.NativeList`1"){
                if(name=="op_Implicit"&&info.ReturnType.IsByRefLike)
                    name=info.ReturnType.Name=="Span`1"?"AsSpan":"AsReadOnlySpan";
                if(name is not ("GetUnsafePtr" or "GetUnsafeReadOnlyPtr" or "GetUnsafeList" or
                    "AsParallelWriter" or "AsSpan" or "AsReadOnlySpan" or "CopyFrom")&&
                    !((name=="AddRange"||name=="AddRangeNoResize")&&
                       (pars[0].ParameterType.IsByRefLike||pars[0].ParameterType.IsPointer)))return null;
            }else if(key!="Unity.Collections.NativeList`1+ParallelWriter")return null;
            var element=(method.IsGenericMethod?method.GetGenericArguments():owner.GetGenericArguments())[0];
            if(name=="CopyFrom"&&pars.Length!=1)return null;
            if(name is "AsReadOnlySpan" or "AsSpan"||
               pars.Any(p=>(p.ParameterType.IsByRef?p.ParameterType.GetElementType():p.ParameterType).IsByRefLike))
                UsesSpans=true;
            UsesBuffers=UsesUnsafeContainers=UsesMemoryViews=true;
            EnableAddresses();
            return "R.unsafeContainers.native("+Quote(name)+","+self+","+args+","+RawLayout(element)+")";
        }

        string UnsafeContainerCall(MethodBase m,string self,string args)
        {
            var t=m.DeclaringType;
            var spec=m.IsGenericMethod?m.GetGenericArguments():t.GetGenericArguments();
            var element=spec[0];
            bool pointers=(t.IsNested?t.DeclaringType:t).Name=="UnsafePtrList`1";
            if(!pointers)CheckNativeElement(element);
            UsesBuffers=UsesUnsafeContainers=true;
            EnableAddresses();
            string method=m.Name;
            var pars=m.GetParameters();
            if(method=="Dispose"&&pars.Length==1)UsesJobs=true;
            if(method=="op_Implicit"||method is "AsSpan" or "AsReadOnlySpan"||
               pars.Any(p=>(p.ParameterType.IsByRef?p.ParameterType.GetElementType():p.ParameterType).IsByRefLike))
                UsesSpans=UsesMemoryViews=true;
            if(method=="op_Implicit"){
                var result=((MethodInfo)m).ReturnType.Name;
                method=result=="ReadOnlySpan`1"?"AsReadOnlySpan":"AsSpan";
            }
            if(method==".ctor"&&pars[0].ParameterType.IsPointer)method="Borrow";
            if(method=="Create"&&pars[0].ParameterType.IsPointer)method="CreateBorrowed";
            var extra=t.Name is "UnsafeList`1" or "UnsafePtrList`1"?","+ListHeader(t):"";
            var payload=pointers?Quote("ManagedAddress")+",0":RawLayout(element)+","+Default(element);
            return "R.unsafeContainers.call("+Quote(TypeKey(t))+","+Quote(method)+","+self+","+args+","+
                payload+extra+")";
        }
    }
}
