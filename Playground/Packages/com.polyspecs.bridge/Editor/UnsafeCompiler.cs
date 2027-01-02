using System;
using System.Linq;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using Newtonsoft.Json.Linq;
using Unity.Collections.LowLevel.Unsafe;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesAddresses {get;private set;}
        bool pinArrays;
        static bool AddressMethod(MethodBase method)=>RuntimeUnsafe(method)||method is MethodInfo m&&m.ReturnType.IsPointer||
            method.GetParameters().Any(p=>p.ParameterType.IsPointer);
        void EnableAddresses()
        {
            UsesAddresses=UsesInt64=true;
        }
        string RawLayout(Type type,bool required=true)
        {
            if(type==typeof(bool))return Quote("Byte");
            if(type==typeof(char))return Quote("UInt16");
            if(type?.IsPointer==true)return Quote("ManagedAddress");
            if(type==null||type.IsByRef||type.IsPointer||type.IsByRefLike||!type.IsValueType||
                type==typeof(IntPtr)||type==typeof(UIntPtr)||type.ContainsGenericParameters){
                if(required)throw new NotSupportedException("A memory operation requires an unmanaged element. Found "+type);
                return null;
            }
            if(type.Namespace=="Unity.Collections.LowLevel.Unsafe"&&type.Name is ("UnsafeList`1" or "UnsafePtrList`1"))return ListHeader(type);
            try{return StorageLayout(type,true);}
            catch(NotSupportedException)when(!required){return null;}
        }
        internal readonly JArray constantBlobs=new JArray();
        readonly System.Collections.Generic.Dictionary<FieldInfo,int> constantsByField=new();
        string ConstantAddress(FieldInfo field)
        {
            EnableAddresses();
            if(!constantsByField.TryGetValue(field,out int id)){
                int count=UnsafeUtility.SizeOf(field.FieldType);
                if(count<=0||count>16*1024*1024)throw new NotSupportedException("Invalid static data size");
                var bytes=new byte[count];
                RuntimeHelpers.InitializeArray(bytes,field.FieldHandle);
                constantsByField.Add(field,id=constantBlobs.Count);
                constantBlobs.Add(Convert.ToBase64String(bytes));
            }
            return "R.pointers.constant("+id+")";
        }
        internal JObject AddressLayouts()
        {
            var table=new JObject();
            if(pinArrays)
                foreach(var type in runtimeSources.Where(t=>t.IsArray&&t.GetArrayRank()==1).OrderBy(RuntimeKey,StringComparer.Ordinal)){
                    string layout=RawLayout(type.GetElementType(),false);
                    if(layout!=null)table[RuntimeKey(type)]=JToken.Parse(layout);
                }
            return table;
        }
        string MarkReference(string expression,Type type,bool array=false)
        {
            var layout=RawLayout(type,false);
            return layout==null?expression:"R.pointers.mark("+expression+","+layout+(array?",true":"")+")";
        }
        string AccessLayout(string opcode,object operand,NumberKind input=NumberKind.Other)
        {
            // A typed managed reference supplies its own codec. In particular
            // a numeric native handle is not an address into the managed heap.
            if(opcode is "ldind.i" or "stind.i")return input==NumberKind.NativeCell?"null":Quote("ManagedAddress");
            if(operand is Type type)return RawLayout(type,false)??"null";
            string key=opcode.Substring(opcode.IndexOf('.')+1) switch{
                "i1"=>"SByte","u1"=>"Byte","i2"=>"Int16","u2"=>"UInt16",
                "i4"=>"Int32","u4"=>"UInt32","i8"=>"Int64","r4"=>"Single","r8"=>"Double",_=>null
            };
            return key==null?"null":Quote(key);
        }
        static int ManagedSize(Type type)=>type.IsPointer?IntPtr.Size:UnsafeUtility.SizeOf(type);

        internal bool UsesMemoryViews {get;private set;}
        string MemoryViewCall(MethodBase m,Type t,string name,string self,string args,bool ctor)
        {
            var result=m is MethodInfo mi?mi.ReturnType:t;
            bool arrays=t.IsGenericType&&(TypeKey(t)=="Unity.Collections.NativeArray`1"||
                TypeKey(t)=="Unity.Collections.NativeArray`1+ReadOnly"||TypeKey(t)=="Unity.Collections.NativeSlice`1");
            bool native=arrays&&(name=="Reinterpret"||name=="ReinterpretLoad"||name=="ReinterpretStore"||
                name=="SliceWithStride"||name=="SliceConvert"||name=="UnsafeElementAt"||name=="GetHashCode"||
                name=="AsSpan"||name=="AsReadOnlySpan"||name=="op_Implicit"&&result.IsByRefLike);
            bool external=t==typeof(NativeArrayUnsafeUtility)&&name=="ConvertExistingDataToNativeArray"||
                t==typeof(NativeSliceUnsafeUtility)&&name=="ConvertExistingDataToNativeSlice";
            bool managed=t==typeof(MemoryMarshal)&&(name=="Cast"||name=="AsBytes"||name=="CreateSpan"||
                name=="CreateReadOnlySpan"||name=="Read"||name=="TryRead"||name=="Write"||name=="TryWrite"||name=="GetReference");
            bool span=(ClosedFamily(t,typeof(Span<>))||ClosedFamily(t,typeof(ReadOnlySpan<>)))&&
                (name=="GetPinnableReference"||m.IsConstructor&&m.GetParameters().Any(p=>p.ParameterType.IsPointer));
            if(!native&&!external&&!managed&&!span)return null;
            var types=m.IsGenericMethod?m.GetGenericArguments():Type.EmptyTypes;
            var from=native||span?t.GetGenericArguments()[0]:types[0];
            var to=native?types.FirstOrDefault():types.Skip(1).FirstOrDefault();
            if(native&&name is ("AsSpan" or "AsReadOnlySpan")&&RawLayout(from,false)==null){
                // The span carries typed values. Byte casts and pointer
                // operations on opaque fields still require a raw layout.
                UsesBuffers=UsesSpans=true;
                return "R.buffers.typedSpan("+self+","+(name=="AsReadOnlySpan"?"true":"false")+")";
            }
            var layout=RawLayout(from,name!="GetReference");
            if(layout==null)return null; // non-blittable managed reference
            EnableAddresses();
            UsesMemoryViews=true;
            if(native||external)UsesBuffers=true;
            if(managed||span||result.IsByRefLike)UsesSpans=true;
            var extra=to==null?"null":RawLayout(to);
            if(native){
                if(name=="op_Implicit"){
                    self=args.Substring(1,args.Length-2);
                    name=ClosedFamily(result,typeof(Span<>))?"AsSpan":"AsReadOnlySpan";
                    args="[]";
                }
                return "R.memoryViews.nativeCall("+Quote(TypeKey(t))+","+Quote(name)+","+self+","+args+","+
                    layout+","+extra+")";
            }
            var zero=name=="TryRead"?Default(from):"null";
            return "R.memoryViews.marshal("+Quote(name)+","+Quote(TypeKey(result))+","+
                (m.IsStatic||ctor?"null":self)+","+args+","+layout+","+extra+","+zero+")";
        }

        // The CLR helpers share the checked address model used by IL,
        // MemoryMarshal, typed arrays and native imports. Never expose a
        // host object address, even for an unchecked managed cast.
        static bool RuntimeUnsafe(MethodBase method)=>method.IsStatic&&
            method.DeclaringType?.FullName=="System.Runtime.CompilerServices.Unsafe"&&
            ModuleName(method.DeclaringType.Assembly)=="System.Runtime.CompilerServices.Unsafe";
        string RuntimeUnsafeCall(MethodInfo method,string name,string[] args)
        {
            var parameters=method.GetParameters();
            var generics=method.GetGenericArguments();
            var item=generics.FirstOrDefault();
            switch(name){
                case "SkipInit" when item!=null&&args.Length==1:
                    // The slot already exists. In particular this must not
                    // overwrite an initialized value passed with out.
                    return "void 0";
                case "SizeOf" when item!=null&&args.Length==0:
                    if(!item.IsValueType)return IntPtr.Size.ToString();
                    if(!UnsafeUtility.IsUnmanaged(item))
                        throw new NotSupportedException("No raw size for a struct with managed references: "+item);
                    return ManagedSize(item).ToString();
                case "As" when generics.Length==1&&parameters.Length==1&&parameters[0].ParameterType==typeof(object):
                    return args[0];
                case "As" when generics.Length==2&&args.Length==1&&
                    (item==generics[1]||!item.IsValueType&&!generics[1].IsValueType):
                    return args[0];
                case "AsRef" when args.Length==1&&parameters[0].ParameterType.IsByRef:
                    return args[0];
                case "Unbox" when item!=null&&args.Length==1:
                    return ValueContract("unbox",item,args[0]);
            }
            EnableAddresses();
            string invoke="R.pointers.managed("+Quote(name)+",["+string.Join(",",args)+"]";
            if(name is "CopyBlock" or "CopyBlockUnaligned" or "InitBlock" or "InitBlockUnaligned"){
                if(args.Length==3&&generics.Length==0)return invoke+")";
            }
            else if(item!=null&&generics.Length<=2&&args.Length<=2){
                if(name=="IsNullRef"||name=="NullRef")return invoke+")";
                if(name is "Read" or "ReadUnaligned" or "Write" or "WriteUnaligned" or "Copy" or
                    "AsPointer" or "AsRef" or "As" or "Add" or "AddByteOffset" or "Subtract" or
                    "SubtractByteOffset" or "AreSame" or "ByteOffset" or "IsAddressGreaterThan" or "IsAddressLessThan"){
                    bool location=name is "Add" or "AddByteOffset" or "Subtract" or "SubtractByteOffset" or
                        "AreSame" or "ByteOffset" or "IsAddressGreaterThan" or "IsAddressLessThan";
                    if(location&&!item.IsValueType)return invoke+",null,null,false,"+IntPtr.Size+")";
                    var layout=RawLayout(item);
                    var other=generics.Length==2?RawLayout(generics[1]):"null";
                    return invoke+","+layout+","+other+","+(method.ReturnType.IsPointer?"true":"false")+")";
                }
            }
            throw new NotSupportedException("Unknown runtime storage operation "+method);
        }
        string AddressOperation(MethodBase m,Type t,string name,string self,string[] values)
        {
            if(RuntimeUnsafe(m))return RuntimeUnsafeCall((MethodInfo)m,name,values);
            if(t==typeof(RuntimeHelpers)&&name=="get_OffsetToStringData")
                return RuntimeHelpers.OffsetToStringData.ToString();
            // Checked engine wrappers can retain a safety handle in the
            // Editor build even when the player strips that field. Preserve
            // the check against the Lens allocation and its view version.
            if(t.Assembly==typeof(NativeArrayUnsafeUtility).Assembly&&m.IsStatic&&
               (t.FullName=="Unity.Collections.LowLevel.Unsafe.AtomicSafetyHandle"&&
                   name is ("Create" or "GetTempMemoryHandle" or "GetTempUnsafePtrSliceHandle" or
                       "Release" or "IsTempMemoryHandle" or "IsDefaultValue" or "IsHandleValid" or
                       "ValidateNonDefaultHandle" or "IsValidNonDefaultHandle" or "CheckExistsAndThrow" or
                       "CheckReadAndThrow" or "CheckWriteAndThrow" or "CheckDeallocateAndThrow" or
                       "CheckWriteAndBumpSecondaryVersion" or "CheckGetSecondaryDataPointerAndThrow" or
                       "UseSecondaryVersion" or "SetAllowSecondaryVersionWriting" or "PrepareUndisposable" or
                       "SetAllowReadOrWriteAccess" or "GetAllowReadOrWriteAccess")||
                (t==typeof(NativeArrayUnsafeUtility)||t==typeof(NativeSliceUnsafeUtility))&&
                   name is ("GetAtomicSafetyHandle" or "SetAtomicSafetyHandle"))){
                UsesBuffers=true;
                return "R.buffers.safety("+Quote(name)+",["+string.Join(",",values)+"])";
            }
            bool containerPointer=TypeKey(t) is "Unity.Collections.LowLevel.Unsafe.NativeListUnsafeUtility"
                or "Unity.Collections.LowLevel.Unsafe.NativeReferenceUnsafeUtility";
            if(!containerPointer&&t!=typeof(GCHandle)&&t!=typeof(UnsafeUtility)&&t!=typeof(NativeArrayUnsafeUtility)&&
                t!=typeof(NativeSliceUnsafeUtility))return null;
            if(!bindings.TryGetValue(TypeKey(t),out var available)||!available.Split(' ').Contains(name))
                throw new NotSupportedException("Unsupported memory operation "+t.FullName+"."+name);
            EnableAddresses();
            string args="["+string.Join(",",values)+"]";
            if(t==typeof(GCHandle)){
                pinArrays=true;
                UsesValueContracts=true;
                return "R.pointers.gc("+Quote(name)+","+self+","+args+")";
            }
            if(containerPointer||t==typeof(NativeArrayUnsafeUtility)||t==typeof(NativeSliceUnsafeUtility))UsesBuffers=true;
            if(name=="PinGCArrayAndGetDataAddress")pinArrays=UsesValueContracts=true;
            var types=m.IsGenericMethod?m.GetGenericArguments():Type.EmptyTypes;
            if(containerPointer&&name=="GetInternalListDataPtrUnchecked"){
                UsesUnsafeContainers=true;
                return "R.unsafeContainers.native("+Quote(name)+",null,"+args+","+RawLayout(types[0])+")";
            }
            if(t==typeof(UnsafeUtility)){
                if(name=="SizeOf"||name=="AlignOf"||name=="IsBlittable"||name=="IsUnmanaged"||
                    name=="IsValidNativeContainerElementType"||name=="IsNativeContainerType"){
                    if(types.Length!=1||values.Length!=0)
                        throw new NotSupportedException("Use the closed generic memory operation "+name+"<T>().");
                    object result=((MethodInfo)m).Invoke(null,null);
                    return result is bool b?(b?"1":"0"):result.ToString();
                }
            }
            // Job wrappers containing native handles are copied as typed values.
            // Their addresses do not expose raw bytes to native libraries.
            if(t==typeof(UnsafeUtility)&&name=="AddressOf"&&types.Length==1&&types[0].IsValueType&&
               Compiles(types[0])&&UnsafeUtility.IsUnmanaged(types[0])&&RawLayout(types[0],false)==null)
                return "R.pointers.opaque("+values[0]+","+Quote(RuntimeKey(types[0]))+")";
            var layouts=string.Concat(types.Select(x=>","+RawLayout(x)));
            return "R.pointers.utility("+Quote(name)+","+args+layouts+")";
        }
    }
}
