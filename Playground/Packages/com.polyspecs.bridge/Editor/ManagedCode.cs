using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using UnityEditor.Compilation;
using Newtonsoft.Json.Linq;
using UnityEngine;
using Assembly = System.Reflection.Assembly;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal void CaptureTypes(Action capture)
        {
            var previous = Format.compiled;
            try { Format.compiled=ScriptIdentity;capture(); }
            finally { Format.compiled=previous; }
        }

        readonly HashSet<string> literalNames = new HashSet<string>(StringComparer.Ordinal);
        readonly HashSet<Type> typeLiterals = new HashSet<Type>();
        readonly HashSet<Assembly> initializedModules = new HashSet<Assembly>();
        readonly HashSet<MethodInfo> reflected = new HashSet<MethodInfo>();
        readonly HashSet<Type> reflectedTypes = new HashSet<Type>();
        readonly HashSet<string> reflectionQueries = new HashSet<string>();
        bool dynamicTypeLookup,enumerateAssemblies,listAssemblies;
        readonly HashSet<Assembly> linkedTables=new HashSet<Assembly>();
        readonly HashSet<Type> discoveredTypes=new HashSet<Type>();
        MethodBase translating;
        readonly Dictionary<MethodBase,string> signatures = new Dictionary<MethodBase,string>();

        // Only consider code referenced by a player assembly. Neither editor
        // tools nor the contents of unrelated projects enter the compiler.
        // Discovering a library never roots its code or invokes its initializer.
        // Native-facing assemblies also contain ordinary managed data.
        // Lower their IL directly when their storage is serializable managed
        // fields, and no native representation is registered for the type.
        readonly Dictionary<Type,bool> recordTypes = new Dictionary<Type,bool>();
        // A package can own both a native-facing subsystem and ordinary
        // gameplay components derived from it. Compile the requested bodies
        // from its player image without making every type in the assembly a
        // managed script. This keeps references, events and engine objects at
        // the same bridge boundary used by application-authored subclasses.
        readonly HashSet<Type> implementations=new HashSet<Type>();
        readonly HashSet<Type> implementationFamilies=new HashSet<Type>();
        void IncludeType(Type t)
        {
            implementations.Add(t);
            if(t.IsGenericType)implementationFamilies.Add(t.GetGenericTypeDefinition());
        }
        internal void IncludeImplementation(params Type[] types)
        {
            foreach(var type in types){
                if(type==null||type.IsByRef||type.IsPointer||type.IsArray||type.IsInterface||
                    type.ContainsGenericParameters)throw new ArgumentException("Expected a concrete player implementation.");
                if(implementations.Contains(type))continue;
                IncludeModule(type.Assembly,false);
                IncludeType(type);
                IncludeType(PlayerType(type));
            }
        }
        // A managed package can bind its generic definition to a player
        // image and an argument to the Editor copy of a dependency (or
        // vice versa). Admit only the exact closed type requested by the
        // package. Matching the generic definition alone also admits users'
        // unrelated specializations.
        bool RetainedImplementation(Type type)
        {
            if(implementations.Contains(type))return true;
            if(!type.IsConstructedGenericType||type.ContainsGenericParameters||
               !implementationFamilies.Contains(type.GetGenericTypeDefinition()))return false;
            foreach(var retained in implementations)
                if(retained.IsConstructedGenericType&&SameClosedType(type,retained))return true;
            return false;
        }
        bool Implements(Type t)
        {
            // Reflection returns an open declaring type even for a closed
            // nested lambda cache. Reapply only the enclosing type arguments
            // before checking the explicitly selected implementation.
            var receiver=t;
            for(;t!=null;t=t.DeclaringType){
                if(RetainedImplementation(t))return true;
                if(t==receiver||!implementationFamilies.Contains(t)||receiver.ContainsGenericParameters)continue;
                var arity=t.GetGenericArguments().Length;
                var args=receiver.GetGenericArguments();
                if(args.Length<arity)continue;
                if(args.Length>arity)Array.Resize(ref args,arity);
                if(RetainedImplementation(t.MakeGenericType(args)))return true;
            }
            return false;
        }
        // Use the installed TextCore implementation for character tables,
        // fallback traversal, atlas growth and packing. Only the boundary
        // of the native face service belongs to the target runtime.
        static bool FontProgram(Type t)
        {
            if(t.Namespace!="UnityEngine.TextCore.Text"||ModuleName(t.Assembly)!="UnityEngine.TextCoreTextEngineModule")return false;
            while(t.IsNested)t=t.DeclaringType;
            return t.Name is "TextAsset" or "FontAsset" or "FontAssetUtilities" or "TextElement" or "Character" or
                "TextShaderUtilities" or "FontFeatureTable" or "TextResourceManager" or
                "TextEventManager" or "FastAction" or "FastAction`1" or "FastAction`2" or "FastAction`3";
        }
        // The player calls its internal native entries directly. The
        // engine also exposes UpdateNative* wrappers for the same entries.
        // Match only the static forms on the engine asset itself. In
        // particular the zero-argument instance methods do managed work.
        static string FaceEntry(MethodBase m)
        {
            if(!m.IsStatic||m.DeclaringType.FullName!="UnityEngine.TextCore.Text.FontAsset"||
                !FontProgram(m.DeclaringType))return null;
            return m.Name switch{
                "Create" when m.GetParameters().Length==15 => "CreateNativeFontAsset",
                "Destroy" when m.GetParameters().Length==2 => "DestroyNativeFontAsset",
                "UpdateSourceFontFile" or "UpdateFallbacks" or "UpdateFaceInfo" or "UpdateTabMultiple" or
                "UpdateRenderMode" or "UpdateNormalSpacingOffset" or "UpdateItalicAngle" or
                "UpdateBoldWeight" or "UpdateBoldSpacing" or "UpdateIsEditorFont" when
                    m.GetParameters().Length==2&&m.GetParameters()[0].ParameterType==typeof(IntPtr) =>
                    m.Name=="UpdateIsEditorFont"?m.Name:"UpdateNative"+m.Name.Substring(6),
                _ => null
            };
        }
        static bool NativeFaceCall(MethodBase m)
        {
            if(!m.IsStatic||m.DeclaringType.FullName!="UnityEngine.TextCore.Text.FontAsset")return false;
            if(FaceEntry(m)!=null)return true;
            if(m.Name is "TryGetGlyphIndex" or "TryGetGlyphMetrics")
                return m.GetParameters().Length==3&&m.GetParameters()[0].ParameterType==typeof(IntPtr);
            return m.Name is "CreateNativeFontAsset" or "DestroyNativeFontAsset" or "UpdateNativeFallbacks" or
                "UpdateNativeSourceFontFile" or "UpdateNativeFaceInfo" or "UpdateNativeRenderMode" or
                "UpdateNativeTabMultiple" or "UpdateNativeNormalSpacingOffset" or "UpdateNativeItalicAngle" or
                "UpdateNativeBoldWeight" or "UpdateNativeBoldSpacing" or "CreateHbFaceIfNeeded";
        }
        // The vector module owns the document model, path operations and
        // tessellator. They are managed player code and share an assembly.
        // Keep their interfaces and closure types together. Drawing still
        // crosses the normal Sprite, Mesh, texture and UI Toolkit bindings.
        static bool VectorProgram(Type t)=>ModuleName(t.Assembly)=="UnityEngine.VectorGraphicsModule";
        // Keep the managed menu model, its status delegates and generated
        // closure types together when compiling player code.
        static bool MenuProgram(Type t)
        {
            if(t.Namespace!="UnityEngine.UIElements"||ModuleName(t.Assembly)!="UnityEngine.UIElementsModule")return false;
            while(t.IsNested)t=t.DeclaringType;
            return t.Name is "DropdownMenu" or "DropdownMenuAction" or "DropdownMenuSeparator" or
                "DropdownMenuEventInfo" or "DropdownMenuItem" or "GenericDropdownMenu" or "AbstractGenericMenu" or
                "KeyboardNavigationManipulator" or "ContextualMenuManipulator" or
                "ContextualMenuManager" or "ContextualMenuPopulateEvent" or
                "EventCallbackGroupFactory`1" or "AlignmentUtils";
        }
        bool ScriptBody(Type t)=>MenuProgram(t)||VectorProgram(t)||FontProgram(t)||scripts.Contains(t.Assembly)||generatedXml.Contains(t.Assembly)||Implements(t)||HttpBody(t)||FrameworkRecord(t);
        // A package may put gameplay components and a native-facing API in
        // the same player assembly. Root the component and its managed base
        // classes without loading the subsystem's private startup callbacks
        // or replacing registered API boundaries with their engine-side IL.
        readonly Dictionary<Assembly,bool> mixedModules=new Dictionary<Assembly,bool>();
        bool ComponentModule(Assembly owner)
        {
            if(scripts.Contains(owner)||!playerModules.Contains(ModuleName(owner)))return false;
            if(mixedModules.TryGetValue(owner,out bool found))return found;
            Type[] available;
            try{available=owner.GetTypes();}
            catch(ReflectionTypeLoadException ex){available=ex.Types;}
            found=available.Any(t=>t!=null&&bindings.ContainsKey(TypeKey(t)));
            return mixedModules[owner]=found;
        }
        // A package can mix engine-backed services with ordinary assets.
        // The latter can be reached through a field, a factory or an accessor
        // even when no instance appears in a scene. Retain the package's
        // actual player IL and storage hierarchy, never a substitute asset.
        internal void IncludeAssetBody(Type type)
        {
            if(type==null||type.ContainsGenericParameters||!typeof(ScriptableObject).IsAssignableFrom(type)||
                type==typeof(ScriptableObject)||ScriptBody(type)||
                typeof(UnityEngine.Rendering.RenderPipelineAsset).IsAssignableFrom(type)||
                !type.Assembly.GetName().Name.StartsWith("Unity.",StringComparison.Ordinal)||
                !playerModules.Contains(ModuleName(type.Assembly)))return;
            var chain=new List<Type>();
            for(var t=type;t!=null&&t!=typeof(ScriptableObject);t=t.BaseType){
                if(!playerModules.Contains(ModuleName(t.Assembly))||bindings.ContainsKey(TypeKey(t))||
                    t.IsConstructedGenericType&&bindings.ContainsKey(TypeKey(t.GetGenericTypeDefinition())))return;
                const BindingFlags all=Instance|BindingFlags.Static|BindingFlags.DeclaredOnly;
                if(t.GetFields(all).Any(f=>f.FieldType.IsPointer||f.FieldType==typeof(IntPtr)||
                    f.FieldType==typeof(UIntPtr))||t.GetMethods(all).Any(m=>
                    (m.Attributes&MethodAttributes.PinvokeImpl)!=0||
                    (m.GetMethodImplementationFlags()&(MethodImplAttributes.InternalCall|MethodImplAttributes.Native))!=0))return;
                chain.Add(t);
            }
            IncludeImplementation(chain.ToArray());
        }
        void IncludeComponentBody(Type type)
        {
            if(!typeof(MonoBehaviour).IsAssignableFrom(type)||type==typeof(MonoBehaviour)||
                Implements(type))return;
            // Built-in managed components ship beside native services, but
            // are not game compilation units in the player's module list.
            // Retain the component chain in isolation. Register must never
            // turn an entire native engine module into the project's IL.
            if(!ComponentModule(type.Assembly)&&
                !ModuleName(type.Assembly).StartsWith("UnityEngine.",StringComparison.Ordinal))return;
            for(var t=type;t!=null&&t!=typeof(MonoBehaviour);t=t.BaseType){
                if(t!=type&&bindings.ContainsKey(TypeKey(t)))break;
                if(!ScriptBody(t))IncludeImplementation(t);
            }
        }
        internal void IncludeTileHierarchy(Type tile)
        {
            // A custom tile may inherit a rule implementation in a different
            // player image. Keep the native base classes at the API boundary.
            for(var t=tile;t!=null&&t!=typeof(UnityEngine.Tilemaps.TileBase)&&t!=typeof(UnityEngine.Tilemaps.Tile);t=t.BaseType){
                IncludeModule(t.Assembly);
                scripts.Add(t.Assembly);
                scripts.Add(PlayerType(t).Assembly);
            }
        }
        // Some player assemblies contain both engine-backed objects and
        // ordinary C# helpers. Admit reachable helper bodies by namespace,
        // including closed generics, callback contracts and nested caches.
        // Component and asset lifetimes still require explicit registration.
        readonly HashSet<(string module,string scope)> packageData=new HashSet<(string,string)>();
        internal void IncludePackageData(Type example)
        {
            IncludeModule(example.Assembly,false);
            var pair=(ModuleName(example.Assembly),example.Namespace);
            if(!packageData.Add(pair))return;
            foreach(var t in recordTypes.Keys.Where(t=>t.Namespace==example.Namespace&&
                ModuleName(t.Assembly)==pair.Item1).ToArray())recordTypes.Remove(t);
        }
        // Closed helpers such as a package's Handler<T> can implement
        // the same non-generic interface for unrelated argument types.
        // Match the key used by the virtual table to the constructed object
        // and its static storage, even in a mixed engine/player assembly.
        bool ScriptIdentity(Type type)=>ScriptBody(type)||
            type.IsConstructedGenericType&&(PlayerHelper(type)||ManagedFamily(type));

        // Use the closed name for ordinary managed helpers even when the
        // engine module also contains native entry points. Static fields,
        // newobj, serialized values and virtual slots must agree. Keep the
        // family name for types with a native host binding.
        bool ManagedFamily(Type type)
        {
            if(type.ContainsGenericParameters||bindings.ContainsKey(TypeKey(type.GetGenericTypeDefinition())))return false;
            if(ManagedStrings(type))return true;
            if(type.Assembly==typeof(Time).Assembly){
                var root=type;
                while(root.IsNested)root=root.DeclaringType;
                return root.FullName is "UnityEngine.Pool.GenericPool`1" or "UnityEngine.Pool.UnsafeGenericPool`1"||
                    root.IsConstructedGenericType&&root.GetGenericTypeDefinition().FullName is
                        "UnityEngine.Pool.GenericPool`1" or "UnityEngine.Pool.UnsafeGenericPool`1";
            }
            if(type.Namespace=="UnityEngine.Rendering"&&ModuleName(type.Assembly)=="Unity.RenderPipelines.Core.Runtime"){
                var root=type;
                while(root.IsNested)root=root.DeclaringType;
                return root.Name is "TProfilingSampler`1" or "ObservableList`1";
            }
            return false;
        }
        bool PlayerHelper(Type type)
        {
            if(type.IsArray||type.IsEnum||type.IsPointer||type.IsByRef||type.ContainsGenericParameters||
                type.IsExplicitLayout||type.IsByRefLike||typeof(UnityEngine.Object).IsAssignableFrom(type)||
                typeof(Delegate).IsAssignableFrom(type))return false;
            // Named UnityEvents in mixed assemblies can have constructors
            // and additional C# logic. Keep the concrete type and let its
            // managed call to UnityEvent<T> initialize the listener store.
            bool signal=typeof(UnityEngine.Events.UnityEventBase).IsAssignableFrom(type)&&
                type.Assembly!=typeof(UnityEngine.Events.UnityEventBase).Assembly&&
                playerModules.Contains(ModuleName(type.Assembly));
            if(!signal&&(packageData.Count==0||
                !packageData.Contains((ModuleName(type.Assembly),type.Namespace))))return false;
            for(var owner=type;owner!=null&&owner!=typeof(object)&&owner!=typeof(ValueType);owner=owner.BaseType){
                if(signal&&owner!=type&&owner.Assembly==typeof(UnityEngine.Events.UnityEventBase).Assembly)
                    return bindings.ContainsKey(TypeKey(owner));
                if(bindings.ContainsKey(TypeKey(owner.IsConstructedGenericType?owner.GetGenericTypeDefinition():owner)))return false;
                const BindingFlags all=Instance|BindingFlags.Static|BindingFlags.DeclaredOnly;
                if(owner.GetFields(all).Any(f=>f.FieldType.IsPointer||f.FieldType==typeof(IntPtr)||
                    f.FieldType==typeof(UIntPtr)))return false;
                if(owner.GetMethods(all).Any(m=>(m.Attributes&MethodAttributes.PinvokeImpl)!=0||
                    (m.GetMethodImplementationFlags()&(MethodImplAttributes.InternalCall|MethodImplAttributes.Native))!=0))return false;
            }
            return true;
        }

        internal bool Compiles(Type type)
        {
            if(ScriptBody(type))return true;
            if(recordTypes.TryGetValue(type,out var lower))return lower;
            lower=PlayerHelper(type)||ManagedRecord(type);
            recordTypes.Add(type,lower);
            return lower;
        }
        // These managed entry points call public component members. In
        // particular, Transform's iterator rereads childCount on every step.
        // This storage and its lifetime belong to the bridge. Only the
        // operations on the stored value run the engine's managed code.
        static bool NativeReferenceValue(MethodBase method)=>
            method.DeclaringType.Name=="NativeReference`1"&&CollectionsModule(method.DeclaringType)&&
            method.Name is "Equals" or "GetHashCode" or "op_Equality" or "op_Inequality";
        // Use the installed player's implementations for operations whose
        // semantics depend on overload selection, locale or the runtime's
        // hash seed. Native arithmetic remains on the value fast path.
        static bool EngineValueBody(MethodBase method)
        {
            var owner=method.DeclaringType;
            if(owner.Assembly!=typeof(Vector3).Assembly||!owner.IsValueType)return false;
            var name=method.Name;
            // The description overload builds a pass list, owns any temporary
            // state arrays and releases them after the native list snapshots them.
            if(owner.Namespace=="UnityEngine.Rendering"&&owner.Name=="ScriptableRenderContext"&&
                name=="CreateRendererList"&&method.GetParameters()[0].ParameterType.FullName==
                    "UnityEngine.Rendering.RendererUtils.RendererListDesc")return true;
            if(owner.Namespace=="UnityEngine.Rendering"&&owner.Name=="RendererListParams"&&
                name is "Dispose" or "Validate" or "Equals" or "GetHashCode" or "op_Equality" or "op_Inequality")return true;
            if(owner.Namespace=="UnityEngine.Rendering"&&owner.Name=="CullingResults"&&
                name is "op_Equality" or "op_Inequality")return true;
            if(owner.Namespace=="UnityEngine.Rendering"&&owner.Name=="ShadowSplitData")
                return name is not ("GetCullingPlane" or "SetCullingPlane")&&ManagedBody(method)!=null;
            // The player owns the scalar fields, policy, comparisons and
            // property validation. Only fixed arrays cross the host boundary.
            if(owner.Namespace=="UnityEngine.Rendering"&&owner.Name=="ScriptableCullingParameters")
                return name.StartsWith("get_",StringComparison.Ordinal)||name.StartsWith("set_",StringComparison.Ordinal)||
                    name is "Equals" or "GetHashCode";
            if(owner==typeof(RefreshRate))return name is "Equals" or "GetHashCode" or "CompareTo" or
                "Gcd" or "op_Equality" or "op_Inequality";
            if(owner==typeof(Resolution))return name is "Equals" or "GetHashCode" or "op_Equality" or "op_Inequality";
            if(owner==typeof(Matrix4x4)||owner==typeof(Bounds)||owner==typeof(Plane)||owner==typeof(Rect))
                return name is "Equals" or "ToString" or "GetHashCode" or "op_Equality" or "op_Inequality"||
                    owner==typeof(Rect)&&name is "get_bottom" or "get_left" or "get_right" or "get_top";
            if(owner==typeof(Color)&&name=="op_Multiply"&&method.GetParameters().Last().ParameterType==typeof(Vector4))return true;
            if(owner==typeof(Vector2)&&name=="SqrMagnitude"&&!method.IsStatic)return true;
            // Color32's packed rgba field overlays the public channels.
            if(owner==typeof(Color32)&&name=="Equals")
                return method.GetParameters()[0].ParameterType==typeof(object);
            if(owner==typeof(Vector2)||owner==typeof(Vector3)||owner==typeof(Vector4)||owner==typeof(Quaternion)||
                owner==typeof(Color)||owner==typeof(Color32))
                return name is "Equals" or "ToString";
            return false;
        }

        // Host-backed structs store public components, not the Editor's
        // private field names. Read their storage without allocating a proxy.
        static string ValueMember(FieldInfo field)
        {
            var t=field.DeclaringType;
            var key=field.Name;
            if(t.Assembly==typeof(Vector3).Assembly&&t.Namespace=="UnityEngine.Rendering"&&
                t.Name=="ScriptableCullingParameters"&&key.StartsWith("m_",StringComparison.Ordinal))
                return key=="m_LODParameters"?"lodParameters":char.ToLowerInvariant(key[2])+key.Substring(3);
            if(t==typeof(Resolution))return key switch{
                "m_Width"=>"width","m_Height"=>"height","m_RefreshRate"=>"refreshRateRatio",_=>key};
            if(t==typeof(Rect))return key switch{
                "m_XMin"=>"x","m_YMin"=>"y","m_Width"=>"width","m_Height"=>"height",_=>key};
            if(t==typeof(Plane))return key switch{"m_Distance"=>"distance","m_Normal"=>"normal",_=>key};
            if(t==typeof(Bounds))return key switch{"m_Center"=>"center","m_Extents"=>"extents",_=>key};
            return key;
        }

        // Some packages combine native providers and ordinary IL in a single
        // class. Import a complete method family without pulling in its host
        // lifecycle. Type identity follows the player's assembly, including
        // closed generic method calls made by game code.
        readonly HashSet<(Type Owner,string Method)> providerBodies=new HashSet<(Type,string)>();
        // A provider can own an engine-facing component whose collections,
        // pooled event arguments and static state still belong to its player
        // assembly. Retain the constructor independently of scene callbacks.
        readonly HashSet<Type> providerState=new HashSet<Type>();
        internal int ProviderInitializer(Type host)
        {
            IncludeModule(host.Assembly,false);
            var player=PlayerType(host);
            var ctor=player.GetConstructor(Instance,null,Type.EmptyTypes,null);
            if(!typeof(MonoBehaviour).IsAssignableFrom(player)||player.IsAbstract||
                player.ContainsGenericParameters||ctor==null||ctor.GetMethodBody()==null)
                throw new NotSupportedException("Expected a concrete player component with an initializer: "+host);
            providerState.Add(player);
            EnsureInitializer(player);
            // Delegate caches belong to the same image as the owning method.
            // Private Roslyn helper names can change with player defines.
            foreach(var t in player.GetNestedTypes(BindingFlags.Public|BindingFlags.NonPublic))
                if(t.IsDefined(typeof(System.Runtime.CompilerServices.CompilerGeneratedAttribute),false)&&
                    !t.ContainsGenericParameters&&!t.IsInterface)IncludeType(t);
            return Id(ctor);
        }

        // Constructors of managed reference records can run even when an
        // engine service supplies the object's properties at runtime.
        internal void IncludeRecordConstructor(Type type)
        {
            IncludeModule(type.Assembly,false);
            var t=PlayerType(type);
            if(!t.IsClass||t.ContainsGenericParameters||typeof(UnityEngine.Object).IsAssignableFrom(t)||
                typeof(Delegate).IsAssignableFrom(t)||!playerModules.Contains(ModuleName(t.Assembly)))
                throw new ArgumentException("Expected a player record type.");
            var ctors=t.GetConstructors(Instance);
            if(ctors.Length!=1||ctors[0].GetParameters().Length!=0||ctors[0].GetMethodBody()==null)
                throw new NotSupportedException("Expected one managed default constructor for "+TypeKey(t));
            providerBodies.Add((type,".ctor"));
            providerBodies.Add((t,".ctor"));
        }

        internal void IncludeProviderMethods(Type owner,params string[] names)
        {
            IncludeModule(owner.Assembly,false);
            var player=PlayerType(owner);
            const BindingFlags all=BindingFlags.Instance|BindingFlags.Static|BindingFlags.Public|
                BindingFlags.NonPublic|BindingFlags.DeclaredOnly;
            var methods=player.GetMethods(all);
            providerState.Add(player);
            // C# factors local functions and captured predicates out of the
            // entry point. Learn their names from the compiled player, never
            // from editor metadata tokens or Roslyn's generated ordinal.
            // Type initializers can own pooled factories. Burst emits an
            // extra managed body behind attributed static forwarders.
            bool Local(MethodInfo method)=>method.Name.StartsWith("<.cctor>",StringComparison.Ordinal)||
                names.Any(entry=>method.Name.StartsWith("<"+entry+">",StringComparison.Ordinal));
            foreach(var method in methods)
                if(Local(method)&&method.IsDefined(typeof(System.Runtime.CompilerServices.CompilerGeneratedAttribute),false))
                    providerBodies.Add((player,method.Name));
            foreach(var nested in player.GetNestedTypes(BindingFlags.Public|BindingFlags.NonPublic))
                if(!nested.ContainsGenericParameters&&nested.IsDefined(typeof(System.Runtime.CompilerServices.CompilerGeneratedAttribute),false)&&
                    nested.GetMethods(all).Any(Local))IncludeType(nested);
            foreach(var name in names){
                if(!methods.Any(m=>m.Name==name)||methods.Any(m=>m.Name==name&&
                    (m.IsAbstract||m.GetMethodBody()==null)))
                    throw new NotSupportedException("Expected a complete managed implementation of "+TypeKey(player)+"."+name);
                providerBodies.Add((owner,name));
                providerBodies.Add((player,name));
                if(methods.Any(m=>m.IsStatic&&m.Name==name+"$BurstManaged"))
                    providerBodies.Add((player,name+"$BurstManaged"));
            }
        }
        // Keep Timeline's validation, overlap math, curve construction and
        // extrapolation in the installed player's code. The scene snapshot
        // owns the track links and built-in asset metadata.
        static bool TimelineClipType(Type t)=>t.FullName=="UnityEngine.Timeline.TimelineClip"&&ModuleName(t.Assembly)=="Unity.Timeline";
        static bool ClipTimingBody(MethodBase method)
        {
            if(!TimelineClipType(method.DeclaringType))return false;
            var name=method.Name;
            if(name is "get_clipCaps" or "get_animationClip" or "get_clipAssetDuration" or "set_asset" or
                "set_parentTrack" or "get_underlyingAsset")return false;
            return name.StartsWith("get_",StringComparison.Ordinal)||name.StartsWith("set_",StringComparison.Ordinal)||
                name is ".cctor" or "GetParentTrack" or "EvaluateMixIn" or "EvaluateMixOut" or
                "ToLocalTime" or "ToLocalTimeUnbound" or "FromLocalTimeUnbound" or
                "IsPreExtrapolatedTime" or "IsPostExtrapolatedTime" or "IsExtrapolatedTime" or
                "SanitizeTimeValue" or "GetDefaultMixInCurve" or "GetDefaultMixOutCurve" or "GetExtrapolatedTime" or
                "ConformEaseValues" or "CalculateEasingRatio" or "UpdateDirty" or "ToString";
        }

        // Keep the installed SubsystemsModule list validation, navigation
        // through descriptors, events and display fallback. Only native XR
        // calls cross the platform boundary.
        static bool IntegratedBody(MethodBase method)
        {
            var t=method.DeclaringType;
            if(t==null)return false;
            if(t.Namespace=="UnityEngine"&&t.Assembly==typeof(SubsystemManager).Assembly){
                if(t.Name=="IntegratedSubsystem`1")
                    return method.Name is ".ctor" or "get_subsystemDescriptor" or "get_SubsystemDescriptor";
                return method.Name==".ctor"&&t.Name is ("IntegratedSubsystem" or "IntegratedSubsystemDescriptor" or "IntegratedSubsystemDescriptor`1");
            }
            if(t.Namespace!="UnityEngine.XR"||ModuleName(t.Assembly)!="UnityEngine.XRModule")return false;
            return t.Name switch{
                "XRInputSubsystem"=>method.Name is ".ctor" or "TryGetInputDevices" or "TryGetBoundaryPoints"
                    or "add_trackingOriginUpdated" or "remove_trackingOriginUpdated" or "add_boundaryChanged" or "remove_boundaryChanged",
                "XRInputSubsystemDescriptor" or "XRDisplaySubsystemDescriptor"=>method.Name==".ctor",
                "XRSettings"=>method.Name is "set_renderViewportScale" or "LoadDeviceByName",
                // Retain the player's display lookup. With no Unity compositor
                // the default provider owns the return code and out value.
                "XRStats"=>method.Name is "TryGetGPUTimeLastFrame" or "TryGetDroppedFrameCount" or "TryGetFramePresentCount",
                "XRDevice"=>method.Name is "get_refreshRate" or "get_fovZoomFactor" or "set_fovZoomFactor",
                "XRDisplaySubsystem"=>method.Name is ".ctor" or ".cctor" or "get_activeSubsystem" or "get_activeSubsystemOrStub",
                "XRDisplaySubsystemDefault"=>method.GetMethodBody()!=null,
                "Eyes"=>!method.Name.StartsWith("Eyes_",StringComparison.Ordinal)&&method.GetMethodBody()!=null,
                _=>false
            };
        }

        static bool EngineServiceField(FieldInfo field)
        {
            if(field.DeclaringType.FullName=="Unity.Scripting.StackTrace"&&ModuleName(field.DeclaringType.Assembly)=="Unity.Scripting")
                return field.Name=="s_BasePath"&&field.FieldType==typeof(string);
            if(field.DeclaringType==typeof(Application))
                return field.Name=="s_RegisterLogCallbackDeprecated"&&field.FieldType==typeof(Application.LogCallback);
            if(field.DeclaringType==typeof(UnityEngine.Rendering.RendererListParams))
                return field.Name=="Invalid"&&field.FieldType==field.DeclaringType;
            if(field.DeclaringType==typeof(RectTransformUtility))
                return field.Name=="s_Corners"&&field.FieldType==typeof(Vector3[]);
            // Input's singleton fields default to null. The Editor-only
            // cleanup delegate in its static initializer is not a service.
            if(field.DeclaringType==typeof(Input))
                return field.Name is "s_MainGyro" or "locationServiceInstance" or "compassInstance";
            return field.DeclaringType.FullName is "UnityEngine.XR.XRDisplaySubsystem" or "UnityEngine.XR.XRDisplaySubsystemDefault";
        }
        // Keep Unity's typed casts, array conversion and virtual calls. The
        // native entry points are below ResourcesAPI, so base.Load cannot
        // re-enter an override. A request resolves against the active API on
        // every read, including when the override changed after submission.
        static bool ResourceBody(MethodBase m)
        {
            var t=m.DeclaringType;
            if(t==typeof(ResourcesAPI))return !m.IsStatic;
            if(t==typeof(Resources))return m.Name is "Load" or "LoadAll" or "LoadAsync" or
                "UnloadAsset" or "FindObjectsOfTypeAll" or "ConvertObjects";
            if(t==typeof(ResourceRequest))return m.Name is "GetResult" or "get_asset"||
                m.IsConstructor&&m.GetParameters().Length==0;
            return t==typeof(Shader)&&m.Name=="Find";
        }
        bool EngineBody(MethodBase method)=>
            // The one-enum overload may select inactive objects or choose
            // an ordering. Unity forwards both to the same three-argument
            // call, with explicit defaults. Retain the player overloads and
            // typed conversion instead of guessing from the integer value.
            (method.DeclaringType==typeof(UnityEngine.Object)&&method.Name is
                ("FindObjectsByType" or "FindAnyObjectByType" or "FindFirstObjectByType" or
                 "FindObjectsOfType" or "FindObjectOfType" or "FindSceneObjectsOfType" or
                 "FindObjectsOfTypeAll")&&ManagedBody(method)!=null)||
            // Light.shape is still a managed auto-property on the mobile
            // player. It is independent of the photometric light type.
            method.DeclaringType==typeof(Light)&&method.Name is ("get_shape" or "set_shape")||
            // Keep the player's stream progress rules and replaceable
            // logging subscription on top of the ordinary event accessors.
            method.DeclaringType==typeof(Application)&&method.Name is
                ("RegisterLogCallback" or "RegisterLogCallbackThreaded" or "GetStreamProgressForLevel" or "get_streamedBytes")||
            method.DeclaringType==typeof(StackTraceUtility)||
            method.DeclaringType.FullName=="Unity.Scripting.StackTrace"&&ModuleName(method.DeclaringType.Assembly)=="Unity.Scripting"||
            // A package can retain an overload with the legacy session
            // origin even when the scene supplies an XROrigin. Run its
            // ordinary forwarding accessors against that same origin.
            method.DeclaringType.FullName=="UnityEngine.XR.ARFoundation.ARSessionOrigin"&&
                ModuleName(method.DeclaringType.Assembly)=="Unity.XR.ARFoundation"&&
                method.Name is ("get_camera" or "set_camera" or "get_trackablesParent")||
            ResourceBody(method)||IntegratedBody(method)||
            // Keep the 6.7 generic layout validation and Allocator.None view.
            method.DeclaringType==typeof(TextAsset)&&method.Name is ("GetData" or "get_dataSize")||
            // Use the player's service wrappers, default Start arguments,
            // LocationInfo and AccelerationEvent accessors and array loop.
            method.DeclaringType==typeof(Input)&&method.Name is
                ("get_accelerationEvents" or "get_gyro" or "get_location" or "get_compass" or ".ctor")||
            method.DeclaringType==typeof(LocationService)&&method.Name is
                (".ctor" or "get_status" or "get_isEnabledByUser" or "get_lastData" or "Start" or "Stop")||
            (method.DeclaringType==typeof(Compass)||method.DeclaringType==typeof(Gyroscope))&&
                method.IsSpecialName&&!method.IsStatic&&method.GetMethodBody()!=null||
            ClipTimingBody(method)||
            providerBodies.Count!=0&&providerBodies.Contains((method.DeclaringType,method.Name))||
            // Legacy quad submissions populate a temporary Mesh through the
            // player's vertex-channel loops, then CanvasRenderer copies it.
            method.DeclaringType==typeof(CanvasRenderer)&&method.Name=="SetVertices"||
            EngineValueBody(method)||RectBody(method)||LayoutAccessor(method)||WideMath(method)||MathBody(method)||LocalizedBody(method)||
            NativeReferenceValue(method)||
            method.DeclaringType==typeof(LODGroup)&&method.Name is
                ("get_globalIlluminationLOD" or "set_globalIlluminationLOD" or "SetLODS")||
            method.DeclaringType==typeof(Renderer)&&method.Name is
                ("get_castShadows" or "set_castShadows" or "get_motionVectors" or "set_motionVectors" or
                 "get_useLightProbes" or "set_useLightProbes")||
            // Run Unity's overloads, including its quality-level
            // enumeration and finally block, on the exported profiles.
            method.DeclaringType==typeof(QualitySettings)&&
                method.Name is ("ForEach" or "get_currentLevel" or "set_currentLevel")||
            // Let the installed package decide whether an implicit conversion
            // takes a defensive struct copy before constructing a span.
            method.IsStatic&&method.Name=="op_Implicit"&&method is MethodInfo cast&&
                cast.ReturnType.IsByRefLike&&InlineStorage(method.DeclaringType)||
            method.DeclaringType==typeof(System.Environment)&&method.Name=="get_CommandLine"||
            method.DeclaringType==typeof(Transform)&&method.Name=="GetEnumerator"||
            // Use the player's own fence construction, fallback, validation and
            // queue rules. Only native handles originate in the backend.
            (method.DeclaringType==typeof(Graphics)||TypeKey(method.DeclaringType)=="Rendering.CommandBuffer")&&
            method.Name is ("CreateAsyncGraphicsFence" or "CreateGraphicsFence" or "WaitOnAsyncGraphicsFence")||
            TypeKey(method.DeclaringType)=="Rendering.CommandBuffer"&&method.Name=="DrawMultipleMeshes"||
            TypeKey(method.DeclaringType) is ("GraphicsBuffer+IndirectDrawArgs" or "GraphicsBuffer+IndirectDrawIndexedArgs")&&
                method.GetMethodBody()!=null||
            // Keep the installed player's text validation, settings
            // equality, lazy collection caches and preferred-size rules.
            TypeKey(method.DeclaringType) is ("CharacterInfo" or "TextGenerationSettings" or "Sprites.DataUtility")&&
                method.GetMethodBody()!=null||
            TypeKey(method.DeclaringType)=="TextGenerator"&&method.Name is
                ("get_characterCountVisible" or "ValidatedSettings" or "Invalidate" or "GetCharacters" or
                 "GetLines" or "GetVertices" or "GetPreferredWidth" or "GetPreferredHeight" or
                 "PopulateWithErrors" or "Populate" or "PopulateWithError" or "PopulateAlways" or
                 "get_verts" or "get_characters" or "get_lines")||
            TypeKey(method.DeclaringType)=="TextCore.NativeTextGenerationSettings"&&method.Name=="get_Default"||
            TypeKey(method.DeclaringType)=="UI.Text"&&method.Name is "AssignDefaultFont" or "AssignDefaultFontIfNecessary" or "GetTextAnchorPivot"||
            TypeKey(method.DeclaringType)=="UI.InputField"&&method.Name=="Validate"||
            ForwardingBody(method);

        // This namespace ships value types, operators, constants and rate
        // reduction in the installed Core module. Only the native calls
        // below those managed implementations need a host boundary.
        static bool IntegerTimeRecord(Type t)=>t.Assembly==typeof(Time).Assembly&&
            t.Namespace=="Unity.IntegerTime"&&!t.IsArray&&!t.IsByRef&&!t.IsPointer&&!t.IsEnum;
        static bool IntegerTimeCall(MethodBase m)=>m.IsStatic&&IntegerTimeRecord(m.DeclaringType)&&
            m.Name.EndsWith("_Injected",StringComparison.Ordinal)&&ManagedBody(m)==null;
        readonly HashSet<MethodInfo> functionPointers=new HashSet<MethodInfo>();
        bool delegateMetadata;
        // Retain only taken function addresses and the concrete targets of
        // virtual method groups. Keep them out of general string-based lookup.
        void FinishFunctionPointers()
        {
            if(!delegateMetadata)return;
            types["$reflection"]??=new JObject();
            var entries=new JObject();
            var targets=new SortedSet<int>();
            foreach(var m in functionPointers){
                if(ids.TryGetValue(m,out int id))targets.Add(id);
                if(slots.TryGetValue(m,out int slot))
                    foreach(var item in ((JObject)types["$dispatch"][slot]).Properties())targets.Add((int)item.Value);
            }
            foreach(int id in targets){
                if(methods[id] is not MethodInfo m)continue;
                var descriptor=new JObject{
                    {"name",m.Name},{"id",id},{"token",m.MetadataToken},{"owner",TypeKey(m.DeclaringType)},
                    {"flags",(m.IsPublic?16:32)|(m.IsStatic?8:4)},
                    {"returns",RuntimeKey(m.ReturnType)},{"args",new JArray(m.GetParameters().Select(p=>RuntimeKey(p.ParameterType)))}
                };
                if(!m.ReturnType.IsByRef&&!m.ReturnType.IsPointer&&!m.ReturnType.IsByRefLike&&
                   !m.GetParameters().Any(p=>p.ParameterType.IsPointer||p.ParameterType.IsByRefLike||
                        p.ParameterType.IsByRef&&(p.ParameterType.GetElementType().IsPointer||p.ParameterType.GetElementType().IsByRefLike))){
                    if(m.ReturnType!=typeof(void))descriptor["result"]=ValueShape(m.ReturnType);
                    descriptor["params"]=new JArray(m.GetParameters().Select(p=>{
                        var shape=ValueShape(p.ParameterType);
                        if(p.ParameterType.IsByRef)shape.Add(p.IsOut?2:1);
                        return shape;
                    }));
                }
                entries[id.ToString(System.Globalization.CultureInfo.InvariantCulture)]=descriptor;
            }
            types["$delegateMethods"]=entries;
        }
        static bool EngineGuid(Type t)=>t.FullName=="UnityEngine.GUID"&&t.Assembly==typeof(Time).Assembly;
        static bool NativeGuid(MethodBase m)=>m.IsStatic&&EngineGuid(m.DeclaringType)&&
            m.Name is "HexToGUIDInternal" or "GUIDToHexInternal" or "GenerateGUIDInternal";
        static bool ManagedStrings(Type t)
        {
            if(t==null||t.IsGenericParameter||t.IsArray||t.IsPointer||t.IsByRef||t.IsEnum||
                typeof(Delegate).IsAssignableFrom(t)||typeof(UnityEngine.Object).IsAssignableFrom(t))return false;
            var module=t.Assembly.GetName().Name;
            if(module=="UnityEngine.SmartStringsModule")return true;
            if(module!="UnityEngine.LocalizationRuntimeModule")return false;
            if(t.IsNested)return t.DeclaringType.FullName is "Unity.Localization.ResourceDatabase" or "Unity.Localization.SharedTableData"||ManagedStrings(t.DeclaringType);
            if(t.IsInterface)return t.Name is "IMetadata" or "IVariantSelector" or "IPostProcessValueLocale" or "ILocalizedStringList" or "IResourceEntry" or "IStringEntry" or "IAssetEntry" or
                "IVariantStringEntry" or "IVariantAssetEntry" or "IVariantEntry" or "IKeyGenerator" or "IAsyncAssetEntry" or "ISynchronousAssetEntry" or "ISynchronousVariantAssetEntry";
            if(t.Name is "DistributedUIDGenerator" or "LocalizedAsset`1" or "LocaleAssetCache" or "ResourceAssetEntry" or "ResourceRelease" or "SubAssetAddress")return true;
            if(t.Name is "VariantSelectorMetadata" or "AwaitableUtility" or "VariantStringEntry" or "VariantResolver" or "Variant`1" or "VariantAssetEntry" or "AssetEntry" or "AssetEntryBase`1")return true;
            return t.Name is "ChainedVariableGroup" or "ResourceEntryBase" or "MetadataCollection" or "LocaleIdentifier" or "Locale" or "TableReference" or "TableEntryReference" or "LocalVariablesGroup" or "NamedVariable"
                or "LocalizedReference" or "LocalizedString" or "LocalizedStringList" or "LocalizedEntry`1" or "StringEntry" or "Scope";
        }
        // Run the installed managed API, including its constructors, helpers,
        // validation and overloads. Only cross into the physics host where
        // Unity switches from these methods to its internal engine interface.
        static bool Core2DBuffer(MethodBase m)=>
            ModuleName(m.DeclaringType.Assembly)=="UnityEngine.PhysicsCore2DModule"&&
            (m.IsGenericMethod&&m.IsStatic&&m.Name=="ToNativeArray"&&
                m.DeclaringType.FullName=="Unity.U2D.Physics.PhysicsWorld+DrawResults"||
            m.DeclaringType.FullName=="Unity.U2D.Physics.Scripting2D+PhysicsBuffer"&&
            (m.IsGenericMethod&&m.Name is ("ToNativeArray" or "ToSpan" or "ToReadOnlySpan" or "FromSpan" or "FromNativeArray" or "As" or "AsEngineObject")||
             !m.IsStatic&&m.Name is ("Dispose" or "get_isValid" or "get_isEmpty")));
        static bool Core2DRecord(Type t)=>t.Namespace=="Unity.U2D.Physics"&&
            ModuleName(t.Assembly)=="UnityEngine.PhysicsCore2DModule"&&
            !t.IsArray&&!t.IsByRef&&!t.IsPointer&&!t.IsEnum&&
            !typeof(Delegate).IsAssignableFrom(t)&&
            t.Name is not ("Scripting2D" or "PhysicsSpaceScripting2D" or "PhysicsDestructorScripting2D" or "PhysicsComposerScripting2D");

        // UI Toolkit exposes these inline arrays through a by-ref indexer.
        // Its unsafe implementation uses pointer arithmetic. Bind only the
        // engine's closed, sequential, homogeneous storage and return an
        // address into the caller's struct. Ordinary IL still validates the
        // logical count, handles value copies and formats the result.
        static int PanelSlots(Type t)
        {
            if(t.Namespace!="UnityEngine.UIElements.Layout"||!t.IsValueType||
                !t.IsGenericType||t.ContainsGenericParameters||!t.IsLayoutSequential||
                !t.Name.StartsWith("FixedBuffer",StringComparison.Ordinal)||
                ModuleName(t.Assembly)!="UnityEngine.UIElementsModule")return 0;
            var arguments=t.GetGenericArguments();
            if(arguments.Length!=1||!arguments[0].IsValueType)return 0;
            var fields=t.GetFields(BindingFlags.Instance|BindingFlags.NonPublic|BindingFlags.Public)
                .OrderBy(f=>f.MetadataToken).ToArray();
            if(fields.Length==0||fields.Length>64||t.Name!="FixedBuffer"+fields.Length+"`1")return 0;
            for(var i=0;i<fields.Length;i++)
                if(fields[i].Name!="__"+i||fields[i].FieldType!=arguments[0])return 0;
            return fields.Length;
        }

        bool ManagedRecord(Type type)
        {
            // The player's placement, connected-neighbor flood fill, tile
            // validation and group filters run on the exported Terrain data.
            if(type==typeof(PatchExtents))return true;
            if(type.Namespace=="UnityEngine.TerrainUtils"&&!type.HasElementType&&!type.IsEnum&&
               ModuleName(type.Assembly)=="UnityEngine.TerrainModule")return true;
            // The installed player supplies managed reference implementations
            // and feature probes in the same namespace as the vector records.
            // Lower only reachable IL. The probes decide which branches run,
            // including the player's exceptions for unsupported operations.
            if(type.Namespace=="Unity.Burst.Intrinsics"&&!type.HasElementType&&!type.IsEnum&&
                ModuleName(type.Assembly) is "UnityEngine.BurstModule" or "Unity.Burst")return true;
            // TypeTraits computes the facts from System.Type and attributes.
            // Keep the installed implementation for both direct callers and
            // toolkit code, including each closed generic initializer.
            if(type.Namespace=="Unity.Properties"&&type.Name is ("TypeTraits" or "TypeTraits`1")&&
                ModuleName(type.Assembly)=="UnityEngine.PropertiesModule")return true;
            if(PanelSlots(type)>0)return true;
            if(type.Namespace=="UnityEngine.UIElements"&&ModuleName(type.Assembly)=="UnityEngine.UIElementsModule"){
                var record=type;
                while(record.IsNested)record=record.DeclaringType;
                // The value types format their members through DebugString<T>.
                // Keep the generic style interface and its managed extension
                // together so a boxed value retains its keyword and payload.
                // Keep selection masks as real CLI value types, including span and enum conversions.
                if(record.Name=="ToggleButtonGroupState")return true;
                if(record.Name is "TextAutoSize" or "StyleTextAutoSize" or
                    "Curvature" or "StyleCurvature" or
                    "MaterialDefinition" or "StyleMaterialDefinition" or "MaterialPropertyValue" or
                    "BackgroundPosition" or "StyleBackgroundPosition" or "BackgroundRepeat" or "StyleBackgroundRepeat" or
                    "BackgroundSize" or "StyleBackgroundSize" or "Ratio" or "StyleRatio" or
                    "FilterFunction" or "FilterParameter" or "FilterFunctionDefinition" or "FilterParameterDeclaration" or
                    "ParameterBinding" or "PostProcessingPass" or "PostProcessingMargins" or
                    "IStyleValue`1" or "StyleValueExtensions")
                    return true;
            }
            if(type==typeof(UnityEngine.MatchTargetWeightMask))return true;
            if(type==typeof(UnityEngine.VFX.VFXExposedProperty)||type==typeof(UnityEngine.VFX.VFXParticleSystemInfo))return true;
            if(ModuleName(type.Assembly)=="Unity.Timeline"&&
               type.FullName is "UnityEngine.Timeline.TimelineClipCapsExtensions" or "UnityEngine.Timeline.TimeUtility")return true;
            // Use the installed property bodies for scheduling options. Keep
            // all fields in the managed value so copying, boxing and ref
            // access follow the same path as application-defined structs.
            if(type==typeof(AccelerationEvent)||type==typeof(LocationInfo)||type==typeof(PenData)||
               type.FullName=="UnityEngine.LocationService+HeadingInfo")return true;
            if(type==typeof(PhysicsJobOptions2D)||type==typeof(TextureMipmapLimitSettings)||
                type==typeof(UnityEngine.Rendering.GraphicsFence))return true;
            if(type==typeof(DrivenRectTransformTracker)||Core2DRecord(type)||DiagnosticRecord(type)||TextEditingRecord(type))return true;
            if(type.FullName is "UnityEngine.UIElements.AnimationIterationCount" or "UnityEngine.UIElements.StyleUIAnimationClip")return true;
            if(MathRecord(type)||AudioRecord(type)||IntegerTimeRecord(type)||CollectionImplementation(type)||EngineGuid(type)||ManagedStrings(type))return true;
            if(type.FullName=="UnityEngine.DelegateAutoCleanup"&&ModuleName(type.Assembly)=="Unity.Scripting")return true;
            if(type.Assembly==typeof(Time).Assembly&&type.IsGenericType&&
                (type.GetGenericTypeDefinition().FullName=="UnityEngine.Pool.GenericPool`1"||
                type.DeclaringType?.FullName=="UnityEngine.Pool.GenericPool`1"))return true;
            if(type.Namespace=="UnityEngine.Rendering"&&ModuleName(type.Assembly)=="Unity.RenderPipelines.Core.Runtime"){
                var owner=type;
                while(owner.IsNested)owner=owner.DeclaringType;
                // Use Core RP's own ENABLE_PROFILER branches, sampler cache and
                // IDisposable scopes. Device timing enters through command execution.
                if(owner.Name is "ProfilingSampler" or "TProfilingSampler`1" or "ProfilingScope")return true;
                if(owner.Name is "DocumentationInfo" or "DebugManager" or "DebugUpdater" or
                    "DebugUI" or "IDebugData" or "ObservableList`1")return true;
            }
            if(ARManaged(type)||MeshRecord(type)||StandardInteraction(type)||type==CardinalUtilityType)return true;
            // A late-bound player image may refer to the package types
            // already classified by the project's input configuration.
            if(type.FullName?.StartsWith(XriInputs,StringComparison.Ordinal)==true){
                var source=EditorType(type);
                if(source==SectorType||source==CardinalUtilityType)return true;
            }
            // Compile the installed Input System's observable operators,
            // including captured callbacks, through ordinary CLR dispatch.
            // Only attaching to the device event stream needs a host call.
            if(ModuleName(type.Assembly)=="Unity.InputSystem"){
                if(StandardInteraction(EditorType(type)))return true;
                if(ManagedObservable(type))return true;
                // Keep constructors, factories, payload properties and FourCC
                // constants from the exact Input System image used to build
                // the game. Only the device command dispatch is host-owned.
                if(type.IsValueType&&ResolveContract(type,typeof(UnityEngine.InputSystem.LowLevel.IInputDeviceCommandInfo))!=null)
                    return true;
                // Keep the installed transport-independent protocol, sender records,
                // observers and serialization. Only the device manager is host-owned.
                if(type.FullName is "UnityEngine.InputSystem.LowLevel.InputStateBlock" or
                    "UnityEngine.InputSystem.Utilities.MemoryHelpers" or
                    "UnityEngine.InputSystem.InputRemoting" or
                    "UnityEngine.InputSystem.Utilities.ArrayHelpers" or "UnityEngine.InputSystem.Utilities.NumberHelpers" or
                    "UnityEngine.InputSystem.Utilities.StringHelpers"||
                    type.FullName?.StartsWith("UnityEngine.InputSystem.InputRemoting+",StringComparison.Ordinal)==true)return true;
                var owner=EditorType(type.DeclaringType);
                if(owner==typeof(UnityEngine.InputSystem.LowLevel.InputState)||
                    owner==typeof(UnityEngine.InputSystem.InputSystem)&&
                    type.IsDefined(typeof(System.Runtime.CompilerServices.CompilerGeneratedAttribute),false))return true;
            }
            if(type.Assembly==typeof(Time).Assembly&&
                (type.FullName=="UnityEngine.Pool.UnsafeGenericPool`1"||
                 type.IsConstructedGenericType&&type.GetGenericTypeDefinition().FullName=="UnityEngine.Pool.UnsafeGenericPool`1"||
                 type.DeclaringType?.FullName=="UnityEngine.Pool.UnsafeGenericPool`1"))return true;
            // UnityEvent serialization normalizes qualified type names in
            // both callback directions. Use the project's own string logic.
            if(type.FullName is ("UnityEngine.Rendering.SupportedRenderingFeatures" or
                "UnityEngine.Rendering.RendererUtils.RendererListDesc")&&
                type.Assembly==typeof(Vector3).Assembly)return true;
            // Keep the installed player's light and probe fields, flag
            // operations, value copying, hashing and equality together.
            if(type.Assembly==typeof(Vector3).Assembly&&type.Namespace=="UnityEngine.Rendering"&&
                type.Name is ("VisibleLight" or "VisibleReflectionProbe" or "LODParameters" or "ShadowDrawingSettings"))return true;
            if(type.Assembly==typeof(UnityEngine.Events.UnityEvent).Assembly&&
                type.FullName is "UnityEngine.Events.UnityEventTools" or "UnityEngine.EntityId" or "UnityEngine.InstanceID")return true;
            if(type.DeclaringType==typeof(Transform)&&typeof(System.Collections.IEnumerator).IsAssignableFrom(type))return true;
            // Text buffers own NativeArray<char> storage. Use Unity's managed growth,
            // copying, indexing and disposal logic on the normal collection bindings.
            if(type.FullName is "UnityEngine.TextCore.NativeTextBuffer" or "UnityEngine.TextCore.Text.TextUtilities")return true;
            if(CollationRecord(type)||FrameworkOrdered(type)||type==typeof(System.HashCode))return true;
            if(WebRecord(type)||VolumeRecord(type)||FrameworkTuple(type)||FrameworkSequence(type)||type==typeof(BuildCompression)||type==typeof(CachedAssetBundle)||
                type==typeof(UnityEngine.Networking.UnityWebRequestAssetBundle))return true;
            if(type==typeof(FileStream)||type==typeof(StreamReader)||type==typeof(StreamWriter)||
                type==typeof(TextReader)||type==typeof(TextWriter)||type==typeof(StringReader)||type==typeof(StringWriter)||
                type.Assembly==typeof(Stream).Assembly&&(type.DeclaringType==typeof(TextWriter)||type.DeclaringType==typeof(TextReader)||
                    type.DeclaringType==typeof(StreamReader)||type.DeclaringType==typeof(StreamWriter)||type.DeclaringType==typeof(File)||
                    type.FullName=="System.IO.ReadLinesIterator"))return true;
            if(CompressionRecord(type)||type==typeof(EventArgs)||type==typeof(Stream)||type==typeof(MemoryStream)||type==typeof(BufferedStream)||
                type==typeof(BinaryReader)||type==typeof(BinaryWriter)||
                type.Assembly==typeof(object).Assembly&&(type.FullName is "System.ThrowHelper" or "System.CompatibilitySwitches" or "System.IO.StreamHelpers" or
                    "System.Text.StringBuilderCache" or "System.IO.Error" or "System.IO.__Error" or "System.BitConverterLE" or "Mono.Security.BitConverterLE"||
                    type.DeclaringType==typeof(Stream)||type.DeclaringType==typeof(BufferedStream)))return true;
            // Keep the installed runtime's endian conversions and unaligned
            // reads. The same implementation handles arrays and span overloads.
            if(type==typeof(System.Buffers.Binary.BinaryPrimitives)||type==typeof(BitConverter)||
                type.DeclaringType==typeof(BitConverter)||type.Assembly==typeof(object).Assembly&&
                type.FullName=="System.Runtime.CompilerServices.Unsafe")return true;
            // Managed yield instructions inspect the player clock through
            // Time. Compile their predicates, reset behaviour and timeout
            // callbacks from the installed Unity version.
            // The installed CLR owns Random's seed expansion, virtual Sample
            // dispatch, overflow rules and sequence. Only entropy is a host API.
            if(type==typeof(System.Random)||typeof(Attribute).IsAssignableFrom(type))return true;
            if(type==typeof(CustomYieldInstruction)||type==typeof(WaitForSecondsRealtime)||
                type==typeof(WaitUntil)||type==typeof(WaitWhile))return true;
            // Let the installed engine bridge lower its calls to the same
            // native entry points as game scripts. It contains no scene state.
            if(type.IsAbstract&&type.IsSealed&&ModuleName(type.Assembly).StartsWith("Unity.InternalAPIEngineBridge.",StringComparison.Ordinal))return true;
            // uGUI contains ordinary managed helpers in addition to Unity
            // object components. Use their own bodies and static state.
            if(EditorType(type).Assembly==typeof(UnityEngine.UI.Graphic).Assembly &&
                (!type.IsInterface||type.IsNested&&Compiles(type.DeclaringType)||type.Namespace=="UnityEngine.UI.Tweening")&&!type.IsEnum&&
                !type.IsArray&&!type.IsPointer&&!type.IsByRef&&!typeof(Delegate).IsAssignableFrom(type)&&
                !typeof(UnityEngine.Object).IsAssignableFrom(type)&&!bindings.ContainsKey(TypeKey(type)))return true;
            if(type.IsGenericType){
                var definition=type.GetGenericTypeDefinition();
                return definition==typeof(LinkedList<>)||definition==typeof(LinkedListNode<>)||
                    definition==typeof(LinkedList<>.Enumerator);
            }
            if(type.IsPrimitive||type.IsEnum||type.IsAbstract||type.IsPointer||type.IsByRef||type.IsArray||
                type.ContainsGenericParameters||(!type.IsSerializable&&!type.IsValueType)||typeof(UnityEngine.Object).IsAssignableFrom(type)||
                typeof(Delegate).IsAssignableFrom(type)||
                bindings.ContainsKey(TypeKey(type)))return false;
            // A Unity player package can mix service bindings with plain
            // serializable records. Keep the service at its native boundary
            // while compiling the record's methods from the installed player
            // assembly. Never infer managed storage from an Editor-only
            // assembly, a handle, or a class that inherits engine state.
            if(!type.Assembly.GetName().Name.StartsWith("UnityEngine.",StringComparison.Ordinal)){
                if(!playerModules.Contains(ModuleName(type.Assembly))||!type.IsSerializable||
                    !type.IsClass||type.BaseType!=typeof(object)||type.IsExplicitLayout||
                    type.GetMethods(Instance|BindingFlags.Static|BindingFlags.DeclaredOnly).Any(m=>
                        (m.Attributes&MethodAttributes.PinvokeImpl)!=0||
                        (m.GetMethodImplementationFlags()&(MethodImplAttributes.InternalCall|MethodImplAttributes.Native))!=0))return false;
            }
            var fields=type.GetFields(Instance);
            return fields.Length>0&&fields.All(f=>!f.FieldType.IsPointer&&f.FieldType!=typeof(IntPtr)&&
                f.FieldType!=typeof(UIntPtr)&&(f.IsPublic||f.IsDefined(typeof(SerializeField),true)));
        }
        readonly HashSet<Assembly> precompiled=new HashSet<Assembly>();
        void RecordLibrary(Assembly assembly,int id)
        {
            if(!precompiled.Contains(assembly))return;
            var name=assembly.GetName();
            if(!report.managedLibraries.TryGetValue(name.Name,out var info)){
                using var file=File.OpenRead(SourcePath(assembly));
                using var sha=System.Security.Cryptography.SHA256.Create();
                var digest=BitConverter.ToString(sha.ComputeHash(file)).Replace("-","").ToLowerInvariant();
                info=new JObject {{"version",name.Version.ToString()},{"sha256",digest},{"methods",new JArray()}};
                report.managedLibraries.Add(name.Name,info);
            }
            ((JArray)info["methods"]).Add(id);
        }
        void DiscoverPlayerCode(string[] extraPackages)
        {
            var names = sourceNames;
            var requested=new HashSet<string>((extraPackages??Array.Empty<string>())
                .Where(s=>!string.IsNullOrWhiteSpace(s)).Select(s=>s.Trim()),StringComparer.Ordinal);
            var selected=new HashSet<string>(StringComparer.Ordinal);
            // Graphics implemented by a managed package can own their vertex
            // streams, layout and materials. Keep their player code above the
            // standard uGUI boundary like a custom Graphic in Assets.
            var graphicModules = new HashSet<string>(UnityEditor.TypeCache.GetTypesDerivedFrom<UnityEngine.UI.Graphic>()
                .Select(t=>t.Assembly).Where(a=>a!=typeof(UnityEngine.UI.Graphic).Assembly)
                .Select(a=>a.GetName().Name),StringComparer.Ordinal);
            var plugins = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var installed=UnityEditor.PackageManager.PackageInfo.GetAllRegisteredPackages();
            var packages=installed
                .Select(p=>Path.GetFullPath(p.resolvedPath).TrimEnd(Path.DirectorySeparatorChar,Path.AltDirectorySeparatorChar)+Path.DirectorySeparatorChar)
                .Distinct(StringComparer.Ordinal).ToArray();
            var assets=Path.GetFullPath(Application.dataPath)+Path.DirectorySeparatorChar;
            var libraries=new HashSet<string>(StringComparer.Ordinal);
            bool GamePath(string path)
            {
                if (path.StartsWith("Assets/", StringComparison.Ordinal)) return true;
                if (!path.StartsWith("Packages/", StringComparison.Ordinal)) return false;
                var package = path.Split('/')[1];
                if(requested.Contains(package)){
                    selected.Add(package);
                    return true;
                }
                return !package.StartsWith("com.unity.", StringComparison.Ordinal) &&
                       !package.StartsWith("com.polyspecs.", StringComparison.Ordinal);
            }
            foreach (var player in CompilationPipeline.GetAssemblies(AssembliesType.PlayerWithoutTestAssemblies))
            {
                playerModules.Add(player.name);
                if (player.sourceFiles.Any(GamePath) || graphicModules.Contains(player.name)) names.Add(player.name);
                foreach(var reference in player.compiledAssemblyReferences)
                    if(reference.EndsWith(".dll",StringComparison.OrdinalIgnoreCase))libraries.Add(reference);
            }
            foreach(var package in requested.Except(selected).OrderBy(p=>p,StringComparer.Ordinal))
                report.Error("PS233",package,"No compiled player source for this package ID. Check Packages/manifest.json, the active platform and the assembly definitions.");
            // Unity supplies absolute paths for many package DLLs. Select
            // player references by location, including registered local and
            // cached packages. A framework-like filename can also identify
            // ordinary managed IL that the project ships with the player.
            foreach(var reference in libraries){
                var path=Path.GetFullPath(reference);
                if(reference.StartsWith("Packages/",StringComparison.Ordinal)||path.StartsWith(assets,StringComparison.Ordinal)||
                   packages.Any(root=>path.StartsWith(root,StringComparison.Ordinal)))
                    plugins.Add(Path.GetFileNameWithoutExtension(path));
            }
            foreach(var editor in CompilationPipeline.GetAssemblies(AssembliesType.Editor))
                if(!playerModules.Contains(editor.name))editorModules.Add(editor.name);
            // A project can reference gameplay code in a registry, cached
            // tarball or embedded package. Link player references as a group
            // so fields, interfaces and base types share the same identity.
            // Restrict implicit selection to referenced component assemblies
            // without engine bindings. Mixed APIs retain per-type selection.
            var candidates=UnityEditor.TypeCache.GetTypesDerivedFrom<MonoBehaviour>()
                .Concat(UnityEditor.TypeCache.GetTypesDerivedFrom<ScriptableObject>())
                .Select(t=>t.Assembly).Where(a=>!a.IsDynamic&&PlayerSource(a)&&playerModules.Contains(ModuleName(a)))
                .Distinct().GroupBy(ModuleName).ToDictionary(g=>g.Key,g=>g.First(),StringComparer.Ordinal);
            var queue=new Queue<Assembly>();
            foreach (var assembly in LoadedAssemblies())
            {
                if (assembly.IsDynamic || !PlayerSource(assembly)) continue;
                var name = assembly.GetName().Name;
                if (names.Contains(name) || plugins.Contains(name) &&
                    assembly!=typeof(object).Assembly&&!assembly.GlobalAssemblyCache&&
                    !name.StartsWith("UnityEditor.",StringComparison.Ordinal)&&!name.StartsWith("UnityEngine.",StringComparison.Ordinal))
                {
                    scripts.Add(assembly);
                    queue.Enqueue(assembly);
                    if(plugins.Contains(name)&&!names.Contains(name)&&!string.IsNullOrEmpty(SourcePath(assembly)))
                        precompiled.Add(assembly);
                }
            }
            while(queue.Count>0)
            {
                foreach(var reference in queue.Dequeue().GetReferencedAssemblies())
                {
                    var name=reference.Name;
                    if(!candidates.TryGetValue(name,out var module)||scripts.Contains(module)||
                        name.StartsWith("PolySpecs.",StringComparison.Ordinal)||ComponentModule(module))continue;
                    names.Add(name);
                    scripts.Add(module);
                    queue.Enqueue(module);
                }
            }
        }

        void DiscoverCalls(List<Instruction> il)
        {
            DiscoverFactories(il);
            DiscoverGenericMethods(il);
            DiscoverSerializers(il);
            foreach (var step in il)
            {
                if (step.operand is MethodBase method)
                {
                    NoteCall(method,"seen");
                    var owner=method.DeclaringType;
                    if(owner!=null&&owner.IsSubclassOf(typeof(ScriptableObject)))IncludeAssetBody(owner);
                    if(owner==typeof(Type)&&(method.Name=="GetProperty"||method.Name=="GetProperties"))
                        PropertyQuery(il,step,method);
                    if(owner==typeof(Delegate)&&method.Name=="CreateDelegate"&&method.GetParameters().Any(p=>p.ParameterType==typeof(string)))
                        foreach(var item in il)
                            if(item.code=="ldstr"&&item.operand is string memberName)reflectionQueries.Add(memberName);
                    if (owner==typeof(Type) && (method.Name=="GetMethod" || method.Name=="GetMember" || method.Name=="GetType" || method.Name=="get_Assembly") ||
                        owner==typeof(Assembly) || owner==typeof(Module) || owner==typeof(AppDomain) ||
                        owner?.FullName=="UnityEngine.Assemblies.CurrentAssemblies" && method.Name=="GetLoadedAssemblies")
                    {
                        dynamicTypeLookup=true;
                        if(method.Name=="GetAssemblies"||method.Name=="GetLoadedAssemblies")
                            listAssemblies=true;
                        if(owner==typeof(Assembly)&&(method.Name=="GetTypes"||method.Name=="GetExportedTypes"))
                            enumerateAssemblies=true;
                        if(method.Name=="GetMethod"||method.Name=="GetMember")
                            foreach (var item in il)
                                if (item.operand is string name && item.code=="ldstr") reflectionQueries.Add(name);
                    }
                }
                else if (step.operand is Type type && step.code=="ldtoken"){typeLiterals.Add(type);DeviceLayoutType(type);InputProcessorType(type);InputCompositeType(type);InputInteractionType(type);}
                else if (step.operand is string s && step.code=="ldstr" && s.Length>0 && s.Length<=1024)
                {
                    literalNames.Add(s.Split(',')[0].Trim());
                    RecordTypeName(s);
                }
            }
        }

        // Preserve the same five startup phases for libraries reached from
        // game code. Keep these callbacks distinct from C# static constructors.
        // Mono can fault inside RuntimeMethodInfo.GetMethodBody for synthetic
        // array accessors. An array belongs to its element's assembly but its
        // Get, Set and Address methods have no MethodDef in that assembly.
        // Filter runtime implementations before touching the native reader.
        internal static MethodBody ManagedBody(MethodBase method)
        {
            if(method==null||method.IsAbstract||method.DeclaringType?.IsArray==true||
                (method.Attributes&MethodAttributes.PinvokeImpl)!=0)return null;
            const MethodImplAttributes mask=MethodImplAttributes.CodeTypeMask|
                MethodImplAttributes.Unmanaged|MethodImplAttributes.InternalCall;
            return (method.GetMethodImplementationFlags()&mask)==MethodImplAttributes.IL?
                method.GetMethodBody():null;
        }

        // A scene or ScriptableObject can name a component in serialized
        // data and construct it via Type.GetType and AddComponent(Type).
        // Resolve plain names inside already linked player modules only.
        // Never ask the CLR to load an assembly supplied by scene data.
        readonly Dictionary<string,HashSet<string>> savedTypeNames=new Dictionary<string,HashSet<string>>(StringComparer.OrdinalIgnoreCase);
        readonly HashSet<Type> namedTypes=new HashSet<Type>();

        internal void RecordTypeName(string text)
        {
            if(string.IsNullOrEmpty(text)||text.Length>4096||UnpairedSurrogate(text))return;
            int comma=text.IndexOf(',');
            if(comma<=0||comma==text.Length-1)return;
            int end=text.IndexOf(',',comma+1);
            if(end<0)end=text.Length;
            string module=text.Substring(comma+1,end-comma-1).Trim();
            string name=text.Substring(0,comma).Trim();
            if(module.Length==0||name.Length==0||name.IndexOfAny(new[]{'[',']','*','&','\\','\0'})>=0)return;
            if(!savedTypeNames.TryGetValue(module,out var names))
                savedTypeNames.Add(module,names=new HashSet<string>(StringComparer.Ordinal));
            names.Add(name);
        }

        void LinkSavedTypes(HashSet<Type> wanted)
        {
            if(savedTypeNames.Count==0)return;
            foreach(var asm in scripts.Where(a=>!playerCopies.ContainsKey(a))){
                if(!savedTypeNames.TryGetValue(ModuleName(asm),out var names))continue;
                foreach(var name in names){
                    var t=asm.GetType(name,false,false);
                    if(t==null||t.Assembly!=asm)continue;
                    wanted.Add(t);
                    namedTypes.Add(t);
                }
            }
        }

        // Keep the installed package's own phase and initializer for a
        // selected provider. Explicit roots and a retained full module can
        // overlap. Each callback must run exactly once.
        readonly HashSet<MethodInfo> startupCallbacks=new HashSet<MethodInfo>();
        void LinkStartup(MethodInfo method)
        {
            if(!startupCallbacks.Add(method))return;
            var phase=method.GetCustomAttribute<RuntimeInitializeOnLoadMethodAttribute>().loadType.ToString();
            types["$startup"]??=new JObject();
            types["$startup"][phase]??=new JArray();
            EnsureInitializer(method.DeclaringType);
            ((JArray)types["$startup"][phase]).Add(Id(method));
        }

        // A platform provider may own the bootstrap for an engine service
        // without replacing its public managed API. Only exclude automatic
        // discovery on that exact declaring type. Explicit calls and startup
        // callbacks on all other types in the same assembly stay reachable.
        readonly HashSet<Type> hostStartup=new HashSet<Type>();
        internal void UseHostStartup(Type owner)
        {
            IncludeModule(owner.Assembly,false);
            var player=PlayerType(owner);
            if(!Compiles(player))throw new NotSupportedException("No managed provider for "+owner);
            hostStartup.Add(player);
        }

        internal void IncludeProviderStartup(Type owner)
        {
            owner=PlayerType(owner);
            if(!Compiles(owner))throw new NotSupportedException("No managed provider for "+owner);
            foreach(var m in owner.GetMethods(BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Static|BindingFlags.DeclaredOnly)
                .Where(m=>!m.ContainsGenericParameters&&m.GetParameters().Length==0&&
                    m.IsDefined(typeof(RuntimeInitializeOnLoadMethodAttribute),false)).OrderBy(m=>m.MetadataToken))
                LinkStartup(m);
        }

        void LinkManagedCode()
        {
            var modules = methods.Select(m=>Player(m.DeclaringType.Assembly)).Where(scripts.Contains)
                .Distinct().Where(asm=>initializedModules.Add(asm)).ToArray();
            if (modules.Length!=0)
            {
                var startup = modules.SelectMany(a=>a.GetTypes()).Where(t=>!hostStartup.Contains(t))
                    .SelectMany(t=>t.GetMethods(BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Static|BindingFlags.DeclaredOnly))
                    .Where(m=>!m.ContainsGenericParameters && m.GetParameters().Length==0 &&
                        m.IsDefined(typeof(RuntimeInitializeOnLoadMethodAttribute),false))
                    .OrderBy(m=>m.DeclaringType.FullName,StringComparer.Ordinal).ThenBy(m=>m.MetadataToken);
                foreach(var callback in startup)LinkStartup(callback);
            }
            LinkFactoryShapes();
            if(!dynamicTypeLookup)return;
            var wanted = new HashSet<Type>(typeLiterals.Select(PlayerType));
            LinkSavedTypes(wanted);
            if(reflectionQueries.Contains("Invoke")||listMembers)
                wanted.UnionWith(runtimeSources.Where(t=>typeof(MulticastDelegate).IsAssignableFrom(t)));
            if(listAssemblies)
            {
                // Discovery without a typeof literal still needs a list. Retain
                // module identities without rooting uncalled methods or any
                // assemblies that exist only in the Editor.
                UsesValueContracts=true;
                types["$reflection"]??=new JObject();
                types["$assemblyTypes"]??=new JObject();
                foreach(var module in initializedModules.OrderBy(ModuleName,StringComparer.Ordinal))
                    types["$assemblyTypes"][ModuleName(module)]??=new JObject{{"full",PublicName(module.FullName)}};
            }
            foreach (var asm in scripts.Where(a=>!playerCopies.ContainsKey(a)))
            {
                foreach(var text in literalNames)
                {
                    if(text.Length==0||UnpairedSurrogate(text)||text.IndexOfAny(new[]{'[',']','*','&','\\','\0'})>=0)continue;
                    var t=asm.GetType(text,false,false);
                    if(t!=null)wanted.Add(t);
                }
            }
            // Assembly discovery can be the *only* reference to a concrete
            // service. Keep declarations (including open generic definitions)
            // for the linked player modules and separately root their members.
            // A constructed generic is a usable reflected type but is never
            // returned by Assembly.GetTypes().
            if(enumerateAssemblies){
                var linked=initializedModules.Concat(wanted.Select(t=>t.Assembly).Where(scripts.Contains))
                    .Distinct().OrderBy(ModuleName,StringComparer.Ordinal).ToArray();
                foreach(var module in linked){
                    if(!linkedTables.Add(module))continue;
                    var list=new JArray();
                    foreach(var type in module.GetTypes().OrderBy(t=>t.MetadataToken)){
                        if(type.IsPointer||type.IsByRef||type.IsGenericParameter)continue;
                        discoveredTypes.Add(type);
                        list.Add(RuntimeKey(type));
                    }
                    types["$assemblyTypes"]??=new JObject();
                    types["$assemblyTypes"][ModuleName(module)]=new JObject{
                        {"full",PublicName(module.FullName)},{"types",list}
                    };
                }
                wanted.UnionWith(discoveredTypes);
            }
            foreach (var asm in initializedModules)
                foreach(var type in asm.GetTypes())
                    if (type.IsDefined(typeof(UnityEngine.Scripting.PreserveAttribute),false)) wanted.Add(type);
            if(reflectProperties||reflectEvents||listMembers||reflectionQueries.Count!=0){
                wanted.UnionWith(sceneTypes.Concat(receivers).Concat(runtimeSources.Where(t=>scripts.Contains(t.Assembly))).Select(PlayerType));
                foreach(var t in wanted.ToArray())
                    for(var parent=t.BaseType;parent!=null&&scripts.Contains(parent.Assembly);parent=parent.BaseType)
                        wanted.Add(parent);
            }
            if(QueriesNested){
                var roots=new Queue<Type>(wanted.Where(t=>scripts.Contains(t.Assembly)));
                while(roots.Count!=0)
                    foreach(var nested in NestedDeclarations(roots.Dequeue()))
                        if(wanted.Add(nested))roots.Enqueue(nested);
            }
            foreach (var type in wanted.OrderBy(TypeKey,StringComparer.Ordinal))
            {
                if(type.ContainsGenericParameters&&!type.IsGenericTypeDefinition || type.IsPointer || type.IsByRef)continue;
                var key=RuntimeKey(type);
                types["$reflection"]??=new JObject();
                if (reflectedTypes.Add(type))
                {
                    types["$reflection"][key]=new JObject {
                        {"full",PublicName(type.FullName)}, {"name",type.Name}, {"ns",type.Namespace},
                        {"assembly",ModuleName(type.Assembly)}, {"methods",new JArray()} };
                    if(type.IsVisible)types["$reflection"][key]["visible"]=true;
                }
                if(type.IsArray)continue;
                if(typeof(MulticastDelegate).IsAssignableFrom(type)){
                    var call=type.GetMethod("Invoke");
                    if(call!=null&&(reflectionQueries.Contains("Invoke")||listMembers)&&ReflectedShape(call)&&reflected.Add(call))
                        ((JArray)types["$reflection"][key]["methods"]).Add(MethodDescriptor(call));
                    continue;
                }
                if(type.ContainsGenericParameters)continue;
                if(methodLiterals.Count!=0)LiteralMethods(type,(JArray)types["$reflection"][key]["methods"]);
                if(!scripts.Contains(type.Assembly)){
                    NamedBindings(type,(JArray)types["$reflection"][key]["methods"]);
                    continue;
                }
                foreach (var m in type.GetMethods(Instance|BindingFlags.Static|BindingFlags.DeclaredOnly).OrderBy(m=>m.MetadataToken))
                {
                    // Names computed by the player (including from a stack
                    // frame) can select a body already in the linked program.
                    if (!(lookupLinkedMethods&&ids.ContainsKey(m)) && !reflectionQueries.Contains(m.Name) && !(listMembers&&literalNames.Contains(m.Name)) && !ComposedName(m) && !PropertyAccessor(m) && !EventAccessor(m) &&
                        !m.IsDefined(typeof(UnityEngine.Scripting.PreserveAttribute),false) ||
                        !reflected.Add(m)||!ReflectedShape(m)||!m.IsAbstract&&!m.IsGenericMethodDefinition&&ManagedBody(m)==null)continue;
                    ((JArray)types["$reflection"][key]["methods"]).Add(MethodDescriptor(m));
                }
            }
            LinkGenericMethods();
        }

        // A constrained call on a closed generic value can dispatch straight
        // to its implementation. Keep the managed reference, so writes in
        // MoveNext, mutable iterators and ref receivers reach the same value.
        MethodInfo Constrained(Type type, MethodInfo slot)
        {
            if(type==null||type.IsAbstract||type.IsInterface||type.ContainsGenericParameters||type.IsArray)return null;
            // A constrained call can also target a framework value (for
            // example a BCL awaiter). Its implementation is a host binding
            // and will never appear in the managed receiver table.
            if(!Compiles(type)&&!type.IsSealed&&!type.IsValueType)return null;
            type=PlayerType(type);
            var contract=slot.DeclaringType;
            // constrained. can name System.Object even when a value
            // overrides the exact virtual slot. Resolve the full signature
            // so Equals(object) cannot bind to the typed overload.
            if(type.IsValueType&&contract==typeof(object)&&slot.IsVirtual){
                var signature=slot.GetParameters().Select(p=>p.ParameterType).ToArray();
                var implementation=ValueMethod(type,slot.Name,signature,true);
                if(implementation!=null){
                    // Some host-backed structs expose individual managed
                    // overrides without making the whole type a script.
                    if(Compiles(type)||EngineBody(implementation))return implementation;
                    if(bindings.TryGetValue(TypeKey(type),out var members)&&members.Split(' ').Contains(slot.Name)){
                        NoteCall(implementation,"binding");
                        return implementation;
                    }
                }
            }
            if(!contract.IsInterface || !ContractAccepts(contract,type))return null;
            var map=type.GetInterfaceMap(contract);
            for(int i=0;i<map.InterfaceMethods.Length;i++)
            {
                var method=map.InterfaceMethods[i];
                if (method.MetadataToken!=slot.MetadataToken || method.Module!=slot.Module)continue;
                var target=map.TargetMethods[i];
                if(target==null)return null;
                var managed=Compiles(target.DeclaringType);
                if(!managed&&(!bindings.TryGetValue(TypeKey(target.DeclaringType),out var api)||
                    !api.Split(' ').Contains(target.Name)))return null;
                if(target.IsGenericMethodDefinition && slot.IsGenericMethod)target=target.MakeGenericMethod(slot.GetGenericArguments());
                if(managed)Observe(type);
                NoteCall(target,managed?"managed":"binding");
                return target;
            }
            return null;
        }

        internal bool UsesScheduling {get;private set;}
        internal bool UsesPlayerLoop {get;private set;}

        string Activate(Type type)
        {
            if(type.IsValueType)return Default(type);
            var ctor=type.GetConstructor(Type.EmptyTypes);
            if(type.IsAbstract || ctor==null)
                throw new NotSupportedException("A concrete type with a public parameterless constructor is required for Activator.CreateInstance<T>().");
            return TranslateCall(ctor,true,"null",Array.Empty<string>());
        }

        // Keep exact signatures out of Bridge.js. These records belong to the
        // developer's local report, so an overload is never hidden behind a
        // method name shared with a different implementation.
        static string SignatureType(Type t)=>SignatureType(t,false);
        // Reflection can return the generic type definition itself for
        // Box<T>.Clone(): Box<T>. In a parameter or return signature the
        // nested use is still a constructed type, including every !n slot.
        static string SignatureType(Type t,bool signature)
        {
            if (t.IsByRef) return SignatureType(t.GetElementType(),signature) + "&";
            if (t.IsArray) return SignatureType(t.GetElementType(),signature) + "[" + new string(',',t.GetArrayRank()-1) + "]";
            if (t.IsPointer) return SignatureType(t.GetElementType(),signature) + "*";
            if (t.IsGenericParameter) return (t.DeclaringMethod==null?"!":"!!") + t.GenericParameterPosition;
            if (!t.IsGenericType || !signature&&t.IsGenericTypeDefinition) return t.FullName ?? t.Name;
            return t.GetGenericTypeDefinition().FullName + "<" + string.Join(",",t.GetGenericArguments().Select(arg=>SignatureType(arg,signature))) + ">";
        }
        // Report both the actual instantiation and its public declaration.
        // Group by metadata token within each generic owner. Comparing names
        // alone would merge overloads or inflate counts for List<T> etc.
        readonly Dictionary<MemberInfo,string> declarations=new Dictionary<MemberInfo,string>();
        readonly Dictionary<Type,Dictionary<int,MethodBase>> definitions=new Dictionary<Type,Dictionary<int,MethodBase>>();
        string Declaration(MemberInfo member)
        {
            var type=member.DeclaringType;
            if(type==null||type.IsArray||type.IsPointer)return null;
            if(type.IsGenericType)type=type.GetGenericTypeDefinition();
            if(!type.IsVisible)return null;
            if(member is FieldInfo field)
                return field.IsPublic&&!field.IsLiteral&&!field.IsSpecialName?type.FullName+"::@"+field.Name:null;
            if(member is not MethodBase method||!method.IsPublic)return null;
            if(type!=member.DeclaringType){
                if(!definitions.TryGetValue(type,out var map)){
                    const BindingFlags flags=BindingFlags.DeclaredOnly|BindingFlags.Instance|BindingFlags.Static|BindingFlags.Public;
                    definitions[type]=map=type.GetConstructors(flags).Cast<MethodBase>().Concat(type.GetMethods(flags))
                        .ToDictionary(m=>m.MetadataToken);
                }
                if(!map.TryGetValue(member.MetadataToken,out method))return null;
            }
            if(method is MethodInfo generic&&generic.IsGenericMethod)method=generic.GetGenericMethodDefinition();
            var arity=method.IsGenericMethod?"#"+method.GetGenericArguments().Length:"";
            var result=method is MethodInfo ret?"->"+SignatureType(ret.ReturnType,true):"";
            return type.FullName+"::"+method.Name+arity+"("+
                string.Join(",",method.GetParameters().Select(p=>SignatureType(p.ParameterType,true)))+")"+result;
        }
        // Instrument the IL instruction before dispatch. This shows that a
        // call or field access was attempted, including failed calls. Method
        // entry is recorded separately for virtual calls and delegates.
        Dictionary<string,int> usageSlots;
        string UsageSite(MemberInfo member)
        {
            if(report.apiUsageSlots==null)return "";
            if(!declarations.TryGetValue(member,out var key))declarations[member]=key=Declaration(member);
            if(key==null)return "";
            usageSlots??=new Dictionary<string,int>(StringComparer.Ordinal);
            if(!usageSlots.TryGetValue(key,out var index)){
                usageSlots.Add(key,index=report.apiUsageSlots.Count);
                report.apiUsageSlots.Add(key);
            }
            return "R.apiUsage.reach("+index+");";
        }
        void NoteDeclaration(MemberInfo member,string state)
        {
            if(!declarations.TryGetValue(member,out var key))declarations[member]=key=Declaration(member);
            if(key==null)return;
            if(state=="managed"&&member is MethodBase method&&!HostStreamMethod(method)&&ids.TryGetValue(method,out int index)){
                if(!report.emittedDeclarations.TryGetValue(key,out var indices))
                    report.emittedDeclarations.Add(key,indices=new List<int>());
                if(!indices.Contains(index))indices.Add(index);
            }
            if(report.apiReferences.TryGetValue(key,out var before)&&(state=="seen"||before=="blocked"))return;
            report.apiReferences[key]=state;
        }
        void NoteCall(MethodBase callee,string state)
        {
            if (callee.DeclaringType == null) return;
            if (!signatures.TryGetValue(callee,out var key))
            {
                var arguments = callee.IsGenericMethod ? "<" + string.Join(",",callee.GetGenericArguments().Select(SignatureType)) + ">" : "";
                var result = callee is MethodInfo method ? "->"+SignatureType(method.ReturnType) : "";
                key = SignatureType(callee.DeclaringType) + "." + callee.Name + arguments + "(" +
                    string.Join(",",callee.GetParameters().Select(p=>SignatureType(p.ParameterType))) + ")" + result;
                signatures.Add(callee,key);
            }
            if (report.callSites.TryGetValue(key,out var existing) && (state=="seen" || existing=="blocked")) return;
            report.callSites[key]=state;
            NoteDeclaration(callee,state);
        }
    }
}
