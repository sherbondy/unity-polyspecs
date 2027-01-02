using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        // Both the methods and receiver types form a work list. A Resources
        // prefab discovered late in compilation can implement an interface
        // referenced earlier. Never scan and emit an entire assembly.
        readonly HashSet<Type> receivers=new HashSet<Type>();
        readonly Dictionary<MethodInfo,int> slots=new Dictionary<MethodInfo,int>();
        readonly HashSet<MethodInfo> forwarded=new HashSet<MethodInfo>();
        readonly HashSet<string> messages=new HashSet<string>();
        const BindingFlags Instance=BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic;

        // Engine, XRI and package behaviours aren't game scripts. Retain just
        // the assignability edges reached by a type test or component query.
        // Derive these in the editor so version-specific interfaces stay exact.
        readonly HashSet<Type> sceneTypes=new HashSet<Type>{typeof(GameObject),typeof(Transform)};
        readonly HashSet<Type> contracts=new HashSet<Type>();
        readonly HashSet<Type> queries=new HashSet<Type>();
        readonly List<(JObject node,Type[] components)> componentOrder=new List<(JObject,Type[])>();
        internal void SceneType(Type type)=>sceneTypes.Add(type);
        internal void SceneComponents(JObject node,Component[] components)
        {
            var list=components.Where(c=>c).Select(c=>c.GetType()).ToArray();
            sceneTypes.UnionWith(list);
            if(list.Length>1)componentOrder.Add((node,list));
        }
        void RequestQuery(Type type)
        {
            RequestContract(type);
            if(type.IsInterface||typeof(Component).IsAssignableFrom(type))queries.Add(type);
        }
        void RequestContract(Type type)
        {
            if(!type.ContainsGenericParameters&&(type.IsInterface||typeof(UnityEngine.Object).IsAssignableFrom(type)))
                contracts.Add(type);
        }
        bool namedComponents;
        // GetComponent(string) distinguishes native class names from managed
        // script names. A typed interface or managed base can still match
        // through a Type or generic query. Names only match the script itself
        // and native ancestors, with case preserved.
        static JArray ComponentNames(Type t)
        {
            var names=new List<string>();
            if(typeof(MonoBehaviour).IsAssignableFrom(t)&&t!=typeof(MonoBehaviour)){
                names.Add(t.Name);
                if(t.FullName!=null&&t.FullName!=t.Name)names.Add(t.FullName);
                t=typeof(MonoBehaviour);
            }
            for(;t!=null&&typeof(Component).IsAssignableFrom(t);t=t.BaseType)
                names.Add(t.Name);
            return new JArray(names.Distinct());
        }
        void CompileContracts()
        {
            // A DSP callback and a built-in filter share the component list.
            if(FiltersSound||sceneTypes.Any(t=>AudioFilters.Contains(TypeKey(t))))RequestQuery(typeof(Component));
            if(namedComponents){
                RequestQuery(typeof(Component));
                types["$componentNames"]=new JObject(sceneTypes.Where(t=>typeof(Component).IsAssignableFrom(t))
                    .GroupBy(TypeKey).OrderBy(g=>g.Key,StringComparer.Ordinal)
                    .Select(g=>new JProperty(g.Key,ComponentNames(g.First()))));
            }
            var links=new JObject();
            foreach(var group in ContractForms(contracts).GroupBy(TypeKey).OrderBy(g=>g.Key,StringComparer.Ordinal)){
                var names=sceneTypes.Where(type=>!receivers.Contains(type)&&group.Any(query=>query.IsAssignableFrom(type)))
                    .Select(TypeKey).Where(name=>name!=group.Key).Distinct().OrderBy(key=>key,StringComparer.Ordinal).ToArray();
                if(names.Length!=0)links[group.Key]=new JArray(names);
            }
            if(links.Count!=0)types["$contracts"]=links;
            // Keep source component order when a base query can return
            // multiple kinds from one object. Never infer ordering by name.
            var multi=ContractForms(queries).Where(t=>links[TypeKey(t)]!=null||t.IsInterface&&receivers.Any(t.IsAssignableFrom)).ToArray();
            if(multi.Length==0)return;
            types["$queries"]=new JObject(multi.Select(TypeKey).Distinct().OrderBy(t=>t,StringComparer.Ordinal)
                .Select(t=>new JProperty(t,true)));
            var targets=new HashSet<Type>(sceneTypes.Where(t=>multi.Any(q=>q.IsAssignableFrom(t))));
            foreach(var (node,components) in componentOrder){
                var order=components.Where(targets.Contains).ToArray();
                if(order.Length>1)node["componentOrder"]=new JArray(order.Select(TypeKey));
            }
        }

        // Some engine subsystems invoke interface slots without a C# call
        // site. Bind these by the player's actual interface map. A receiver
        // can be created with new, through AddComponent or by a later scene.
        readonly HashSet<string> callbackContracts=new HashSet<string>(StringComparer.Ordinal);
        internal void RequireCallbacks(Type contract)
        {
            if(!contract.IsInterface||contract.ContainsGenericParameters)
                throw new ArgumentException("Expected a closed callback interface.");
            if(!callbackContracts.Add(TypeKey(contract)))return;
            foreach(var t in receivers.OrderBy(TypeKey,StringComparer.Ordinal).ToArray())BindCallbacks(t);
        }
        void BindCallbacks(Type t)
        {
            if(callbackContracts.Count==0)return;
            foreach(var contract in t.GetInterfaces()){
                var owner=TypeKey(contract);
                if(!callbackContracts.Contains(owner))continue;
                var key=TypeKey(t);
                var table=types["$callbacks"] as JObject;
                if(table==null)types["$callbacks"]=table=new JObject();
                var callbacks=table[key] as JObject;
                if(callbacks==null)table[key]=callbacks=new JObject();
                if(callbacks[owner]!=null)continue;
                var bound=new JObject();
                callbacks[owner]=bound;
                var map=t.GetInterfaceMap(contract);
                for(int i=0;i<map.InterfaceMethods.Length;i++){
                    var declared=map.InterfaceMethods[i];
                    var method=map.TargetMethods[i];
                    if(!ScriptBody(method.DeclaringType))continue;
                    // Engine messages can have overloads even though they
                    // share an interface name. Never let reflection order
                    // decide which explicit implementation receives a call.
                    var slot=declared.Name;
                    var overloads=map.InterfaceMethods.Where(m=>m.Name==declared.Name).ToArray();
                    if(overloads.Length>1){
                        int size=declared.GetParameters().Length;
                        if(overloads.Count(m=>m.GetParameters().Length==size)==1)slot+="#"+size;
                        else slot=Declaration(declared)??throw new NotSupportedException(
                            "Missing callback signature "+owner+"."+slot);
                    }
                    if(bound[slot]!=null)throw new NotSupportedException("Ambiguous callback "+owner+"."+slot);
                    bound[slot]=Id(method);
                }
            }
        }

        // Engine services can call into scene components and into plain
        // managed objects supplied at runtime. Index the actual player-side
        // implementation, including private, inherited and explicit methods.
        // Keep services independent of the concrete game's type names.
        void ServiceInterface(Type t,Type contract)
        {
            var service=TypeKey(contract);
            if(service is not ("Playables.INotificationReceiver" or "Playables.INotification" or
                "Timeline.INotificationOptionProvider" or "Timeline.IMarker" or "Timeline.ITimeControl" or
                "AddressableAssets.IKeyEvaluator" or "XR.Interaction.Toolkit.Interactables.Visuals.IXRInteractableCustomReticle" or
                "XR.Interaction.Toolkit.Interactors.Visuals.IXRCustomReticleProvider" or
                "XR.Interaction.Toolkit.Filtering.IXRHoverFilter" or "XR.Interaction.Toolkit.Filtering.IXRSelectFilter" or
                "XR.Interaction.Toolkit.Filtering.IXRInteractionStrengthFilter" or
                "XR.Interaction.Toolkit.Filtering.IPokeStateDataProvider" or "XR.Interaction.Toolkit.Filtering.IMultiPokeStateDataProvider" or
                "XR.Interaction.Toolkit.Locomotion.Teleportation.ITeleportationVolumeAnchorFilter"))return;
            var map=t.GetInterfaceMap(contract);
            var entries=new JObject();
            for(int index=0;index<map.InterfaceMethods.Length;index++){
                var target=map.TargetMethods[index];
                if(!target.IsAbstract&&Compiles(target.DeclaringType))
                    entries[map.InterfaceMethods[index].Name]=Id(target);
            }
            if(!entries.HasValues)return;
            types["$services"]??=new JObject();
            var table=types["$services"];
            table[service]??=new JObject();
            table[service][TypeKey(t)]=entries;
        }

        // Providers supplied as managed code use Unity's own descriptor,
        // initialization, proxy and lifecycle implementations. Keep the
        // engine registry at the boundary, alongside native XR/AR services.
        void ObserveSubsystem(Type t)
        {
            // Managed wrappers can implement either interface directly, without
            // deriving from SubsystemWithProvider. Calls through the inherited
            // ISubsystem contract still belong to the wrapper. Keep native handles
            // on the integrated subsystem path, where the receiver is a service.
            if(typeof(IntegratedSubsystem).IsAssignableFrom(t)||
               typeof(IntegratedSubsystemDescriptor).IsAssignableFrom(t))return;
            bool descriptor=typeof(ISubsystemDescriptor).IsAssignableFrom(t);
            bool service=typeof(ISubsystem).IsAssignableFrom(t);
            if(!descriptor&&!service&&!typeof(UnityEngine.SubsystemsImplementation.SubsystemProvider).IsAssignableFrom(t))return;
            var module=typeof(UnityEngine.SubsystemsImplementation.SubsystemProvider).Assembly;
            if(t.Assembly==module)return;
            var key=TypeKey(t);
            var map=types["$subsystems"] as JObject;
            if(map==null)types["$subsystems"]=map=new JObject();
            if(map[key]!=null)return;
            var api=new JObject();
            map[key]=api;
            UsesCollections=true;
            // A project may add intermediate, non-generic base classes.
            // Retain the closed engine base(s) from the actual ancestry.
            Type[] Bases(Type derived)
            {
                var path=new List<Type>();
                for(var parent=derived.BaseType;parent!=null&&parent!=typeof(object);parent=parent.BaseType)
                    if(parent.Assembly==module)path.Add(parent);
                return path.ToArray();
            }
            var path=Bases(t);
            IncludeImplementation(path);
            void Route(string name,MethodInfo entry)
            {
                if(entry==null||entry.IsAbstract||entry.ContainsGenericParameters||entry.GetMethodBody()==null)
                    throw new NotSupportedException("Expected a managed subsystem implementation for "+key+"."+name);
                api[name]=Id(entry);
            }
            void Contract(Type contract)
            {
                var slots=t.GetInterfaceMap(contract);
                for(int i=0;i<slots.InterfaceMethods.Length;i++)
                    Route(slots.InterfaceMethods[i].Name,slots.TargetMethods[i]);
            }
            if(descriptor)Contract(typeof(ISubsystemDescriptor));
            if(service)Contract(typeof(ISubsystem));
            if(typeof(UnityEngine.SubsystemsImplementation.SubsystemDescriptorWithProvider).IsAssignableFrom(t)){
                var closed=path.FirstOrDefault(p=>p.IsGenericType&&
                    p.GetGenericTypeDefinition()==typeof(UnityEngine.SubsystemsImplementation.SubsystemDescriptorWithProvider<,>));
                if(closed==null)
                    throw new NotSupportedException("Expected a closed descriptor and service type for "+key);
                Route("validate",closed.GetMethod("ThrowIfInvalid",Instance));
                var args=closed.GetGenericArguments();
                var owner=args[0];
                IncludeImplementation(Bases(owner));
                IncludeImplementation(Bases(args[1]));
                Observe(owner);
            }
        }

        internal bool Observe(Type t)
        {
            t=PlayerType(t);
            // Native Mathematics vectors share lane storage with engine
            // vectors. A box keeps its declared type and virtual overrides.
            if((!Compiles(t)&&!(NumericData(t)&&runtimeSources.Contains(t)))||t.IsInterface||t.IsAbstract||t.IsEnum||t.IsPrimitive||
                typeof(Delegate).IsAssignableFrom(t)||t.ContainsGenericParameters)return false;
            if(!receivers.Add(t))return true;
#if UNITY_6000_7_OR_NEWER
            if(AssetReference(t))ObserveAssetReference(t);
#endif
            ObserveSubsystem(t);
            if(t.IsClass&&!PipelinePackage(t)){
                if(PipelineType(t,"VolumeParameter")){RequireVolumeStack();RegisterParameter(t);}
                else if(PipelineType(t,"VolumeComponent"))RequireVolumeProgram(t);
            }
            var key=TypeKey(t);
            var bases=new List<string>();
            for(var type=t.BaseType;type!=null&&type!=typeof(object)&&type!=typeof(ValueType);type=type.BaseType)
                bases.Add(TypeKey(type));
            bases.AddRange(t.GetInterfaces().Select(TypeKey));
            if(bases.Count>0){
                if(types["$bases"]==null)types["$bases"]=new JObject();
                types["$bases"][key]=new JArray(bases.Distinct().OrderBy(x=>x,StringComparer.Ordinal));
            }
            if(t.IsValueType){
                if(types["$structs"]==null)types["$structs"]=new JObject();
                types["$structs"][key]=true;
                if(Core2DRecord(t)&&!t.IsByRefLike)Core2DRecords[key]=t;
                JobFields(t,key);
            }
            // A manipulator is created with new, not by a scene loader. Its
            // protected overrides become reachable when a target is assigned.
            foreach(var contract in t.GetInterfaces()){
                ServiceInterface(t,contract);
                if(contract.FullName=="UnityEngine.Audio.IAudioGenerator")GeneratorType(t);
                if(TypeKey(contract)!="UIElements.IManipulator")continue;
                var handler=new JObject();
                var map=t.GetInterfaceMap(contract);
                for(int i=0;i<map.InterfaceMethods.Length;i++){
                    var slot=map.InterfaceMethods[i].Name;
                    if((slot=="get_target"||slot=="set_target")&&Compiles(map.TargetMethods[i].DeclaringType))
                        handler[slot]=Id(map.TargetMethods[i]);
                }
                foreach(var method in t.GetMethods(Instance)){
                    if(!method.IsVirtual||method.IsAbstract||!Compiles(method.DeclaringType)||
                        method.GetParameters().Length!=0||TypeKey(method.GetBaseDefinition().DeclaringType)!="UIElements.Manipulator")continue;
                    if(method.Name=="RegisterCallbacksOnTarget")handler["attach"]=Id(method);
                    if(method.Name=="UnregisterCallbacksFromTarget")handler["detach"]=Id(method);
                }
                if(!handler.HasValues)continue;
                if(types["$manipulators"]==null)types["$manipulators"]=new JObject();
                types["$manipulators"][key]=handler;
            }
            // XRI calls the property on user-defined providers through
            // ITunnelingVignetteProvider, including explicit implementations.
            foreach(var contract in t.GetInterfaces()){
                if(TypeKey(contract)!="XR.Interaction.Toolkit.Locomotion.Comfort.ITunnelingVignetteProvider")continue;
                var map=t.GetInterfaceMap(contract);
                for(int i=0;i<map.InterfaceMethods.Length;i++){
                    if(map.InterfaceMethods[i].Name!="get_vignetteParameters"||
                        !scripts.Contains(map.TargetMethods[i].DeclaringType.Assembly))continue;
                    if(types["$vignette"]==null)types["$vignette"]=new JObject();
                    types["$vignette"][key]=Id(map.TargetMethods[i]);
                }
            }
            BindCallbacks(t);
            RegisterWebCallbacks(t,key);
            // The native panel calls into managed hit shapes even when no
            // user script calls ContainsPoint directly. Bind the real slot
            // (including inherited overrides, excluding new/hiding members).
            if(typeof(UnityEngine.UIElements.VisualElement).IsAssignableFrom(t)){
                var table=new JObject();
                Bind(t,typeof(UnityEngine.UIElements.VisualElement).GetMethod("ContainsPoint",new[]{typeof(Vector2)}),table);
                if(table[key]!=null){
                    types["$hitShapes"]??=new JObject();
                    types["$hitShapes"][key]=table[key];
                }
            }
            if(types["$dispose"]!=null)RegisterDisposer(t);
            foreach(var slot in slots)Bind(t,slot.Key,(JObject)types["$dispatch"][slot.Value]);
            return true;
        }

        void LinkDisposal()
        {
            if(types["$dispose"]!=null)return;
            types["$dispose"]=new JObject();
            foreach(var t in receivers.OrderBy(TypeKey,StringComparer.Ordinal).ToArray())RegisterDisposer(t);
        }

        // Host collection constructors and similar eager consumers must be
        // able to enumerate an ordinary managed source. Bind the exact closed
        // interface, including explicit implementations and struct cursors.
        string BoundSequence(Type contract,string value)
        {
            UsesCollections=true;
            LinkDisposal();
            var create=contract.GetMethod("GetEnumerator",Instance|BindingFlags.DeclaredOnly);
            var current=create.ReturnType.GetMethod("get_Current",Instance|BindingFlags.DeclaredOnly);
            var step=typeof(IEnumerator).GetMethod("MoveNext");
            return "R.collections.sequence("+value+","+VirtualSlot(create)+","+VirtualSlot(step)+","+VirtualSlot(current)+")";
        }

        // ReadOnlyCollection<T> forwards these operations to the original
        // IList<T>. In particular its enumerator is not a copy of the items.
        string BoundListView(Type list,string value)
        {
            var element=list.GetGenericArguments()[0];
            var collection=typeof(ICollection<>).MakeGenericType(element);
            var sequence=typeof(IEnumerable<>).MakeGenericType(element);
            var cursor=typeof(IEnumerator<>).MakeGenericType(element);
            LinkDisposal();
            int Slot(Type owner,string name)=>VirtualSlot(owner.GetMethod(name,Instance|BindingFlags.DeclaredOnly));
            var slots=new JObject {
                ["Contains"]=Slot(collection,"Contains"),["IndexOf"]=Slot(list,"IndexOf"),
                ["CopyTo"]=Slot(collection,"CopyTo"),
                ["GetEnumerator"]=Slot(sequence,"GetEnumerator"),
                ["erased"]=Slot(typeof(IEnumerable),"GetEnumerator"),
                ["move"]=Slot(typeof(IEnumerator),"MoveNext"),
                ["current"]=Slot(cursor,"get_Current"),
                ["shape"]=ValueShape(element)
            };
            return "R.collections.view("+value+","+Slot(collection,"get_Count")+","+Slot(list,"get_Item")+","+
                slots.ToString(Newtonsoft.Json.Formatting.None)+")";
        }
        bool usesCanvasElements;
        readonly HashSet<Type> canvasReceivers=new HashSet<Type>();
        // CanvasUpdateRegistry can hold ordinary managed objects as well as
        // components. Bind the real interface slots, including explicit ones.
        void LinkCanvasElements()
        {
            if(!usesCanvasElements)return;
            foreach(var t in receivers.OrderBy(TypeKey,StringComparer.Ordinal).ToArray()){
                if(!canvasReceivers.Add(t))continue;
                var contract=ResolveContract(t,typeof(UnityEngine.UI.ICanvasElement));
                if(contract==null)continue;
                var key=TypeKey(t);
                var callbacks=new JObject();
                foreach(var method in contract.GetMethods(Instance)){
                    var table=new JObject();
                    Bind(t,method,table);
                    if(table[key]!=null)callbacks[method.Name]=table[key];
                }
                if(callbacks.Count==0)continue;
                types["$canvasElements"]??=new JObject();
                types["$canvasElements"][key]=callbacks;
            }
        }

        // UI Toolkit holds the original non-generic IList. Bind only the
        // slots implemented by closed player types and keep them live, so
        // selection, property paths and edits see the same collection.
        readonly HashSet<Type> listReaders=new HashSet<Type>();
        readonly HashSet<Type> listEditors=new HashSet<Type>();
        void LinkListSources()
        {
            if(!UsesLists&&!UsesPanelData)return;
            foreach(var t in receivers.OrderBy(TypeKey,StringComparer.Ordinal).ToArray()){
                if(!ContractAccepts(typeof(IList),t))continue;
                bool read=listReaders.Add(t);
                bool edit=UsesLists&&listEditors.Add(t);
                if(!read&&!edit)continue;
                var key=TypeKey(t);
                var record=types["$listAccess"]?[key] as JObject??new JObject();
                void Retain(Type contract,string name)
                {
                    var table=new JObject();
                    Bind(t,contract.GetMethod(name,Instance|BindingFlags.DeclaredOnly),table);
                    if(table[key]!=null)record[name]=table[key];
                }
                if(read){
                    Retain(typeof(ICollection),"get_Count");
                    Retain(typeof(IList),"get_Item");
                    Retain(typeof(IList),"get_IsReadOnly");
                    Retain(typeof(IList),"set_Item");
                }
                if(edit)foreach(var name in new[]{"get_IsFixedSize","Add","Clear","RemoveAt"})Retain(typeof(IList),name);
                if(record.Count==0)continue;
                UsesCollections=UsesValueContracts=true;
                var list=t.GetInterfaces().FirstOrDefault(i=>ClosedFamily(i,typeof(IList<>)));
                if(list!=null)record["element"]=ValueShape(list.GetGenericArguments()[0]);
                types["$listAccess"]??=new JObject();
                types["$listAccess"][key]=record;
            }
        }
        void RegisterDisposer(Type t)
        {
            if(!typeof(IDisposable).IsAssignableFrom(t))return;
            var dispose=t.GetInterfaceMap(typeof(IDisposable)).TargetMethods[0];
            if(Compiles(dispose.DeclaringType))types["$dispose"][TypeKey(t)]=Id(dispose);
        }

        // Cross-assembly references in a player image can resolve to the
        // Editor's copy of a different assembly in the same AppDomain.
        // Resolve only known image pairs. Metadata tokens may differ when
        // UNITY_EDITOR changes the declaration order. PlayerMethod compares
        // the complete signature and always returns the player body.
        bool SameSlot(MethodInfo left,MethodInfo right)
        {
            if(left.Module==right.Module)return left.MetadataToken==right.MetadataToken;
            if(left.Name!=right.Name||ImageIdentity(left.Module.Assembly)!=ImageIdentity(right.Module.Assembly))return false;
            var a=PlayerMethod(left,true);
            var b=PlayerMethod(right,true);
            return a.Module==b.Module&&a.MetadataToken==b.MetadataToken;
        }

        // A closed receiver can appear once through a field in a loaded
        // player image and once through the Editor copy of the declaring
        // assembly. A match on the metadata token alone is insufficient.
        // Compare each argument recursively and only alias known image pairs.
        bool SameClosedType(Type a,Type b)
        {
            if(a==b)return true;
            if(a==null||b==null||a.IsGenericParameter||b.IsGenericParameter)return false;
            if(a.HasElementType||b.HasElementType)
                return a.IsByRef==b.IsByRef&&a.IsArray==b.IsArray&&a.IsPointer==b.IsPointer&&
                    (!a.IsArray||a.GetArrayRank()==b.GetArrayRank())&&SameClosedType(a.GetElementType(),b.GetElementType());
            if(a.IsConstructedGenericType||b.IsConstructedGenericType)
                return a.IsConstructedGenericType&&b.IsConstructedGenericType&&
                    SameClosedType(a.GetGenericTypeDefinition(),b.GetGenericTypeDefinition())&&
                    SameClosedTypes(a.GetGenericArguments(),b.GetGenericArguments());
            return ImageIdentity(a.Assembly)==ImageIdentity(b.Assembly)&&a.FullName==b.FullName;
        }
        bool SameClosedTypes(Type[] a,Type[] b)
        {
            if(a.Length!=b.Length)return false;
            for(int i=0;i<a.Length;i++)if(!SameClosedType(a[i],b[i]))return false;
            return true;
        }
        bool SameClosedTarget(MethodInfo a,MethodInfo b)=>
            SameSlot(a,b)&&SameClosedType(a.DeclaringType,b.DeclaringType)&&
            SameClosedTypes(a.GetGenericArguments(),b.GetGenericArguments());

        void Bind(Type t,MethodInfo method,JObject table)
        {
            var contract=ResolveContract(t,method.DeclaringType);
            if(contract==null)return;
            MethodInfo target=null;
            if(contract.IsInterface){
                var map=t.GetInterfaceMap(contract);
                for(int i=0;i<map.InterfaceMethods.Length;i++){
                    var m=map.InterfaceMethods[i];
                    if(!SameSlot(m,method))continue;
                    target=map.TargetMethods[i];break;
                }
            }else{
                var root=method.GetBaseDefinition();
                for(var current=t;current!=null&&target==null&&contract.IsAssignableFrom(current);current=current.BaseType)
                    foreach(var m in current.GetMethods(Instance|BindingFlags.DeclaredOnly)){
                        if(!m.IsVirtual)continue;
                        var candidate=m.GetBaseDefinition();
                        if(SameSlot(candidate,root)){target=m;break;}
                    }
            }
            if(target==null||target.IsAbstract)return;
            if(target.IsGenericMethodDefinition&&method.IsGenericMethod)target=target.MakeGenericMethod(method.GetGenericArguments());
            bool numeric=t==target.DeclaringType&&NumericData(t)&&ManagedBody(target)!=null;
            if(numeric&&contract==typeof(object)&&method.Name=="ToString"&&typeof(IFormattable).IsAssignableFrom(t)){
                var format=t.GetMethod("ToString",new[]{typeof(string),typeof(IFormatProvider)});
                if(format!=null){
                    types["$numberFormats"]??=new JObject();
                    types["$numberFormats"][TypeKey(t)]=Id(format);
                }
            }
            if(!numeric&&!Compiles(target.DeclaringType)&&!Compiles(contract))return;
            if(!numeric&&!Compiles(target.DeclaringType))
                throw new NotSupportedException("External implementation of "+contract.Name+"."+method.Name+" on "+TypeKey(target.DeclaringType)+" from "+ModuleName(target.DeclaringType.Assembly)+" requires a binding.");
            var candidateTarget=(MethodInfo)PlayerMethod(target);
            var key=TypeKey(t);
            if(table[key]!=null){
                var existing=(MethodInfo)methods[(int)table[key]];
                if(existing==candidateTarget||SameClosedTarget(existing,candidateTarget))return;
                throw new NotSupportedException("Ambiguous closed generic receiver for "+contract.Name+"."+method.Name+" on "+key+".");
            }
            table[key]=Id(candidateTarget);
        }

        // Calls through a bound Unity base must still dispatch to overrides
        // in managed components. A non-virtual base call always stays native.
        // Emit a table even if a prefab is discovered later in the work list.
        // A callback table tells the host how to invoke managed code. It
        // does not imply a virtual override of a host binding. For example,
        // a tracked UI interactor must update the contact model before
        // forwarding to its managed provider. Use the same rule for calls
        // and method groups, including mixed native/managed interfaces.
        bool ManagedCallback(MethodInfo method)
        {
            var owner=TypeKey(method.DeclaringType);
            return callbackContracts.Contains(owner)&&
                (!bindings.TryGetValue(owner,out var native)||!native.Split(' ').Contains(method.Name));
        }

        string NativeVirtual(MethodInfo method,string receiver,string[] args,string fallback)
        {
            if(!method.IsVirtual||method.IsFinal||method.DeclaringType.IsSealed||Compiles(method.DeclaringType)||
                managedInterfaces.Contains(method)||
                method.DeclaringType!=typeof(object)&&!typeof(Exception).IsAssignableFrom(method.DeclaringType)&&
                !typeof(System.Text.Encoding).IsAssignableFrom(method.DeclaringType)&&
                !typeof(System.Text.Decoder).IsAssignableFrom(method.DeclaringType)&&
                !typeof(System.Text.Encoder).IsAssignableFrom(method.DeclaringType)&&
                !typeof(System.Text.DecoderFallback).IsAssignableFrom(method.DeclaringType)&&
                !typeof(System.Text.EncoderFallback).IsAssignableFrom(method.DeclaringType)&&
                method.DeclaringType!=typeof(UnityEngine.ResourcesAPI)&&method.DeclaringType!=typeof(UnityEngine.ResourceRequest)&&
                !typeof(UnityEngine.Object).IsAssignableFrom(method.DeclaringType)&&
                !typeof(UnityEngine.UIElements.VisualElement).IsAssignableFrom(method.DeclaringType)&&
                TypeKey(method.DeclaringType)!="UIElements.INotifyValueChanged`1"&&
                !(method.DeclaringType.IsInterface&&(ManagedCallback(method)||
                    ImageIdentity(method.DeclaringType.Assembly)==ImageIdentity(typeof(UnityEngine.UI.Graphic).Assembly)||
                    method.DeclaringType==typeof(IFormattable)||method.DeclaringType==typeof(IConvertible)||
                    method.DeclaringType==typeof(IFormatProvider)||method.DeclaringType==typeof(ICustomFormatter)||
                    method.DeclaringType==typeof(IComparable)||ClosedFamily(method.DeclaringType,typeof(IEquatable<>))||
                    ClosedFamily(method.DeclaringType,typeof(IComparable<>))||TypeKey(method.DeclaringType)=="XR.Interaction.Toolkit.Transformers.IXRGrabTransformer"||
                    method.DeclaringType.Namespace is "System.Collections" or "System.Collections.Generic")))return fallback;
            var id=VirtualSlot(method);
            var self=method.DeclaringType==typeof(object)||method.DeclaringType.IsInterface?"R.receiver("+receiver+")":receiver;
            var input="["+self+(args.Length>0?","+string.Join(",",args):"")+"]";
            return "(R.overridden("+id+","+receiver+")?R.run(R.method("+id+","+receiver+"),"+input+"):("+fallback+"))";
        }

        string Target(MethodInfo method,string receiver,bool dispatch)
        {
            method=(MethodInfo)PlayerMethod(method);
            if(NativeImport(method)&&Compiles(method.DeclaringType)){
                forwarded.Add(method);
                return Id(method).ToString();
            }
            // Registered player contracts can be invoked from managed code
            // and converted to delegates as well as called by the host. A
            // native binding may share the same name. Only route a method
            // group directly to a slot when there is no native fallback.
            if(dispatch&&method.IsAbstract&&method.DeclaringType.IsInterface&&!method.ContainsGenericParameters&&
               ManagedCallback(method)){
                managedInterfaces.Add(method);
                return "R.method("+VirtualSlot(method)+","+receiver+")";
            }
            if(!Compiles(method.DeclaringType)&&!providerBodies.Contains((method.DeclaringType,method.Name))){
                // A method group can refer to a public, allow-listed Unity
                // binding. A ref/out argument is already a managed reference
                // slot, so the forwarder must pass it straight through. Avoid
                // representing native pointers and byref-like values as slots.
                if(!bindings.TryGetValue(TypeKey(method.DeclaringType),out var members)||!members.Split(' ').Contains(method.Name)||
                   method.ReturnType.IsByRef||method.ReturnType.IsByRefLike||method.ReturnType.IsPointer||
                   method.GetParameters().Select(p=>p.ParameterType.IsByRef?p.ParameterType.GetElementType():p.ParameterType)
                       .Any(t=>t.IsPointer||t.IsByRefLike))
                    throw new NotSupportedException("No standalone method group for "+TypeKey(method.DeclaringType)+"."+method.Name);
                forwarded.Add(method);
                return Id(method).ToString();
            }
            if(!dispatch||!method.IsVirtual||method.IsFinal||method.DeclaringType.IsSealed)return Id(method).ToString();
            return "R.method("+VirtualSlot(method)+","+receiver+")";
        }
        Type emittingCaller;
        readonly Dictionary<MethodInfo,HashSet<Type>> slotCallers=new Dictionary<MethodInfo,HashSet<Type>>();
        int VirtualSlot(MethodInfo method)
        {
            if(!Equals(guardedVirtual,method))requiresReceiver.Add(method);
            if(!slotCallers.TryGetValue(method,out var callers))
                slotCallers.Add(method,callers=new HashSet<Type>());
            // A null entry is a static method or an unresolved caller. It
            // must never be treated as guarded by an instance type test.
            callers.Add(emittingCaller);
            if(!slots.TryGetValue(method,out int slot)){
                if(types["$dispatch"]==null)types["$dispatch"]=new JArray();
                var table=new JObject();
                ((JArray)types["$dispatch"]).Add(table);
                slot=slots.Count;slots.Add(method,slot);
                // The same transient Transform iterator must appear through
                // IEnumerable, including Enumerable.Cast and OfType.
                if(method.DeclaringType==typeof(IEnumerable)&&method.Name=="GetEnumerator")
                    table["Transform"]=Id(typeof(Transform).GetMethod("GetEnumerator",Type.EmptyTypes));
                foreach(var t in receivers.OrderBy(TypeKey,StringComparer.Ordinal))Bind(t,method,table);
            }
            return slot;
        }

        string Forward(MethodInfo method)
        {
            if(NativeImport(method))return ImportForwarder(method);
            if(method.DeclaringType==typeof(GameObject)&&method.Name=="CreatePrimitive")PrimitiveCall(null,true);
            var self=method.IsStatic?"null":"a[0]";
            var args=method.GetParameters().Select((p,i)=>"a["+(method.IsStatic?i:i+1)+"]").ToArray();
            return "function(R,a){R.step();return "+TranslateCall(method,false,self,args)+";}";
        }

        void Message(string name)
        {
            if(!messages.Add(name))return;
            foreach(var type in receivers.ToArray())RegisterMessage(type,name);
        }
        void RegisterMessage(Type type,string name)
        {
            if(!typeof(MonoBehaviour).IsAssignableFrom(type)||types[TypeKey(type)] is not JObject hooks)return;
            for(var t=type;t!=null&&t!=typeof(MonoBehaviour);t=t.BaseType){
                var m=t.GetMethod(name,Instance|BindingFlags.DeclaredOnly,null,Type.EmptyTypes,null);
                if(m==null||m.IsAbstract||m.IsGenericMethod)continue;
                if(m.ReturnType==typeof(void)||typeof(IEnumerator).IsAssignableFrom(m.ReturnType))
                    hooks[name]=Id(m);
                return;
            }
        }
        // An isolated level can use a shared game script that only sees a
        // concrete implementation in another level. Resolve empty slots from
        // the player type cache, and root just the required overrides. Never
        // walk toolkit, editor or unrelated project assemblies here.
        readonly HashSet<MethodInfo> linked=new HashSet<MethodInfo>();
        readonly Dictionary<Assembly,Type[]> dispatchTypes=new Dictionary<Assembly,Type[]>();
        Type[] DispatchTypes(Assembly assembly)
        {
            if(!dispatchTypes.TryGetValue(assembly,out var definitions)){
                try{definitions=assembly.GetTypes();}
                catch(ReflectionTypeLoadException ex){
                    definitions=ex.Types.Where(t=>t!=null).ToArray();
                }
                dispatchTypes[assembly]=definitions;
            }
            return definitions;
        }

        IEnumerable<Type> Implementations(Type contract)
        {
            var editor=EditorType(contract);
            // A type may exist only under player defines or be absent from
            // the player despite having an Editor-side TypeCache entry.
            // Inspect the actual game images, not unrelated engine packages.
            var modules=scripts.Select(Player).Distinct().Where(a=>a==contract.Assembly||
                sourceNames.Contains(ModuleName(a))||precompiled.Contains(a)).ToArray();
            foreach(var a in modules){
                foreach(var type in DispatchTypes(a)){
                    if(type.IsAbstract||type.ContainsGenericParameters)continue;
                    if(ContractAccepts(contract,type)||ContractAccepts(editor,type))yield return type;
                }
            }
        }
        // An iterator can yield a closed implementation without allocating
        // it in the body of the method. Assembly.GetTypes only exposes its
        // open definition. Index the concrete types in reachable signatures,
        // including nested containers, and keep their type arguments intact.
        readonly HashSet<Type> signaturesSeen=new HashSet<Type>();
        readonly List<Type> closedReceivers=new List<Type>();
        int signatureCursor,closedCursor;
        void IndexSignature(Type type)
        {
            if(type==null||!signaturesSeen.Add(type)||type.ContainsGenericParameters)return;
            if(type.HasElementType){IndexSignature(type.GetElementType());return;}
            if(!type.IsGenericType)return;
            foreach(var arg in type.GetGenericArguments())IndexSignature(arg);
            if(!type.IsAbstract&&scripts.Contains(type.Assembly)&&!typeof(Delegate).IsAssignableFrom(type))
                closedReceivers.Add(type);
        }
        void LinkClosedReceivers()
        {
            int offset=closedCursor;
            while(signatureCursor<methods.Count){
                var m=methods[signatureCursor++];
                IndexSignature(m.DeclaringType);
                if(m is MethodInfo info)IndexSignature(info.ReturnType);
                foreach(var param in m.GetParameters())IndexSignature(param.ParameterType);
            }
            closedCursor=closedReceivers.Count;
            if(closedReceivers.Count==0)return;
            foreach(var pair in slots.ToArray()){
                var contract=pair.Key.DeclaringType;
                if(!contract.IsAbstract||!scripts.Contains(contract.Assembly))continue;
                int start=linked.Contains(pair.Key)?offset:0;
                for(int j=start;j<closedReceivers.Count;j++){
                    var type=closedReceivers[j];
                    if(ContractAccepts(contract,type))Observe(type);
                }
            }
        }
        // Enumerating a player assembly can introduce concrete receivers after
        // the virtual call sites were linked. In particular an isinst guard
        // cannot prove the call unreachable when discovery supplies the type.
        // Link matching player contracts, including inherited generic targets,
        // without rooting unrelated engine or framework implementations.
        readonly HashSet<Type> reflectedContracts=new HashSet<Type>();
        int indexedDeclarations;
        void LinkDiscoveredReceivers()
        {
            if(discoveredTypes.Count==0)return;
            if(indexedDeclarations!=discoveredTypes.Count){
                indexedDeclarations=discoveredTypes.Count;
                reflectedContracts.Clear();
            }
            foreach(var pair in slots.ToArray()){
                var contract=pair.Key.DeclaringType;
                if(contract.ContainsGenericParameters||!contract.IsAbstract||
                   !scripts.Contains(contract.Assembly)||!reflectedContracts.Add(contract))continue;
                foreach(var type in discoveredTypes.Where(t=>!t.IsAbstract&&!t.ContainsGenericParameters&&
                    ContractAccepts(contract,t)&&!receivers.Contains(t)).OrderBy(TypeKey,StringComparer.Ordinal).ToArray()){
                    try{Observe(type);}
                    catch(NotSupportedException e){report.Error("PS229",TypeKey(type),e.Message);}
                }
            }
        }

        IEnumerable<Assembly> FrameworkModules()
        {
            return scripts.Select(Player).Concat(methods.Select(m=>m.DeclaringType.Assembly))
                .Concat(new[]{typeof(object).Assembly,typeof(Enumerable).Assembly,typeof(System.Net.WebRequest).Assembly,
                    typeof(System.Data.DataSet).Assembly,typeof(System.Xml.XmlDocument).Assembly,
                    typeof(System.Xml.Linq.XDocument).Assembly}).Distinct();
        }

        // Allocation without a constructor is a real source of receivers.
        // Retain their explicit interface implementations even if a BCL
        // service already fills the same slot. Do not run the initializer
        // of an instance or imply that its constructor is reachable.
        void LinkRawReceivers()
        {
            if(!typeRequests.Contains("$uninitialized"))return;
            foreach(var type in typeLiterals.Concat(reflectedTypes).Select(PlayerType).Distinct()
                .Where(t=>scripts.Contains(t.Assembly)&&!t.IsAbstract&&!t.ContainsGenericParameters&&
                    !t.IsByRefLike&&!t.IsPointer&&!t.IsByRef&&!t.IsArray&&!t.IsEnum&&
                    !typeof(Delegate).IsAssignableFrom(t)&&!typeof(UnityEngine.Object).IsAssignableFrom(t))
                .OrderBy(TypeKey,StringComparer.Ordinal).ToArray()){
                runtimeSources.Add(type);
                Observe(type);
            }
        }

        internal void LinkMissingOverrides()
        {
            LinkRawReceivers();
            LinkClosedReceivers();
            LinkDiscoveredReceivers();
            foreach(var pair in slots.ToArray()){
                var table=(JObject)types["$dispatch"][pair.Value];
                var method=pair.Key;
                var contract=method.DeclaringType;
                if(table.Count>0||!linked.Add(method)||contract.ContainsGenericParameters)continue;
                if(FrameworkRecord(contract)||!contract.IsAbstract&&Compiles(contract)&&!scripts.Contains(contract.Assembly)){
                    try{
                        if(!contract.IsAbstract)Observe(contract);
                        else if(!contract.IsGenericType&&!testedContracts.Contains(contract)){
                            // Resolve the framework's own defaults before pulling
                            // every implementation from every installed package.
                            // Game objects, constructors and reflection factories
                            // register their concrete receivers independently.
                            var defaults=DispatchTypes(contract.Assembly).Where(t=>
                                !t.IsAbstract&&!t.ContainsGenericParameters&&FrameworkRecord(t)&&contract.IsAssignableFrom(t));
                            foreach(var candidate in defaults.OrderBy(Descriptor,StringComparer.Ordinal))Observe(candidate);
                            if(table.Count==0)
                                foreach(var candidate in Implementations(contract).Distinct().OrderBy(Descriptor,StringComparer.Ordinal))
                                    Observe(candidate);
                        }
                    }catch(Exception ex)when(ex is NotSupportedException or ReflectionTypeLoadException){
                        report.Error("PS229",TypeKey(contract)+"."+method.Name,ex.Message);
                    }
                    continue;
                }
                if(!scripts.Contains(contract.Assembly))continue;
                bool component=typeof(UnityEngine.Object).IsAssignableFrom(contract);
                if(!component&&(!contract.IsAbstract||testedContracts.Contains(contract)||
                    !sourceNames.Contains(ModuleName(contract.Assembly))&&!precompiled.Contains(contract.Assembly)))continue;
                try{
                    if(!contract.IsAbstract)Observe(contract);
                    if(table.Count>0)continue;
                    var candidates=component?UnityEditor.TypeCache.GetTypesDerivedFrom(EditorType(contract))
                        .Where(t=>!t.IsAbstract&&!t.ContainsGenericParameters&&scripts.Contains(t.Assembly)):
                        Implementations(contract);
                    foreach(var candidate in candidates.OrderBy(TypeKey,StringComparer.Ordinal))
                        Observe(candidate);
                }catch(NotSupportedException ex){report.Error("PS229",TypeKey(contract)+"."+method.Name,ex.Message);}
            }
        }

        readonly HashSet<MethodInfo> managedInterfaces=new HashSet<MethodInfo>();
        void ValidateDispatch()
        {
            // GetTypes exposes open definitions. A generic class can implement
            // a non-generic interface, but only a closed construction can be
            // a receiver. LinkClosedReceivers already observed reachable
            // constructions from signatures, including nested type arguments.
            bool Empty(Type t,bool managed=false)=>t!=null&&t.IsAbstract&&!t.ContainsGenericParameters&&
                (managed||Compiles(t))&&
                !receivers.Concat(runtimeSources).Concat(sceneTypes).Concat(discoveredTypes)
                    .Any(k=>!k.IsAbstract&&!k.ContainsGenericParameters&&
                        (t.IsAssignableFrom(k)||EditorType(t).IsAssignableFrom(k)));
            // TypeCache spans the entire Editor domain. An installed package
            // may declare optional providers in a different player module.
            // Only an attached, allocated, loaded or discovered component
            // can supply such a receiver. Retain the error for game modules,
            // mixed assemblies and all callers with a possible concrete type.
            bool PossibleProvider(Type contract,Type candidate)
            {
                if(candidate.IsAbstract)return false;
                if(!typeof(MonoBehaviour).IsAssignableFrom(contract)&&
                    !typeof(ScriptableObject).IsAssignableFrom(contract))return true;
                var owner=candidate.Assembly;
                return candidate.ContainsGenericParameters||scripts.Contains(owner)||Implements(candidate)||
                    sourceNames.Contains(ModuleName(owner))||playerCopies.ContainsKey(owner)||
                    typeLiterals.Contains(candidate)||reflectedTypes.Contains(candidate);
            }
            // A private interface in a managed module with no friend
            // assemblies cannot acquire a receiver from another module.
            // Check the complete module, including unreachable concrete
            // types, as well as closed receivers discovered by this build.
            // Compression streams use such optional header readers. Retain
            // normal null/dispatch exceptions and report the empty slot.
            var privateContracts=new Dictionary<Type,bool>();
            bool NoImplementations(Type t)
            {
                if(!t.IsInterface||t.IsVisible||t.IsGenericType||scripts.Contains(t.Assembly)||!Empty(t))return false;
                if(privateContracts.TryGetValue(t,out bool cached))return cached;
                bool empty=false;
                try{
                    empty=!t.Assembly.GetCustomAttributesData().Any(attr=>attr.AttributeType.FullName==
                        "System.Runtime.CompilerServices.InternalsVisibleToAttribute")&&
                        !t.Assembly.GetTypes().Any(x=>!x.IsAbstract&&t.IsAssignableFrom(x));
                }catch(ReflectionTypeLoadException){ /* keep the missing-slot diagnostic */ }
                return privateContracts[t]=empty;
            }
            // A closed interface supplied by a game DLL can have an optional
            // service with no implementation in the built player. Inspect
            // the complete player modules. An open implementation counts as
            // a candidate too, because it could be closed by another generic.
            // Incomplete metadata is not evidence of an empty interface.
            var genericContracts=new Dictionary<Type,bool>();
            bool VacantGeneric(Type t)
            {
                if(!t.IsInterface||!t.IsConstructedGenericType||
                    (!scripts.Contains(t.Assembly)&&!PlayerHelper(t))||!Empty(t))return false;
                // Optional services in mixed assemblies can have a handler
                // for one closed contract but no handler for another. Check
                // the requested type, including variance, in both images.
                if(genericContracts.TryGetValue(t,out var result))return result;
                var definition=t.GetGenericTypeDefinition();
                var source=EditorType(t);
                var sourceDefinition=source.GetGenericTypeDefinition();
                try{
                    foreach(var module in scripts.Select(Player).Append(Player(t.Assembly)).Distinct()){
                        foreach(var candidate in module.GetTypes()){
                            if(candidate.IsAbstract)continue;
                            foreach(var i in candidate.GetInterfaces()){
                                if(!i.IsGenericType)continue;
                                var d=i.GetGenericTypeDefinition();
                                if(d!=definition&&d!=sourceDefinition)continue;
                                if(i.ContainsGenericParameters||t.IsAssignableFrom(i)||source.IsAssignableFrom(i))
                                    return genericContracts[t]=false;
                            }
                        }
                    }
                }catch(Exception ex)when(ex is TypeLoadException or ReflectionTypeLoadException or
                    System.IO.FileNotFoundException or System.IO.FileLoadException or NotSupportedException){
                    return genericContracts[t]=false;
                }
                return genericContracts[t]=true;
            }
            // A public framework interface may also be implemented by the
            // player. Enumerate the same modules as a reflected collection,
            // including nested and generic types before marking a slot empty.
            var closedServices=new Dictionary<Type,bool>();
            bool AbsentService(Type t){
                if(!t.IsInterface||t.IsGenericType||!FrameworkRecord(t)||!Empty(t))return false;
                if(closedServices.TryGetValue(t,out bool previous))return previous;
                try{
                    foreach(var assembly in FrameworkModules())
                        foreach(var candidate in assembly.GetTypes())
                            if(!candidate.IsAbstract&&t.IsAssignableFrom(candidate))
                                return closedServices[t]=false;
                }catch(Exception e)when(e is TypeLoadException or ReflectionTypeLoadException or
                    System.IO.FileNotFoundException or System.IO.FileLoadException or NotSupportedException){
                    return closedServices[t]=false;
                }
                return closedServices[t]=true;
            }
            bool Guarded(Type t)=>Empty(t)&&(testedContracts.Contains(t)||
                testedContracts.Any(k=>k.IsInterface&&t.IsAssignableFrom(k)));
            foreach(var pair in slots){
                var table=(JObject)types["$dispatch"][pair.Value];
                if(table.Count==0&&(Compiles(pair.Key.DeclaringType)||managedInterfaces.Contains(pair.Key))){
                    var m=pair.Key;
                    var contract=m.DeclaringType;
                    // An isinst guard can protect a fast path whose interface
                    // has no possible instance in this closed player. Recheck
                    // after factories, reflection and late prefabs have linked.
                    // Leave the checked virtual call intact. Never invent a
                    // return value, or mask an empty slot for a live receiver.
                    // A guard on a derived interface also establishes the inherited
                    // member's receiver type (for example, IPartition<T>.GetCount).
                    // A guarded implementation can itself depend on an
                    // abstract service. Omit a missing-slot error only when
                    // both receivers are uninhabited and *every* caller is
                    // an instance method on such a guarded type. For example
                    // an unordered LINQ query cannot create an ordered cursor.
                    // An optional reference can be tested for null without isinst.
                    // Preserve the actual callvirt and require that every use
                    // has its own check on this receiver. Framework interface
                    // calls also use managed dispatch, even if the interface
                    // itself has no managed implementation to compile.
                    if(!requiresReceiver.Contains(m)&&Empty(contract,managedInterfaces.Contains(m))||
                        Guarded(contract)||NoImplementations(contract)||VacantGeneric(contract)||AbsentService(contract)||
                        Empty(contract)&&slotCallers.TryGetValue(m,out var origins)&&
                        origins.Count>0&&origins.All(Guarded)){
                        report.uninhabitedSlots[pair.Value.ToString(System.Globalization.CultureInfo.InvariantCulture)]=RuntimeKey(contract)+"."+m.Name;
                        continue;
                    }
                    // An optional abstract receiver can be read through a null guard
                    // when the entire project provides zero implementations.
                    // Keep null dispatch checking at run time. If an actual
                    // implementation was missed, fail the build as usual.
                    if(contract.IsAbstract&&!contract.IsGenericType&&scripts.Contains(contract.Assembly)&&Empty(contract)&&
                        !UnityEditor.TypeCache.GetTypesDerivedFrom(EditorType(contract)).Any(t=>PossibleProvider(contract,t))&&
                        !scripts.Where(a=>!playerCopies.ContainsKey(a)).Any(a=>a.GetTypes().Any(t=>!t.IsAbstract&&ContractAccepts(contract,t))))
                        report.Warn("PS324",TypeKey(contract)+"."+m.Name,"No concrete implementation is reachable in this export. A call on a null value will throw.");
                    else report.Error("PS229",TypeKey(contract)+"."+m.Name,"No reachable implementation of the requested virtual or interface method.");
                }
            }
            foreach(var name in messages)
                if(!receivers.Any(t=>types[TypeKey(t)] is JObject table&&table[name]!=null))
                    report.Error("PS229",name,"No exported behaviour declares this parameterless method.");
        }
    }
}
