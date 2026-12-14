using System;
using System.Linq;
using System.Reflection;
using Unity.Collections;
using Unity.Collections.LowLevel.Unsafe;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    // NativeContainer handles use ordinary, bounded Lens storage. Never export
    // an allocator pointer, safety handle or scheduled job to a Lens.
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesBuffers {get;private set;}

        internal static bool NativeStorage(Type t)
        {
            if(t.Namespace!="Unity.Collections"||!t.IsGenericType)return false;
            return TypeKey(t) is "Unity.Collections.NativeArray`1" or "Unity.Collections.NativeList`1" or
                "Unity.Collections.NativeSlice`1" or "Unity.Collections.NativeReference`1" or
                "Unity.Collections.NativeReference`1+ReadOnly" or "Unity.Collections.NativeArray`1+ReadOnly";
        }

        static bool IsBuffer(Type t)
        {
            if(t.IsByRef)t=t.GetElementType();
            if(!t.IsGenericType)return false;
            var open=t.GetGenericTypeDefinition();
            return open==typeof(NativeArray<>)||open==typeof(NativeSlice<>);
        }

        string BufferCall(MethodBase method,string self,string args)
        {
            var owner=method.DeclaringType;
            var key=TypeKey(owner);
            var pars=method.GetParameters();
            var name=method.Name;
            if(name=="Dispose"&&pars.Length==1&&pars[0].ParameterType==typeof(Unity.Jobs.JobHandle)){
                UsesJobs=UsesBuffers=true;
                return "(R.buffers.dispose(R.get("+self+")),R.jobs.done())";
            }
            if(name=="Dispose"&&pars.Length!=0||pars.Any(p=>p.ParameterType.IsPointer||
                TypeKey(p.ParameterType).StartsWith("Unity.Collections.LowLevel.",StringComparison.Ordinal)))
                throw new NotSupportedException("Use main-thread collection operations without jobs, pointers or unsafe buffers.");
            if(key=="Unity.Collections.NativeArrayExtensions"&&name=="CopyFrom"&&
                TypeKey(pars[1].ParameterType)!="Unity.Collections.NativeList`1")
                throw new NotSupportedException("Use CopyFrom with a managed array, NativeArray or NativeList.");
            string spec="";
            if(name==".ctor"){
                Type element=owner.GetGenericArguments().Single();
                if(!UnsafeUtility.IsUnmanaged(element)||element.IsPointer||element==typeof(IntPtr)||element==typeof(UIntPtr))
                    throw new NotSupportedException("Use unmanaged data without pointers or managed references.");
                if(element.IsGenericType&&element.Namespace=="Unity.Collections")
                    throw new NotSupportedException("Nested native containers are unsupported.");
                if(!element.IsPrimitive&&!element.IsEnum&&!scripts.Contains(element.Assembly)&&
                    !BufferElement(element))
                    throw new NotSupportedException("Unsupported native element "+TypeKey(element)+".");
                spec=","+Default(element)+","+UnsafeUtility.SizeOf(element)+","+Quote(TypeKey(pars[0].ParameterType));
            }
            UsesBuffers=true;
            return "R.buffers.call("+Quote(key)+","+Quote(name)+","+self+","+args+spec+")";
        }

        static bool BufferElement(Type t)
        {
            if(t==typeof(Unity.Jobs.JobHandle))return true;
            if(t==typeof(Vector2)||t==typeof(Vector3)||t==typeof(Vector4)||t==typeof(Quaternion)||
                t==typeof(Vector2Int)||t==typeof(Vector3Int)||t==typeof(Color)||t==typeof(Color32)||
                t==typeof(Rect)||t==typeof(Bounds)||t==typeof(Matrix4x4)||t==typeof(ParticleSystem.Particle))return true;
            return NumericData(t);
        }

        // The layout-sensitive Mesh overloads accept any unmanaged T. There is
        // no raw-memory reinterpretation in this runner. Admit known layouts.
        string BufferParameter(MethodBase method,ParameterInfo p,string value)
        {
            var owner=method.DeclaringType;
            var name=method.Name;
            var t=p.ParameterType;
            if(t.IsByRef)t=t.GetElementType();
            var element=t.GetGenericArguments()[0];
            var key=TypeKey(element);
            if(owner==typeof(LineRenderer)&&(name=="SetPositions"||name=="GetPositions")&&element==typeof(Vector3)||
               owner==typeof(ParticleSystem)&&(name=="SetParticles"||name=="GetParticles")&&element==typeof(ParticleSystem.Particle)){
                UsesBuffers=true;
                return "R.get("+value+")";
            }
            if(owner==typeof(Mesh)){
                bool v2=element==typeof(Vector2)||key=="Unity.Mathematics.float2";
                bool v3=element==typeof(Vector3)||key=="Unity.Mathematics.float3";
                bool v4=element==typeof(Vector4)||key=="Unity.Mathematics.float4";
                bool ok=name switch{
                    "SetVertices" or "SetNormals"=>v3,
                    "SetTangents"=>v4,
                    "SetColors"=>element==typeof(Color)||element==typeof(Color32),
                    "SetIndices" or "SetTriangles"=>element==typeof(int)||element==typeof(ushort)||element==typeof(uint),
                    "SetUVs"=>v2||v3||v4,
                    _=>false
                };
                if(ok){
                    UsesBuffers=true;
                    return "R.buffers.toArray(R.get("+value+"))";
                }
            }
            throw new NotSupportedException("Unsupported "+key+" buffer for "+TypeKey(owner)+"."+name+". Use a managed array with the expected layout.");
        }
    }
}
