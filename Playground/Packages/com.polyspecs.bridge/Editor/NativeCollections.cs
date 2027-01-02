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

        // Collections moved to the engine in 6.4. The compatibility package
        // forwards public types, so use the defining assembly of the type.
        static bool CollectionsModule(Type type)
        {
            var asm=type.Assembly;
            if(ModuleName(asm)=="UnityEngine.ManagedKernelModule")
                return asm==typeof(NativeArray<>).Assembly;
            return ModuleName(asm)=="Unity.Collections";
        }

        // Link the stateless helpers from this project's actual Collections
        // module, including their private helpers and nested value types.
        // A constrained call on IUTF8Bytes or INativeList<T> then reaches
        // the same typed storage as a direct call from a game assembly.
        static bool CollectionImplementation(Type type)
        {
            if(type.IsByRef||type.IsPointer||
                type.IsArray||type.IsEnum||!CollectionsModule(type))return false;
            var top=type;
            while(top.IsNested)top=top.DeclaringType;
            if(top.Namespace=="Unity.Collections.LowLevel.Unsafe")
                return top.Name is "UnsafeAppendBuffer" or "UnsafeDisposeJob";
            if(top.Namespace!="Unity.Collections")return false;
            return top.Name is "UnsafeDisposeJob" or "FixedList32BytesExtensions" or "FixedList64BytesExtensions" or
                "FixedList128BytesExtensions" or "FixedList512BytesExtensions" or "FixedList4096BytesExtensions" or
                "BitField32" or "BitField64" or "Bitwise" or
                "Unicode" or "UTF8ArrayUnsafeUtility" or "FixedString" or "FixedStringUtils" or "FixedStringMethods";
        }

        // Translate size and alignment at the Unity boundary. Handle identity
        // and allocation lifetime stay in the checked, Lens-local arena.
        internal bool UsesArenas {get;private set;}

        void EnableArenas()
        {
            UsesArenas=UsesBuffers=true;
            EnableAddresses();
        }

        string ArenaCall(MethodBase method,string self,string args)
        {
            var owner=method.DeclaringType;
            var key=TypeKey(owner);
            if(key=="Unity.Collections.AllocatorHelper`1"){
                var alloc=owner.GetGenericArguments().Single();
                if(TypeKey(alloc)!="Unity.Collections.RewindableAllocator"||!CollectionsModule(alloc))
                    throw new NotSupportedException("AllocatorHelper requires a supported Unity allocator. Native allocator callbacks are unavailable.");
            }
            EnableArenas();
            var spec="";
            if(method.IsGenericMethod&&key!="Unity.Collections.AllocatorManager"){
                var element=method.GetGenericArguments().Single();
                CheckNativeElement(element);
                spec=","+Default(element)+","+UnsafeUtility.SizeOf(element);
            }
            return "R.arenas.call("+Quote(key)+","+Quote(method.Name)+","+self+","+args+spec+")";
        }

        string AllocatorCall(MethodBase method,string[] args)
        {
            var pars=method.GetParameters();
            if(method.Name=="ConvertToAllocatorHandle"&&pars.Length==1)
                return "("+args[0]+"|0)";
            if(method.Name is "Register" or "Unregister"&&method.IsGenericMethod&&
                TypeKey(method.GetGenericArguments().Single())=="Unity.Collections.RewindableAllocator"&&
                CollectionsModule(method.GetGenericArguments().Single()))
                return ArenaCall(method,"null","["+string.Join(",",args)+"]");
            if(method.Name=="Try"&&pars.Length==1&&pars[0].ParameterType.IsByRef)
                return ArenaCall(method,"null","["+args[0]+"]");
            if(pars.Length==4&&method.Name=="Allocate"&&pars[0].ParameterType.IsByRef&&
                TypeKey(pars[0].ParameterType.GetElementType()) is "Unity.Collections.RewindableAllocator" or "Unity.Collections.AllocatorManager+AllocatorHandle")
                return ArenaCall(method,"null","["+string.Join(",",args)+"]");
            if(pars.Length==0||TypeKey(pars[0].ParameterType)!="Unity.Collections.AllocatorManager+AllocatorHandle")
                throw new NotSupportedException("This allocator operation requires a built-in or registered Lens allocator handle.");
            EnableAddresses();
            if(method.Name=="Free"&&pars.Length>=2&&pars[1].ParameterType.IsPointer)
                return "R.pointers.utility('Free',["+args[1]+","+args[0]+"])";
            if(method.Name=="Allocate"){
                if(pars.Length==2&&method.IsGenericMethod){
                    var element=method.GetGenericArguments().Single();
                    CheckNativeElement(element);
                    var align=typeof(UnsafeUtility).GetMethod(nameof(UnsafeUtility.AlignOf),Type.EmptyTypes)
                        .MakeGenericMethod(element).Invoke(null,null);
                    return "R.pointers.utility('Allocate',["+args[0]+","+UnsafeUtility.SizeOf(element)+","+align+","+args[1]+"])";
                }
                if(pars.Length==4)return "R.pointers.utility('Allocate',["+string.Join(",",args)+"])";
            }
            throw new NotSupportedException("Unsupported allocation operation "+method.Name+".");
        }

        string KernelAllocation(MethodBase method,string args)
        {
            var pars=method.GetParameters();
            if((method.Name=="Allocate"&&pars.Length==3&&pars[0].ParameterType==typeof(long)&&
                pars[1].ParameterType==typeof(int)||method.Name=="Free"&&pars.Length==2&&pars[0].ParameterType.IsPointer)&&
                TypeKey(pars.Last().ParameterType)=="Unity.Collections.AllocatorManager+AllocatorHandle"){
                EnableAddresses();
                return "R.pointers.utility("+Quote(method.Name=="Allocate"?"Malloc":"Free")+","+args+")";
            }
            throw new NotSupportedException("Use a supported allocator handle for managed kernel storage.");
        }

        // Resolve player references back to the installed Editor before
        // asking Unity to describe its queue layout or packet encoding.
        Type CollectionProbe(Type owner)
        {
            var local=EditorType(owner);
            if(!CollectionsModule(local)||ModuleName(local.Assembly)=="Unity.Collections"&&
                UnityEditor.PackageManager.PackageInfo.FindForAssembly(local.Assembly)?.name!="com.unity.collections")
                throw new NotSupportedException("Expected the installed Unity Collections module.");
            return local;
        }

        internal static bool NativeStorage(Type t)
        {
            if(NativeTextType(t)||TableType(t)||UnsafeContainer(t)||StreamType(t)||DataStreamType(t)||BitStorageType(t))return true;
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

        internal bool UsesNativeSort {get;private set;}

        string SortCall(MethodBase method,string self,string args)
        {
            UsesNativeSort=UsesBuffers=true;
            var t=method.DeclaringType;
            var pars=method.GetParameters();
            var types=method.IsGenericMethod?method.GetGenericArguments():t.GetGenericArguments();
            var element=types[0];
            string id="null",layout="null";
            var custom=types.Length>1&&TypeKey(types[1])!="Unity.Collections.NativeSortExtension+DefaultComparer`1";
            if(custom||!element.IsPrimitive&&!element.IsEnum&&!InlineStorage(element)){
                var owner=custom?types[1]:element;
                var contract=(custom?typeof(System.Collections.Generic.IComparer<>):typeof(IComparable<>)).MakeGenericType(element);
                if(!contract.IsAssignableFrom(owner))
                    throw new NotSupportedException("The comparer must implement the sort element's comparison contract.");
                var comparison=owner.GetInterfaceMap(contract).TargetMethods.Single();
                if(!Compiles(comparison.DeclaringType))
                    throw new NotSupportedException("Compile the comparison method with the player assemblies.");
                Observe(owner);
                id=Id(comparison).ToString();
            }
            if(element==typeof(long)||element==typeof(ulong))UsesInt64=true;
            if(InlineStorage(element))UsesFixedValues=true;
            if(method.Name=="Schedule")UsesJobs=true;
            if(t.Name=="FixedListExtensions"||method.Name is "SortJob" or "Schedule"||pars.Any(p=>p.ParameterType.IsPointer||
               p.ParameterType.IsByRefLike||p.ParameterType.Name=="UnsafeList`1")){
                UsesMemoryViews=true;
                if(pars.Any(p=>p.ParameterType.IsByRefLike))UsesSpans=true;
                EnableAddresses();
                layout=RawLayout(element);
            }
            return "R.nativeSort("+Quote(method.Name)+","+self+","+args+","+Quote(TypeKey(element))+","+
                id+","+layout+","+(custom?"true":"false")+")";
        }

        string BufferCall(MethodBase method,string self,string args)
        {
            var owner=method.DeclaringType;
            if(owner.Name=="NativeSortExtension"||owner.Name=="FixedListExtensions"||owner.Name=="SortJob`2"||owner.Name=="SortJobDefer`2"||
                owner.DeclaringType?.Name=="NativeSortExtension")return SortCall(method,self,args);
            if(CollectionOperation(owner))return CollectionOperationCall(method,args);
            var view=ListViewCall(method,self,args);
            if(view!=null)return view;
            if(DataStreamType(owner))return DataStreamCall(method,self,args);
            if(UnsafeContainer(owner))return UnsafeContainerCall(method,self,args);
            if(StreamType(owner))return StreamCall(method,self,args);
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
                "BoundedPlane" or "TrackableId" or "XRAnchor" or "XRRaycast" or "XRTrackedImage" or "XRRaycastHit" or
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
                // The compiler executes these value types' property and method
                // bodies. Preserve their actual storage, including internal
                // handles. Validate every field recursively, as for user code.
                bool engine=Core2DRecord(element)&&element.IsValueType;
                bool managed=engine||element.IsValueType&&Compiles(element);
                if(element.IsGenericType||!managed&&!element.IsVisible||!element.IsLayoutSequential||
                   fields.Length==0||fields.Any(f=>!managed&&!f.IsPublic||f.Name=="__proto__"||f.Name.StartsWith("$",StringComparison.Ordinal)))
                    throw new NotSupportedException("Unsupported native element "+TypeKey(element)+".");
                foreach(var field in fields){
                    // Typed engine records may borrow existing storage. The
                    // underlying handles cannot be reinterpreted as bytes.
                    if(engine&&(field.FieldType==typeof(IntPtr)||
                        field.FieldType.FullName=="Unity.Collections.LowLevel.Unsafe.AtomicSafetyHandle"))continue;
                    CheckNativeElement(field.FieldType);
                }
                if(types["$structs"]==null)types["$structs"]=new Newtonsoft.Json.Linq.JObject();
                types["$structs"][TypeKey(element)]=true;
                return;
            }
            foreach(var field in fields)CheckNativeElement(field.FieldType);
        }

        static bool BufferElement(Type t)
        {
            if(t==typeof(Unity.Profiling.ProfilerCategory)||t==typeof(Unity.Profiling.ProfilerRecorderSample))return true;
            if(t==typeof(UnityEngine.Animations.GenericBinding)||t==typeof(UnityEngine.Animations.BoundProperty))return true;
            if(t.Namespace=="UnityEngine.Animations"&&t.Name is "TransformStreamHandle" or "PropertyStreamHandle" or
                "TransformSceneHandle" or "PropertySceneHandle" or "MuscleHandle")return true;
            if(TypeKey(t) is "Unity.AI.Navigation.LowLevel.NavNode" or "Unity.AI.Navigation.LowLevel.NavLocation" or
                "Experimental.AI.PolygonId" or "Experimental.AI.NavMeshLocation")return true;
            if(t.Namespace=="UnityEngine.LowLevelPhysics"&&t.Name is "GeometryHolder" or "ImmediateTransform" or "ImmediateContact"
                or "BoxGeometry" or "CapsuleGeometry" or "SphereGeometry" or "TriangleMeshGeometry" or "ConvexMeshGeometry" or "TerrainGeometry")return true;
            if(t.Namespace=="UnityEngine"&&ContactRecord(t.Name))return true;
            if(t==typeof(RaycastHit)||t.Namespace=="UnityEngine"&&PhysicsCommand(t.Name))return true;
            if(t==typeof(PhysicsShape2D)||t==typeof(ContactPoint2D)||t==typeof(RaycastHit2D))return true;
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

        // Pass a live view when the callee needs storage ownership or byte layout.
        string BufferParameter(MethodBase method,ParameterInfo p,string value)
        {
            var owner=method.DeclaringType;
            var name=method.Name;
            var t=p.ParameterType;
            if(t.IsByRef)t=t.GetElementType();
            var element=t.GetGenericArguments()[0];
            var key=TypeKey(element);
            if((TypeKey(owner) is "Unity.AI.Navigation.LowLevel.NavWorld" or "Experimental.AI.NavMeshQuery")&&
               (key is "System.Single" or "System.Byte" or "System.Int32" or "Vector3" or
                "Unity.AI.Navigation.LowLevel.NavNode" or "Unity.AI.Navigation.LowLevel.NavLocation" or
                "Experimental.AI.PolygonId" or "Experimental.AI.NavMeshLocation")){
                // Keep strided views and offsets. The world writes into caller storage.
                RequireNavQueries();
                return "R.get("+value+")";
            }
            if(name=="CopyToNativeArray"&&TypeKey(owner)=="ContactPair"&&key=="ContactPairPoint"){
                RequireContactEvents();
                return "R.get("+value+")";
            }
            if(owner==typeof(UnityEngine.Animations.GenericBindingUtility)){
                // BindProperties assigns fresh output arrays. GetValues writes
                // through the existing caller-owned buffers, including slices.
                CheckNativeElement(element);
                UsesBuffers=true;
                return p.ParameterType.IsByRef?value:"R.get("+value+")";
            }
            if(name=="GenerateContacts"&&TypeKey(owner)=="LowLevelPhysics.ImmediatePhysics"&&
                key is "LowLevelPhysics.GeometryHolder" or "LowLevelPhysics.ImmediateTransform" or
                    "LowLevelPhysics.ImmediateContact" or "System.Int32"){
                RequireGeometry(true);
                return "R.get("+value+")";
            }
            if(name=="ScheduleBatch"&&PhysicsCommand(TypeKey(owner))&&owner.Name.EndsWith("Command",StringComparison.Ordinal)){
                // The job reads from the original view and writes into the caller's
                // result blocks, including views with nonzero start offsets.
                var result=owner.Name=="ClosestPointCommand"?"Vector3":
                    owner.Name.StartsWith("Overlap",StringComparison.Ordinal)?"ColliderHit":"RaycastHit";
                if(p.Position==0&&owner==element||p.Position==1&&key==result){
                    RequireCommands(owner.Name);
                    return "R.get("+value+")";
                }
                throw new NotSupportedException("Unsupported "+owner.Name+" job buffer "+key);
            }
            if((owner==typeof(PhysicsShapeGroup2D)&&name=="GetShapeData"||
                owner==typeof(CustomCollider2D)&&(name=="GetCustomShapes"||name=="SetCustomShapes"||name=="SetCustomShape"))&&
                (element==typeof(PhysicsShape2D)||element==typeof(Vector2))){
                // These overloads are bidirectional. Passing a managed copy
                // here would lose writes to the caller's native allocation.
                UsesBuffers=UsesShapes2D=true;
                return "R.get("+value+")";
            }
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
               owner==typeof(UnityEngine.Profiling.Profiler)&&name=="GetAllCategories"&&element==typeof(Unity.Profiling.ProfilerCategory)||
               TypeKey(owner)=="Rendering.CullingResults"&&name is ("SetLightIndexMap" or "SetReflectionProbeIndexMap")&&element==typeof(int)||
               owner==typeof(UnityEngine.U2D.SpriteDataAccessExtensions)||
               owner==typeof(Sprite)&&(name=="GetBlendShapeFrame"||name=="UpdateBlendShapeFrame"||name=="AddBlendShapeFrame")||
               TypeKey(owner)=="ImageConversion"&&name.StartsWith("EncodeNativeArrayTo",StringComparison.Ordinal)||
               ComputeAPI(TypeKey(owner),name)||owner==typeof(Texture2D)&&(name=="SetPixelData"||name=="LoadRawTextureData")||
               owner==typeof(UnityEngine.Tilemaps.Tilemap)&&(
                   name=="SetTiles"&&(element==typeof(Vector3Int)||element==typeof(Color)||element==typeof(Matrix4x4))||
                   (name is "GetTileEntityIdsFromOffsets" or "GetTileEntityIdsFromBlockOffset")&&
                   (element==typeof(Vector3Int)||element.FullName=="UnityEngine.EntityId"))||
               owner==typeof(UnityEngine.Tilemaps.ITilemap)&&name=="RefreshTiles"&&element==typeof(Vector3Int)||
               TypeKey(owner)=="Tilemaps.TileAnimationEntityIdData"&&name=="set_animatedSpritesEntityIds"&&element.FullName=="UnityEngine.EntityId"||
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
                // The generic channel overloads use sizeof(T), not the names
                // of the type or its fields. Validate width at the call site so
                // callers can catch the same exceptions as in a player.
                if(owner==typeof(Mesh)&&name is ("SetVertices" or "SetNormals" or "SetTangents" or "SetColors" or "SetUVs" or "SetIndices")){
                    UsesBuffers=UsesMeshBuffers=UsesMeshes=true;
                    return "({$meshSource:R.get("+value+"),layout:"+RawLayout(element)+"})";
                }
            }
            throw new NotSupportedException("Unsupported "+key+" buffer for "+TypeKey(owner)+"."+name+". Use a managed array with the expected layout.");
        }
    }
}
