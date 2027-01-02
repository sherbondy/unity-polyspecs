using System;
using System.Linq;
using System.Reflection;
using Unity.Collections;
using Unity.Collections.LowLevel.Unsafe;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesCollectionOps {get;private set;}
        static bool CollectionOperation(Type t)=>TypeKey(t) is
            "Unity.Collections.CollectionHelper" or "Unity.Collections.NativeArrayExtensions" or
            "Unity.Collections.NativeListExtensions" or "Unity.Collections.LowLevel.Unsafe.UnsafeListExtensions" or
            "Unity.Collections.LowLevel.Unsafe.UnsafeUtilityExtensions";

        string CollectionOperationCall(MethodBase method,string args)
        {
            UsesCollectionOps=true;
            var types=method.IsGenericMethod?method.GetGenericArguments():Type.EmptyTypes;
            var pars=method.GetParameters();
            var name=method.Name;
            var first=pars[0].ParameterType;
            var owner=method.DeclaringType;
            var collection=owner.Name=="CollectionHelper";
            if(collection&&types.Length==0){
                var size=first.IsPointer?"Pointer":first.Name;
                if(first.IsPointer)EnableAddresses();
                if(first==typeof(long)||first==typeof(ulong))UsesInt64=true;
                return "R.collectionOps("+Quote(name)+","+args+","+Quote(size)+")";
            }
            if(types.Length==0)throw new NotSupportedException("A closed collection element type is required.");
            var entry=types[0];
            UsesBuffers=true;
            CheckNativeElement(entry);
            if(collection){
                var multimap=name=="CreateNativeParallelMultiHashMap";
                if(types.Length>(multimap?2:1)&&TypeKey(types.Last())!="Unity.Collections.AllocatorManager+AllocatorHandle"){
                    if(TypeKey(types.Last())!="Unity.Collections.RewindableAllocator"||!CollectionsModule(types.Last()))
                        throw new NotSupportedException("This allocator requires native callbacks.");
                    EnableArenas();
                    args="R.arenas.arguments("+args+")";
                }
                if(multimap){
                    var table=method is MethodInfo info?info.ReturnType:null;
                    var ctor=table?.GetConstructors().Single(c=>c.GetParameters().Length==2);
                    return TableCall(ctor,"null",args);
                }
                if(name=="CreateNativeArray")
                    return "R.buffers.call(\"Unity.Collections.NativeArray`1\",\".ctor\",null,"+args+","+
                        Default(entry)+","+UnsafeUtility.SizeOf(entry)+","+Quote(TypeKey(first))+")";
                if(name=="Dispose"||name=="DisposeNativeArray")
                    return "R.collectionOps("+Quote(name)+","+args+")";
            }
            if(name=="CopyFrom"){
                if(pars[1].ParameterType.Name.Contains("HashSet")||
                    pars[1].ParameterType.GetElementType()?.Name.Contains("HashSet")==true)UsesTables=true;
                return "R.collectionOps(\"CopyFrom\","+args+")";
            }
            var shape="null";
            var extra="null";
            bool list=owner.Name=="UnsafeListExtensions"||pars.Any(p=>
                (p.ParameterType.IsByRef?p.ParameterType.GetElementType():p.ParameterType).Name=="UnsafeList`1");
            bool span=first.IsByRefLike;
            bool query=name is "Contains" or "IndexOf" or "ArraysEqual";
            if(list||first.IsPointer||span||!query){
                EnableAddresses();
                shape=RawLayout(entry);
                if(span)UsesSpans=true;
                if(span||name is "Reinterpret" or "ConvertExistingDataToNativeArray" or "ConvertExistingNativeListToNativeArray")
                    UsesMemoryViews=true;
            }
            if(query){
                var other=types.Length==1?entry:types[1];
                if(!KeySupported(entry)||entry!=other){
                    var contract=typeof(IEquatable<>).MakeGenericType(other);
                    if(!contract.IsAssignableFrom(entry))throw new NotSupportedException("The element must implement IEquatable<U>.");
                    var equal=entry.GetInterfaceMap(contract).TargetMethods.Single();
                    if(!Compiles(equal.DeclaringType))
                        throw new NotSupportedException("Include the element's equality method in the player.");
                    Observe(entry);
                    extra=Id(equal).ToString();
                }
                if(InlineStorage(entry))UsesFixedValues=true;
            }
            if(name=="Reinterpret")extra=RawLayout(types[1]);
            return "R.collectionOps("+Quote(name)+","+args+","+shape+","+extra+")";
        }
    }
}
