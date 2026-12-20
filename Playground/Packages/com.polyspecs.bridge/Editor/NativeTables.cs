using System;
using System.Linq;
using System.Reflection;
using Unity.Collections;
using Unity.Collections.LowLevel.Unsafe;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesBucketViews {get;private set;}
        internal bool UsesTables {get;private set;}

        readonly System.Collections.Generic.Dictionary<Type,bool> queueIndices=new();
        // Collections 2.5.7's read-only view starts at the first retained
        // block after a dequeue. Detect this through public APIs so an updated
        // package with logical indexing will use logical indexing in a Lens.
        bool QueueBlockView(Type queue)
        {
            queue=CollectionProbe(queue).GetGenericTypeDefinition();
            if(queueIndices.TryGetValue(queue,out var cached))return cached;
            var probe=queue.MakeGenericType(typeof(int));
            var ctor=probe.GetConstructors().Single(c=>c.GetParameters().Length==1);
            var handle=ctor.GetParameters()[0].ParameterType;
            object alloc=Allocator.Temp;
            if(handle!=typeof(Allocator))
                alloc=handle.GetMethod("op_Implicit",new[]{typeof(Allocator)}).Invoke(null,new[]{alloc});
            var q=ctor.Invoke(new[]{alloc});
            try{
                var push=probe.GetMethod("Enqueue",new[]{typeof(int)});
                push.Invoke(q,new object[]{1});
                push.Invoke(q,new object[]{2});
                probe.GetMethod("Dequeue",Type.EmptyTypes).Invoke(q,null);
                object reader=probe.GetMethod("AsReadOnly",Type.EmptyTypes).Invoke(q,null);
                var readFromBlock=(int)reader.GetType().GetProperty("Item").GetValue(reader,new object[]{0})==1;
                return queueIndices[queue]=readFromBlock;
            }finally{((IDisposable)q).Dispose();}
        }

        static bool TableType(Type t)
        {
            string name=t.IsNested?t.DeclaringType.Name:t.Name;
            if(t.Namespace=="Unity.Collections.LowLevel.Unsafe")
                return name is "KeyValue`2" or "HashSetExtensions" or "UnsafeHashMap`2" or "UnsafeHashSet`1" or
                    "UnsafeParallelHashMap`2" or "UnsafeParallelHashSet`1" or "UnsafeParallelMultiHashMap`2";
            return t.Namespace=="Unity.Collections"&&name is
                "NativeHashMap`2" or "NativeHashSet`1" or "NativeParallelHashSet`1" or
                "NativeParallelHashMap`2" or "NativeParallelMultiHashMap`2" or "NativeParallelMultiHashMapIterator`1" or
                "NativeQueue`1" or "UnsafeQueue`1" or "NativeRingQueue`1" or "NativeKeyValueArrays`2" or "KVPair`2" or "KeyValue`2" or
                "NativeParallelHashMapExtensions" or "HashSetExtensions";
        }
        // User-defined keys share dispatch with Dictionary<T,U> and
        // EqualityComparer<T>. Keep the concrete struct's closed interfaces
        // alive even when the only caller is an internal Unity collection.
        string TableKey(Type key,bool buckets=false,bool sorted=false)
        {
            if(InlineStorage(key))UsesFixedValues=true;
            if(key==typeof(long)||key==typeof(ulong))UsesInt64=true;
            if(KeySupported(key))return Quote(TypeKey(key.IsEnum?Enum.GetUnderlyingType(key):key));
            if(!Compiles(key)||!typeof(IEquatable<>).MakeGenericType(key).IsAssignableFrom(key))
                throw new NotSupportedException("Include the unmanaged key and its IEquatable<T> implementation in the player.");
            if(buckets&&key.GetMethod("GetHashCode",Type.EmptyTypes)?.DeclaringType!=key)
                throw new NotSupportedException("Inspecting bucket indices requires an explicit key hash implementation.");
            Observe(key);
            ComparisonSlots(key,false,false);
            if(sorted){
                if(!typeof(IComparable<>).MakeGenericType(key).IsAssignableFrom(key))
                    throw new NotSupportedException("Sorting unique keys requires IComparable<T>.");
                ComparisonSlots(key,true,false);
            }
            return "{custom:"+Quote(RuntimeKey(key))+"}";
        }

        string TableCall(MethodBase method,string self,string args)
        {
            UsesTables=UsesBuffers=true;
            var t=method.DeclaringType;
            var p=method.GetParameters();
            if(t.Name=="HashSetExtensions"){
                var other=p[1].ParameterType;
                var layout="null";
                if(other.Name=="UnsafeList`1"){
                    UsesUnsafeContainers=true;
                    EnableAddresses();
                    layout=RawLayout(other.GetGenericArguments()[0]);
                }
                return "R.tables.setOperation("+Quote(method.Name)+","+args+","+layout+")";
            }
            if(t.Name=="NativeParallelHashMapExtensions"&&method.Name=="GetUnsafeBucketData"){
                var types=method.GetGenericArguments();
                var key=types[0];
                TableKey(key,true);
                UsesBucketViews=true;
                EnableAddresses();
                if(NumericData(key)){UsesNumerics=true;RecordNumericHash(key,false);}
                if(key==typeof(Vector2Int)||key==typeof(Vector3Int))UsesValues=true;
                var kind=key.IsEnum?Enum.GetUnderlyingType(key):key;
                return "R.bucketViews(R.get("+args+"[0]),"+Quote(kind.Name)+","+RawLayout(key)+","+RawLayout(types[1])+")";
            }
            if(p.Any(a=>a.ParameterType.IsPointer))
                throw new NotSupportedException("Unbounded table storage is unsupported.");
            if(method.Name=="Dispose"&&p.Length==1)UsesJobs=true;
            string spec="";
            if(method.Name==".ctor"){
                var types=t.GetGenericArguments();
                foreach(Type element in types)CheckNativeElement(element);
                Type key=types[0];
                var kind=t.Name.Contains("Hash")?TableKey(key):Quote(TypeKey(key));
                spec=","+Default(key)+","+UnsafeUtility.SizeOf(key)+","+kind;
                if((t.Name is "NativeQueue`1" or "UnsafeQueue`1")&&QueueBlockView(t))spec+=",null,0,true";
                if(types.Length==2)spec+=","+Default(types[1])+","+UnsafeUtility.SizeOf(types[1]);
            }
            if(t.Name=="NativeParallelHashMapExtensions"){
                var types=method.GetGenericArguments();
                var remove=method.Name=="Remove";
                spec=","+TableKey(types[remove?1:0],false,method.Name=="GetUniqueKeyArray");
            }
            return "R.tables.call("+Quote(TypeKey(t))+","+Quote(method.Name)+","+self+","+args+spec+")";
        }

        static bool KeySupported(Type key)=>key.IsEnum||
            key.IsPrimitive&&key!=typeof(IntPtr)&&key!=typeof(UIntPtr)||
            NumericData(key)&&key.Name!="Random"||InlineStorage(key)&&!key.IsGenericType||
            key==typeof(Vector2)||key==typeof(Vector3)||key==typeof(Vector4)||key==typeof(Vector2Int)||
            key==typeof(Vector3Int)||key==typeof(Quaternion)||key==typeof(Color)||key==typeof(Color32);
    }
}
