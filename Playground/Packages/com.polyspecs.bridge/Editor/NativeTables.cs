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
        internal bool UsesTables {get;private set;}

        bool? readFromBlock;
        // Collections 2.5.7's read-only view starts at the first retained
        // block after a dequeue. Detect this through public APIs so an updated
        // package with logical indexing will use logical indexing in a Lens.
        bool QueueBlockView(Type queue)
        {
            if(readFromBlock.HasValue)return readFromBlock.Value;
            // Collections is optional in the Editor assembly. Only inspect
            // the public int queue from the official installed package.
            if(ScriptCompiler.ModuleName(queue.Assembly)!="Unity.Collections"||
               UnityEditor.PackageManager.PackageInfo.FindForAssembly(queue.Assembly)?.name!="com.unity.collections")
                throw new NotSupportedException("Queue requires com.unity.collections.");
            var probe=queue.GetGenericTypeDefinition().MakeGenericType(typeof(int));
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
                readFromBlock=(int)reader.GetType().GetProperty("Item").GetValue(reader,new object[]{0})==1;
                return readFromBlock.Value;
            }finally{((IDisposable)q).Dispose();}
        }

        static bool TableType(Type t)
        {
            if(t.Namespace=="Unity.Collections.LowLevel.Unsafe"&&t.Name=="KeyValue`2")return true;
            string name=t.IsNested?t.DeclaringType.Name:t.Name;
            return t.Namespace=="Unity.Collections"&&name is
                "NativeHashMap`2" or "NativeHashSet`1" or "NativeParallelHashSet`1" or
                "NativeParallelHashMap`2" or "NativeParallelMultiHashMap`2" or "NativeParallelMultiHashMapIterator`1" or
                "NativeQueue`1" or "NativeRingQueue`1" or "NativeKeyValueArrays`2" or "KVPair`2" or "KeyValue`2" or
                "NativeParallelHashMapExtensions";
        }
        string TableCall(MethodBase method,string self,string args)
        {
            UsesTables=UsesBuffers=true;
            var t=method.DeclaringType;
            var p=method.GetParameters();
            if(p.Any(a=>a.ParameterType.IsPointer||a.ParameterType.Namespace=="Unity.Collections.LowLevel.Unsafe"))
                throw new NotSupportedException("Unsafe collections require the Unity host.");
            if(method.Name=="Dispose"&&p.Length==1)UsesJobs=true;
            string spec="";
            if(method.Name==".ctor"){
                var types=t.GetGenericArguments();
                foreach(Type element in types)CheckNativeElement(element);
                Type key=types[0];
                if(t.Name.Contains("Hash")&&!KeySupported(key))
                    throw new NotSupportedException("Use a numeric or vector key without custom equality. Custom key comparison requires Play to Lens.");
                spec=","+Default(key)+","+UnsafeUtility.SizeOf(key)+","+Quote(TypeKey(key));
                if(t.Name=="NativeQueue`1"&&QueueBlockView(t))spec+=",null,0,true";
                if(types.Length==2)spec+=","+Default(types[1])+","+UnsafeUtility.SizeOf(types[1]);
            }
            if(t.Name=="NativeParallelHashMapExtensions"&&method.Name!="Remove"){
                var element=method.GetGenericArguments()[0];
                if(!element.IsPrimitive&&!element.IsEnum)
                    throw new NotSupportedException("Unique key operations require scalar keys.");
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
