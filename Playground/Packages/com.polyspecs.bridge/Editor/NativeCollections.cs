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
            return TableType(t)||TypeKey(t) is "Unity.Collections.NativeArray`1" or "Unity.Collections.NativeList`1" or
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

        internal bool UsesNativeSort {get;private set;}

        string SortCall(MethodBase method,string self,string args)
        {
            UsesNativeSort=UsesBuffers=true;
            var t=method.DeclaringType;
            var pars=method.GetParameters();
            var types=method.IsGenericMethod?method.GetGenericArguments():t.GetGenericArguments();
            var element=types[0];
            if(pars.Any(p=>p.ParameterType.IsPointer||p.ParameterType.Name.StartsWith("Unsafe",StringComparison.Ordinal))||
               types.Length>1&&TypeKey(types[1])!="Unity.Collections.NativeSortExtension+DefaultComparer`1"||
               !element.IsPrimitive&&!element.IsEnum&&!(InlineStorage(element)&&!element.IsGenericType))
                throw new NotSupportedException("Use a scalar or FixedString sort with the default comparer on a NativeArray, NativeSlice or NativeList.");
            if(element==typeof(long)||element==typeof(ulong))UsesInt64=true;
            if(InlineStorage(element))UsesFixedValues=true;
            if(method.Name=="Schedule")UsesJobs=true;
            return "R.nativeSort("+Quote(method.Name)+","+self+","+args+","+Quote(TypeKey(element))+")";
        }

        string BufferCall(MethodBase method,string self,string args)
        {
            var owner=method.DeclaringType;
            if(owner.Name=="NativeSortExtension"||owner.Name=="SortJob`2"||
                owner.DeclaringType?.Name=="NativeSortExtension")return SortCall(method,self,args);
            if(TableType(owner))return TableCall(method,self,args);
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
                CheckNativeElement(element);
                spec=","+Default(element)+","+UnsafeUtility.SizeOf(element)+","+Quote(TypeKey(pars[0].ParameterType));
            }
            UsesBuffers=true;
            return "R.buffers.call("+Quote(key)+","+Quote(name)+","+self+","+args+spec+")";
        }

        void CheckNativeElement(Type element)
        {
            if(!UnsafeUtility.IsUnmanaged(element)||element.IsPointer||element==typeof(IntPtr)||element==typeof(UIntPtr))
                throw new NotSupportedException("Use unmanaged data without pointers or managed references.");
            if(InlineStorage(element))return;
            if(element==typeof(Pose))return;
            if(element==typeof(Guid)){UsesGuid=true;return;}
            if(element.Namespace=="UnityEngine.XR.ARSubsystems"&&element.Name is
                "BoundedPlane" or "TrackableId" or "XRAnchor" or "XRRaycast" or "XRRaycastHit" or
                "XRResultStatus" or "SerializableGuid" or "XRSaveAnchorResult" or "XRLoadAnchorResult" or "XREraseAnchorResult"){
                ARType(element);
                return;
            }
            if(element.IsGenericType&&element.Namespace=="Unity.Collections")
                throw new NotSupportedException("Nested native containers are unsupported.");
            if(element.IsPrimitive||element.IsEnum||BufferElement(element))return;
            var fields=element.GetFields(BindingFlags.NonPublic|BindingFlags.Public|BindingFlags.Instance);
            // Plain public records from engine modules and referenced assemblies
            // have the same field semantics as a struct in the game's source.
            // Keep opaque handles, pointers, overlapping storage and hidden
            // implementation fields out of this path, including in nested records.
            if(!scripts.Contains(element.Assembly)){
                if(element.IsGenericType||!element.IsVisible||!element.IsLayoutSequential||
                   fields.Length==0||fields.Any(f=>!f.IsPublic||f.Name=="__proto__"||f.Name.StartsWith("$",StringComparison.Ordinal)))
                    throw new NotSupportedException("Unsupported native element "+TypeKey(element)+".");
                foreach(var field in fields)CheckNativeElement(field.FieldType);
                if(types["$structs"]==null)types["$structs"]=new Newtonsoft.Json.Linq.JObject();
                types["$structs"][TypeKey(element)]=true;
                return;
            }
            foreach(var field in fields)CheckNativeElement(field.FieldType);
        }

        static bool BufferElement(Type t)
        {
            if(t.FullName is "UnityEngine.MeshLodRange" or "UnityEngine.Mesh+LodSelectionCurve")return true;
            if(t==typeof(UnityEngine.Rendering.VertexAttributeDescriptor)||t==typeof(UnityEngine.Rendering.SubMeshDescriptor)||
               t==typeof(UnityEngine.Rendering.RenderStateBlock)||t==typeof(UnityEngine.Rendering.ShaderTagId)||
               t==typeof(UnityEngine.Rendering.StencilState)||t==typeof(UnityEngine.Rendering.RasterState)||
               t==typeof(UnityEngine.Rendering.DepthState)||t==typeof(UnityEngine.Rendering.BlendState)||
               t==typeof(UnityEngine.Rendering.RenderTargetBlendState))return true;
            if(t==typeof(Unity.Jobs.JobHandle)||t.FullName is "UnityEngine.EntityId" or "UnityEngine.InstanceID")return true;
            if(t==typeof(BoneWeight)||t==typeof(BoneWeight1)||t==typeof(Vector2)||t==typeof(Vector3)||t==typeof(Vector4)||t==typeof(Quaternion)||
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
            if(owner.Namespace=="UnityEngine.XR.ARSubsystems"){
                if(owner.Name=="XRPlaneSubsystem"&&name=="GetBoundary"&&element==typeof(Vector2)&&p.ParameterType.IsByRef){
                    UsesBuffers=true;
                    return value;
                }
                if((owner.Name=="TrackableChanges`1"&&name is ".ctor" or "CopyFrom")||
                    (owner.Name=="XRAnchorSubsystem"&&name is "TrySaveAnchorsAsync" or "TryLoadAnchorsAsync" or "TryEraseAnchorsAsync")){
                    CheckNativeElement(element);
                    UsesBuffers=true;
                    return "R.get("+value+")";
                }
            }
            // Nullable<T> preserves the container handle. Its allocation is
            // shared, as for a normal struct copy, until a list snapshots it.
            if(owner.IsGenericType&&owner.GetGenericTypeDefinition()==typeof(Nullable<>)||
               owner==typeof(UnityEngine.Rendering.ScriptableRenderContext)&&name=="DrawRenderers"&&
                    (element==typeof(UnityEngine.Rendering.ShaderTagId)||element==typeof(UnityEngine.Rendering.RenderStateBlock))||
               owner==typeof(UnityEngine.U2D.SpriteDataAccessExtensions)||
               owner==typeof(Sprite)&&(name=="GetBlendShapeFrame"||name=="UpdateBlendShapeFrame"||name=="AddBlendShapeFrame")||
               TypeKey(owner)=="ImageConversion"&&name.StartsWith("EncodeNativeArrayTo",StringComparison.Ordinal)||
               ComputeAPI(TypeKey(owner),name)||owner==typeof(Texture2D)&&(name=="SetPixelData"||name=="LoadRawTextureData")||
               owner==typeof(Resources)&&(name is "InstanceIDsToValidArray" or "EntityIdsToValidArray" or "InstanceIDToObjectList" or "EntityIdsToObjectList")||
               (owner==typeof(UnityEngine.SceneManagement.SceneManager)&&name=="MoveGameObjectsToScene"||
                owner==typeof(GameObject)&&(name is "SetGameObjectsActive" or "InstantiateGameObjects"))&&
                    (element==typeof(int)||element.FullName is "UnityEngine.EntityId" or "UnityEngine.InstanceID")||
               TypeKey(owner)=="TextCore.NativeTextGenerationSettings"&&name=="SetTextBuffer"&&element==typeof(char)||
               TypeKey(owner)=="Networking.UploadHandlerRaw"&&name==".ctor"&&element==typeof(byte)||
               (owner==typeof(LineRenderer)||owner==typeof(TrailRenderer))&&(name=="SetPositions"||name=="GetPositions"||name=="GetVisiblePositions"||name=="AddPositions")&&element==typeof(Vector3)||
               owner==typeof(ParticleSystem)&&(name=="SetParticles"||name=="GetParticles")&&element==typeof(ParticleSystem.Particle)){
                UsesBuffers=true;
                return "R.get("+value+")";
            }
            if(owner==typeof(Mesh.MeshData)&&name.StartsWith("Get",StringComparison.Ordinal)){
                UsesBuffers=true;
                return "R.get("+value+")";
            }
            if(owner==typeof(Mesh)||owner==typeof(Mesh.MeshData)){
                bool v2=element==typeof(Vector2)||key=="Unity.Mathematics.float2";
                bool v3=element==typeof(Vector3)||key=="Unity.Mathematics.float3";
                bool v4=element==typeof(Vector4)||key=="Unity.Mathematics.float4";
                bool ok=name switch{
                    "SetBindposes"=>element==typeof(Matrix4x4),
                    "SetBoneWeights"=>element==typeof(BoneWeight1)||element==typeof(byte),
                    "SetVertexBufferParams"=>element==typeof(UnityEngine.Rendering.VertexAttributeDescriptor),
                    "SetSubMeshes"=>element==typeof(UnityEngine.Rendering.SubMeshDescriptor),
                    "SetLods"=>element.FullName=="UnityEngine.MeshLodRange",
                    "SetVertexBufferData" or "SetIndexBufferData"=>true,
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
