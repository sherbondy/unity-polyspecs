using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using PolySpecs.Editor;
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.XR.Hands;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Teleportation;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Climbing;
using UnityEngine.XR.Interaction.Toolkit.Filtering;
using UnityEngine.XR.Interaction.Toolkit.UI;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Transformers;
using static PolySpecs.Editor.Format;

namespace PolySpecs.XR.Editor
{
    // XRI implementation details stay on the Unity side. The Lens receives
    // the interaction contract and reachable callbacks, never XRI assemblies.
    internal sealed partial class XriCompiler : ISceneAdapter, IAssetAdapter, ISceneFinalizer, IViewAdapter
    {
        static readonly string[] TransformerHooks={
            "OnLink","OnGrab","OnGrabCountChanged","Process","OnUnlink","get_canProcess","get_registrationMode"
        };
        static JObject TransformerList(ScriptCompiler scripts)
        {
            // Preserve XRI's buffer and snapshot semantics even if a transformer
            // adds or removes other transformers while callbacks are in flight.
            var open=typeof(XRGrabInteractable).Assembly.GetType(
                "UnityEngine.XR.Interaction.Toolkit.Utilities.Registration.SmallRegistrationList`1",true);
            var type=open.MakeGenericType(typeof(IXRGrabTransformer));
            scripts.IncludeImplementation(type,type.BaseType);
            scripts.Serialized(type);
            var config=new JObject{{"type",TypeKey(type)}};
            var members=type.GetMethods(System.Reflection.BindingFlags.Public|System.Reflection.BindingFlags.NonPublic|
                System.Reflection.BindingFlags.Instance);
            foreach(var name in new[]{"Register","Unregister","Flush","MoveItemImmediately","GetRegisteredItems",
                "GetRegisteredItemAt","IsRegistered","IsStillRegistered","get_flushedCount","get_registeredSnapshot"})
                config[name]=scripts.RegisterCallback(members.Single(m=>m.Name==name));
            return config;
        }

        static JObject Settings<TValue,TAsset>(SceneCompiler scene,
            Unity.XR.CoreUtils.Datums.DatumProperty<TValue,TAsset> property,string path,params string[] fields)
            where TAsset : Unity.XR.CoreUtils.Datums.Datum<TValue>
        {
            if(property==null)return null;
            foreach(var root in new[]{property.GetType(),typeof(TAsset),typeof(TValue)})
                for(var type=root;type!=null&&type!=typeof(object)&&type!=typeof(ScriptableObject);type=type.BaseType)
                    scene.scripts.IncludeImplementation(type);
            return scene.ManagedSettings(property,typeof(TValue),path,fields);
        }

        static void ConfigureAim(PolySpecs.Editor.ScriptCompiler scripts)
        {
            if(scripts.types["$assist"]!=null)return;
            var gaze=typeof(UnityEngine.XR.Interaction.Toolkit.Gaze.XRGazeAssistance);
            var assist=new JObject();
            scripts.RequireCallbacks(typeof(UnityEngine.XR.Interaction.Toolkit.Gaze.IXRAimAssist));
            scripts.IncludeProviderMethods(gaze,"GetAssistedVelocity","GetAssistedVelocityInternal",
                "set_aimAssistRequiredAngle","get_aimAssistRequiredAngle","set_aimAssistRequiredSpeed","get_aimAssistRequiredSpeed",
                "set_aimAssistPercent","get_aimAssistPercent","set_aimAssistMaxSpeedPercent","get_aimAssistMaxSpeedPercent");
            foreach(var m in gaze.GetMethods().Where(m=>m.Name=="GetAssistedVelocity"))
                assist["#"+m.GetParameters().Length]=scripts.ProviderMethod(m);
            scripts.types["$assist"]=assist;
        }

        static void ConfigureTransformers(SceneCompiler scene)
        {
            var xr=Xr(scene);
            if(xr["grabTransformer"]!=null)return;
            var general=typeof(XRGeneralGrabTransformer);
            xr["grabs"]=true;
            xr["grabTransformer"]=TypeKey(general);
            // XRI creates the default transformer lazily. Link its constructor
            // and callbacks even in scenes with no authored transformer.
            var scripts=scene.scripts;
            scripts.IncludeImplementation(typeof(XRBaseGrabTransformer),general,
                typeof(UnityEngine.XR.Interaction.Toolkit.Utilities.BurstMathUtility),
                typeof(Unity.XR.CoreUtils.Vector3Extensions));
            scripts.RequireCallbacks(typeof(IXRGrabTransformer));
            scripts.RequireCallbacks(typeof(IXRDropTransformer));
            xr["transformerList"]=TransformerList(scripts);
            scripts.FactoryType(general);
            scripts.RegisterOverrides(general,typeof(XRBaseGrabTransformer),TransformerHooks);
        }

        static void ConfigureSockets(SceneCompiler scene)
        {
            var xr=Xr(scene);
            if(xr["socketTransformer"]!=null)return;
            ConfigureTransformers(scene);
            var type=typeof(XRSocketGrabTransformer);
            var scripts=scene.scripts;
            scripts.IncludeImplementation(type,typeof(Unity.XR.CoreUtils.TransformExtensions),
                typeof(Unity.XR.CoreUtils.BoundsUtils),typeof(UnityEngine.XR.Interaction.Toolkit.Utilities.BurstMathUtility));
            scripts.RequireCallbacks(typeof(IXRGrabTransformer));
            scripts.Serialized(type);
            var config=new JObject{{"type",TypeKey(type)}};
            foreach(var name in new[]{"socketInteractor","socketSnappingRadius","scaleMode","fixedScale","targetBoundsSize",
                "canProcess","scaleOnlyMode"}){
                var field=type.GetProperty(name,System.Reflection.BindingFlags.Instance|System.Reflection.BindingFlags.Public|
                    System.Reflection.BindingFlags.NonPublic);
                if(field?.GetSetMethod(true)==null)throw new NotSupportedException("Missing socket property "+name+".");
                config[name]=scripts.RegisterCallback(field.GetSetMethod(true));
            }
            foreach(var name in new[]{"AddSingleGrabTransformer","RemoveSingleGrabTransformer"})
                config[name]=scripts.RegisterCallback(typeof(XRGrabInteractable).GetMethod(name));
            xr["socketTransformer"]=config;
        }

        // Use the package's own registration lists, parent graph, pooled
        // arguments, waitlists and callbacks. The Lens provides the components
        // and their input samples. Registration and queries both see the
        // same managed collections, including changes inside an event.
        static void ConfigureManagers(SceneCompiler scene)
        {
            var scripts=scene.scripts;
            var host=typeof(XRInteractionManager);
            var assembly=host.Assembly;
            Type X(string name)=>assembly.GetType("UnityEngine.XR.Interaction.Toolkit."+name,true);
            scripts.IncludePackageData(host);
            scripts.IncludeImplementation(typeof(Unity.XR.CoreUtils.ListExtensions));
            scripts.IncludePackageData(X("Utilities.Registration.RegistrationList`1"));
            scripts.IncludePackageData(typeof(Unity.XR.CoreUtils.Collections.HashSetList<IXRInteractor>));
            foreach(var key in new[]{"BaseInteraction","HoverEnter","HoverExit","SelectEnter","SelectExit","FocusEnter","FocusExit"})
                scripts.IncludeRecordConstructor(X(key+"EventArgs"));
            var labels=new[]{
                "RegisterWithWaitlist","UnregisterFromWaitlist","UnregisterFromWaitList","RegisterWaitlistItems",
                "RegisterInteractionGroup","UnregisterInteractionGroup","GetInteractionGroups","GetInteractionGroup",
                "RegisterInteractor","UnregisterInteractor","RegisterInteractable","UnregisterInteractable",
                "RegisterSnapVolume","UnregisterSnapVolume","OnRegistered","OnUnregistered","CancelInteractorFocus",
                "RegisterParentRelationship","UnregisterParentRelationship","GetParentRelationships",
                "RegisterInheritedParentRelationship","UnregisterInheritedParentRelationship",
                "RegisterInheritedParentRelationships","UnregisterInheritedParentRelationships",
                "IsRegistered","GetRegisteredInteractors","GetRegisteredInteractables",
                "GetRegisteredInteractionGroups","GetRegisteredSnapVolumes","TryGetInteractableForCollider",
                "IsColliderRegisteredToInteractable","IsColliderRegisteredSnapVolume","IsHandSelecting",
                "GetValidTargets","RemoveAllUnregistered","RegisterColliderMappingInternal",
                "UnregisterColliderMappingInternal","UpdateInteractableColliderMappings","FlushRegistration",
                "RegisterColliderMapping","UnregisterColliderMapping",
                "PruneRelationships","SortInteractableProcessing","get_logInteractionPreventedWarnings",
                "set_logInteractionPreventedWarnings","get_activeInteractionManagers",
                "add_interactionGroupRegistered","remove_interactionGroupRegistered",
                "add_interactionGroupUnregistered","remove_interactionGroupUnregistered",
                "add_interactorRegistered","remove_interactorRegistered","add_interactorUnregistered","remove_interactorUnregistered",
                "add_interactableRegistered","remove_interactableRegistered","add_interactableUnregistered","remove_interactableUnregistered",
                "add_interactableColliderMappingsChanged","remove_interactableColliderMappingsChanged",
                "add_snapVolumeRegistered","remove_snapVolumeRegistered","add_snapVolumeUnregistered","remove_snapVolumeUnregistered"
            };
            scripts.IncludeProviderMethods(host,labels);
            scripts.IncludeProviderMethods(host,"IsHighestPriorityTarget",
                "InteractorSelectValidTargets","ClearPriorityForSelectionMap");
            var group=typeof(XRInteractionGroup);
            scripts.IncludeRecordConstructor(group.GetNestedType("GroupMemberAndOverridesPair",
                System.Reflection.BindingFlags.NonPublic|System.Reflection.BindingFlags.Public));
            scripts.IncludeProviderMethods(group,"Awake","set_hasRegisteredStartingMembers",
                "get_startingGroupMembers","set_startingGroupMembers",
                "AddStartingInteractionOverride","RemoveStartingInteractionOverride","AddGroupMember",
                "MoveGroupMemberTo","RemoveGroupMember","ClearGroupMembers","ContainsGroupMember",
                "GetGroupMembers","HasDependencyOnGroup","AddInteractionOverrideForGroupMember",
                "GroupMemberIsPartOfOverrideChain","RemoveInteractionOverrideForGroupMember",
                "ClearInteractionOverridesForGroupMember","GetInteractionOverridesForGroupMember",
                "ValidateAddGroupMember","GroupMemberIsOrContainsInteractor","RegisterAsGroupMember",
                "RegisterAsNonGroupMember","ReRegisterGroupMemberWithInteractionManager",
                "TryGetStartingGroupMemberAndOverridesPair","RemoveMissingMembersFromStartingOverridesMap");
            scripts.IncludeProviderMethods(typeof(XRBaseInteractor),"get_isPerformingManualInteraction",
                "StartManualInteraction","EndManualInteraction");
            scripts.IncludeProviderMethods(typeof(XRBaseInteractable),"add_collidersChanged","remove_collidersChanged",
                "RefreshColliders","RegisterCollider","UnregisterCollider");
            scripts.IncludeProviderMethods(typeof(InteractionLayerMask),"get_value","set_value","op_Implicit",
                "OnBeforeSerialize","OnAfterDeserialize","GetMask");
            void Link(){
                if(scripts.types["$xrRegistry"]!=null)return;
                Xr(scene);
                scripts.types["$xrRegistry"]=RegistryCallbacks(scripts);
            }
            scripts.RetainProviderOnUse(host,Link,labels);
            void Priority(){
                Link();
                if(scripts.types["$xrPriority"]==null)scripts.types["$xrPriority"]=PriorityCallbacks(scripts);
            }
            scripts.RetainProviderOnUse(host,Priority,"IsHighestPriorityTarget");
            foreach(var role in new[]{typeof(IXRTargetPriorityInteractor),typeof(XRBaseInteractor),typeof(XRBaseInputInteractor)})
                scripts.RetainProviderOnUse(role,Priority,"get_targetPriorityMode","set_targetPriorityMode",
                    "get_targetsForSelection","set_targetsForSelection");
            foreach(var role in new[]{typeof(IXRInteractor),typeof(XRBaseInteractor),typeof(IXRInteractable),
                typeof(XRBaseInteractable),typeof(IXRInteractionGroup),typeof(XRInteractionGroup),typeof(XRInteractableSnapVolume)})
                scripts.RetainProviderOnUse(role,Link,"add_registered","add_unregistered","remove_registered","remove_unregistered");
            scripts.RetainProviderOnUse(typeof(InteractionLayerMask),()=>Xr(scene),"NameToLayer","LayerToName");
        }

        static JObject RegistryCallbacks(ScriptCompiler scripts)
        {
            var host=typeof(XRInteractionManager);
            const System.Reflection.BindingFlags find=System.Reflection.BindingFlags.Instance|
                System.Reflection.BindingFlags.Static|System.Reflection.BindingFlags.Public|
                System.Reflection.BindingFlags.NonPublic|System.Reflection.BindingFlags.DeclaredOnly;
            var config=new JObject{{"init",scripts.ProviderInitializer(host)}};
            foreach(var label in new[]{"get_activeInteractionManagers","RegisterWaitlistItems","FlushRegistration",
                "PruneRelationships","SortInteractableProcessing","RegisterInheritedParentRelationships",
                "UnregisterInheritedParentRelationships","UpdateInteractableColliderMappings"})
                config[label]=scripts.ProviderMethod(host.GetMethod(label,find));
            void Link(string role,string kind,Type target)
            {
                var group=new JObject();
                foreach(var op in new[]{"Register","Unregister"}){
                    var name=op+kind;
                    group[op]=scripts.ProviderMethod(host.GetMethod(name,find,null,new[]{target},null));
                    var wait=op=="Register"?"RegisterWithWaitlist":
                        target==typeof(IXRInteractor)?"UnregisterFromWaitList":"UnregisterFromWaitlist";
                    group[op+"Wait"]=scripts.ProviderMethod(host.GetMethod(wait,find,null,new[]{target},null));
                }
                config[role]=group;
            }
            Link("pointer","Interactor",typeof(IXRInteractor));
            Link("target","Interactable",typeof(IXRInteractable));
            Link("interactionGroup","InteractionGroup",typeof(IXRInteractionGroup));
            Link("snapVolume","SnapVolume",typeof(XRInteractableSnapVolume));
            config["manager"]=scripts.ManagedGetter(typeof(BaseRegistrationEventArgs),"manager");
            config["colliderEvent"]=scripts.ProviderMethod(typeof(CollidersChangedEventArgs).GetConstructor(find,null,Type.EmptyTypes,null));
            return config;
        }


        // The serialized order is only an initial condition. Games can move
        // members, nest groups and change the override graph at run time.
        static JObject GroupCallbacks(ScriptCompiler scripts)
        {
            var host=typeof(XRInteractionGroup);
            const System.Reflection.BindingFlags find=System.Reflection.BindingFlags.Instance|
                System.Reflection.BindingFlags.Public|System.Reflection.BindingFlags.NonPublic|
                System.Reflection.BindingFlags.DeclaredOnly;
            var config=new JObject{{"init",scripts.ProviderInitializer(host)}};
            foreach(var name in new[]{"Awake","AddStartingInteractionOverride","GetGroupMembers",
                "GetInteractionOverridesForGroupMember","ContainsGroupMember","HasDependencyOnGroup",
                "AddGroupMember","RemoveGroupMember","MoveGroupMemberTo","ClearGroupMembers",
                "AddInteractionOverrideForGroupMember","ClearInteractionOverridesForGroupMember",
                "RemoveInteractionOverrideForGroupMember","GroupMemberIsPartOfOverrideChain"})
                config[name]=scripts.ProviderMethod(host.GetMethod(name,find));
            var list=host.GetField("m_GroupMembers",find).FieldType;
            config["flush"]=scripts.ProviderMethod(list.GetMethod("Flush",find));
            return config;
        }

        static JObject PriorityCallbacks(ScriptCompiler scripts)
        {
            var host=typeof(XRInteractionManager);
            const System.Reflection.BindingFlags find=System.Reflection.BindingFlags.Instance|
                System.Reflection.BindingFlags.Public|System.Reflection.BindingFlags.NonPublic|
                System.Reflection.BindingFlags.DeclaredOnly;
            var config=new JObject();
            config["InteractorSelectValidTargets"]=scripts.ProviderMethod(host.GetMethod(
                "InteractorSelectValidTargets",find,null,new[]{typeof(IXRSelectInteractor),
                    typeof(System.Collections.Generic.List<IXRInteractable>)},null));
            config["ClearPriorityForSelectionMap"]=scripts.ProviderMethod(host.GetMethod("ClearPriorityForSelectionMap",find));
            return config;
        }
        static JObject Xr(SceneCompiler scene)
        {
            if(scene.data["xr"]==null)scene.data["xr"]=new JObject{{"hands",true}};
            var xr=(JObject)scene.data["xr"];
            if(scene.Standalone&&xr["registration"]==null){
                // Read the same resource as XRI without creating settings in
                // the authoring project when the package defaults are in use.
                var settings=Resources.Load<ScriptableObject>("XRInteractionRuntimeSettings");
                var policies=new JObject();
                if(settings){
                    using var options=new UnityEditor.SerializedObject(settings);
                    int Read(string name)=>options.FindProperty(name)?.intValue??0;
                    policies["create"]=Read("m_ManagerCreationMode")==0;
                    policies["single"]=Read("m_InteractionManagerSingletonMode")==1;
                    policies["manual"]=Read("m_InteractionManagerRegistrationMode")==1;
                }
                xr["registration"]=policies;
                var layers=Resources.Load<ScriptableObject>("InteractionLayerSettings");
                if(layers){
                    using var names=new UnityEditor.SerializedObject(layers);
                    var labels=names.FindProperty("m_LayerNames");
                    if(labels!=null)xr["layers"]=new JArray(Enumerable.Range(0,labels.arraySize)
                        .Select(i=>labels.GetArrayElementAtIndex(i).stringValue));
                }
            }
            return xr;
        }
        static JObject Signals(SceneCompiler scene,string path,Component owner,params (string name,UnityEventBase signal)[] signals)
        {
            var map=new JObject();
            foreach(var item in signals)
            {
                // XRI serializes m_UIHoverEntered, m_SelectEntered, and so on.
                // Custom SpecsGesture events use public fields instead.
                var name=item.name;
                var field=owner is SpecsGesture?name:name.StartsWith("ui",StringComparison.Ordinal)?
                    "m_UI"+name.Substring(2):"m_"+char.ToUpperInvariant(name[0])+name.Substring(1);
                var targets=scene.Callbacks(path+"."+name,item.signal,owner,field,"PS411");
                if(targets.Count>0)map[item.name]=targets;
            }
            return map;
        }
        static void FilterLists(SceneCompiler scene,JObject settings,string path,
            List<UnityEngine.Object> hover,List<UnityEngine.Object> select,List<UnityEngine.Object> strength=null)
        {
            if(!scene.Standalone)return;
            void Capture(string key,List<UnityEngine.Object> items){
                if(items==null||items.Count==0)return;
                Xr(scene)["filterLists"]=true;
                settings[key]=new JArray(items.Select(item=>scene.Reference(item,path+"."+key)));
            }
            Capture("startingHoverFilters",hover);
            Capture("startingSelectFilters",select);
            Capture("startingInteractionStrengthFilters",strength);
        }

        static void Interactable(XRBaseInteractable x,JObject node,SceneCompiler scene,string path)
        {
            bool grab=x is XRGrabInteractable;
            var ids=new HashSet<int>();
            var surfaces=new JArray();
            // XRBaseInteractable.Awake discovers non-trigger shapes only.
            // A trigger can be an interactable surface when explicitly listed.
            bool discover=x.colliders.Count==0;
            IEnumerable<Collider> colliders=discover
                ?x.GetComponentsInChildren<Collider>(true).Where(c=>!c.isTrigger)
                :x.colliders;
            foreach(var collider in colliders)
                if(collider&&scene.Id(collider.transform)!=0&&
                    (!discover||!collider.TryGetComponent<XRInteractableSnapVolume>(out var volume)||volume.snapCollider!=collider))
                {
                    ids.Add(scene.Id(collider.transform));
                    if(scene.Standalone)surfaces.Add(scene.Reference(collider,path+".colliders"));
                }
            bool panelCollider=SceneCompiler.UsesPanelCollider(x.gameObject);
            if(panelCollider)ids.Add(scene.Id(x.transform));
            if(ids.Count==0){
                bool snapOnly=x.GetComponentsInChildren<XRInteractableSnapVolume>(true).Any(s=>s.enabled&&s.snapCollider&&
                    scene.Id(s.snapCollider.transform)!=0&&(s.interactableObject?s.interactableObject==x:s.GetComponentInParent<XRBaseInteractable>(true)==x));
                if(!snapOnly)scene.Report.Warn("PS402",path,"No exported 3D collider or snap volume on this XRI target.");
            }
            var value=new JObject{
                {"type",TypeKey(x.GetType())},{"enabled",x.enabled},{"grab",grab},{"layers",x.interactionLayers.value},
                {"manager",scene.Id(x.interactionManager?x.interactionManager.transform:null)},
                {"autoParent",x.autoFindParentInteractableInHierarchy},
                {"parent",x.parentInteractable is Component owner?scene.Id(owner.transform):0},
                {"distanceMode",(int)x.distanceCalculationMode},{"surfaces",surfaces},
                {"focus",(int)x.focusMode},{"multiple",x.selectMode==InteractableSelectMode.Multiple},{"colliders",new JArray(ids.OrderBy(i=>i))},
                {"events",Signals(scene,path,x,("hoverEntered",x.hoverEntered),("hoverExited",x.hoverExited),("selectEntered",x.selectEntered),
                    ("selectExited",x.selectExited),("firstHoverEntered",x.firstHoverEntered),("lastHoverExited",x.lastHoverExited),
                    ("firstSelectEntered",x.firstSelectEntered),("lastSelectExited",x.lastSelectExited),
                    ("firstFocusEntered",x.firstFocusEntered),("lastFocusExited",x.lastFocusExited),
                    ("focusEntered",x.focusEntered),("focusExited",x.focusExited),("activated",x.activated),("deactivated",x.deactivated))}
            };
            if(scene.Standalone&&discover&&!panelCollider)value["discoverColliders"]=true;
            FilterLists(scene,value,path,x.startingHoverFilters,x.startingSelectFilters,x.startingInteractionStrengthFilters);
            value["allowGazeInteraction"]=x.allowGazeInteraction;
            value["allowGazeSelect"]=x.allowGazeSelect;
            value["allowGazeAssistance"]=x.allowGazeAssistance;
            value["overrideGazeTimeToSelect"]=x.overrideGazeTimeToSelect;
            value["gazeTimeToSelect"]=x.gazeTimeToSelect;
            value["overrideTimeToAutoDeselectGaze"]=x.overrideTimeToAutoDeselectGaze;
            value["timeToAutoDeselectGaze"]=x.timeToAutoDeselectGaze;
            // An application-defined control needs a single component identity.
            // Use the same target for the manager, authored fields and C# hooks.
            var root=typeof(XRBaseInteractable);
            var custom=x.GetType().Assembly!=root.Assembly;
            if((grab||custom)&&scene.Standalone){
                // The manager owns the shared selection lists. The player's
                // XRGrabInteractable owns its constructor, serialized fields,
                // attachment pool, transformers and every update phase.
                if(grab){
                    ConfigureTransformers(scene);
                    ConfigureAim(scene.scripts);
                    value["managedGrab"]=true;
                    scene.data["curves"]=true;
                    if(!x.TryGetComponent<Rigidbody>(out _))
                        scene.Report.Error("PS403",path,"XRGrabInteractable requires a Rigidbody on the same GameObject.");
                }
                var boundary=x.GetType().BaseType;
                while(boundary!=null&&boundary.Assembly!=root.Assembly)boundary=boundary.BaseType;
                if(boundary!=root&&boundary!=typeof(XRSimpleInteractable)&&boundary!=typeof(XRGrabInteractable)){
                    scene.Report.Error("PS439",path,"Unsupported custom XRI base "+boundary?.Name+". Use XRBaseInteractable, XRSimpleInteractable or XRGrabInteractable.");
                }else{
                    Xr(scene)["custom"]=true;
                    value["custom"]=true;
                    scene.CaptureScript(x,grab?root:boundary,node,path,"ProcessInteractable","IsHoverableBy","IsSelectableBy",
                        "GetDistance","GetDistanceSqrToInteractor",
                        "GetAttachTransform","OnHoverEntering","OnHoverEntered","OnHoverExiting","OnHoverExited",
                        "OnSelectEntering","OnSelectEntered","OnSelectExiting","OnSelectExited",
                        "OnFocusEntering","OnFocusEntered","OnFocusExiting","OnFocusExited","OnActivated","OnDeactivated");
                }
            }
            if(scene.Standalone&&x.customReticle){
                Rig(scene);
                value["customReticle"]=scene.Reference(x.customReticle,path+".customReticle");
            }
            if(x is ClimbInteractable climb)CaptureClimb(climb,value,scene,path);
            else if(!custom&&!grab&&!(x is XRSimpleInteractable)&&!CaptureTeleport(x as BaseTeleportationInteractable,value,scene,path))
                scene.Report.Warn("PS401",path,x.GetType().Name+" maps to a simple interactable. Custom interaction logic requires Unity.");
            var filter=x.GetComponentsInChildren<XRPokeFilter>(true).OrderByDescending(p=>p.enabled).FirstOrDefault(p=>
                (p.pokeInteractable?p.pokeInteractable==x:p.GetComponentInParent<XRBaseInteractable>(true)==x));
            if(filter&&!scene.Standalone){
                var data=filter.pokeConfiguration?.Value;
                value["filterId"]=scene.Id(filter.transform);
                if(data==null||!filter.pokeCollider&&!panelCollider)scene.Report.Warn("PS427",path,"Assign the XR Poke Filter collider and threshold data before exporting.");
                else value["pokeFilter"]=new JObject{
                    {"collider",scene.Id(filter.pokeCollider?filter.pokeCollider.transform:x.transform)},{"attach",scene.Id(x.GetAttachTransform(null))},
                    {"direction",(int)data.pokeDirection},{"offset",data.interactionDepthOffset},
                    {"angle",data.enablePokeAngleThreshold?data.pokeAngleThreshold:180f}};
            }
            if(x is XRGrabInteractable g)
            {
                value["position"]=g.trackPosition;value["rotation"]=g.trackRotation;
                value["trackScale"]=g.trackScale;
                value["dynamic"]=g.useDynamicAttach;value["attach"]=scene.Id(g.attachTransform);
                value["individualAttach"]=true;
                value["secondary"]=scene.Id(g.secondaryAttachTransform);
                value["reinitialize"]=g.reinitializeDynamicAttachEverySingleGrab;
                value["throw"]=g.throwOnDetach;value["velocityScale"]=g.throwVelocityScale;
                value["forceGravity"]=g.forceGravityOnDetach;value["farAttach"]=(int)g.farAttachMode;
            }
            node["interactable"]=value;
        }
        static void CaptureInput(XRBaseInputInteractor input,JObject settings,JObject node,SceneCompiler scene,string path)
        {
            var xr=Xr(scene);
            xr["custom"]=true;
            xr["filterLists"]=true;
            settings["managedInput"]=settings["custom"]=true;
            scene.CaptureScript(input,typeof(XRBaseInteractor),node,path,
                "PreprocessInteractor","ProcessInteractor","GetValidTargets","CanHover","CanSelect","get_isSelectActive",
                "OnRegistered","OnUnregistered","OnSelectEntering","OnSelectEntered","OnSelectExiting","OnSelectExited",
                "OnHoverEntering","OnHoverEntered","OnHoverExiting","OnHoverExited","GetAttachTransform");
        }
        static void Interactor(XRBaseInteractor interactor,JObject node,SceneCompiler scene,string path)
        {
            var settings=new JObject{{"type",TypeKey(interactor.GetType())},{"layers",interactor.interactionLayers.value},
                {"enabled",interactor.enabled},{"hover",interactor.allowHover},{"select",interactor.allowSelect},
                {"attach",scene.Id(interactor.attachTransform)},{"events",Signals(scene,path,interactor,
                    ("selectEntered",interactor.selectEntered),("selectExited",interactor.selectExited),
                    ("hoverEntered",interactor.hoverEntered),("hoverExited",interactor.hoverExited))}};
            if(scene.Standalone){
                FilterLists(scene,settings,path,interactor.startingHoverFilters,interactor.startingSelectFilters);
                settings["manager"]=scene.Id(interactor.interactionManager?interactor.interactionManager.transform:null);
                settings["createAttach"]=!(interactor is SpecsInteractor);
                settings["handedness"]=(int)interactor.handedness;
                settings["priority"]=(int)interactor.targetPriorityMode;
                settings["inputInteractor"]=interactor is XRBaseInputInteractor;
                if((int)interactor.targetPriorityMode!=0&&scene.scripts.types["$xrPriority"]==null)
                    scene.scripts.types["$xrPriority"]=PriorityCallbacks(scene.scripts);
                settings["autoParent"]=interactor.autoFindParentInteractableInHierarchy;
                if(interactor.parentInteractable is Component owner)settings["parent"]=scene.Id(owner.transform);
                settings["disableVisualsWhenBlockedInGroup"]=interactor.disableVisualsWhenBlockedInGroup;
                settings["rayAttach"]=interactor is XRRayInteractor&&!(interactor is XRGazeInteractor);
                if(interactor.startingSelectedInteractable)
                    settings["startingSelection"]=scene.Reference(interactor.startingSelectedInteractable,path+".startingSelectedInteractable");
                if(interactor.startingTargetFilter)
                    settings["startingFilter"]=scene.Reference(interactor.startingTargetFilter,path+".startingTargetFilter");
            }
            if(interactor is ClimbTeleportInteractor climb){
                Locomotion(scene);
                settings["climbAssist"]=true;
                settings["ui"]=false;
                settings["climbProvider"]=scene.Reference(climb.climbProvider,path);
                var policy=climb.destinationEvaluationSettings?.Value;
                if(policy!=null){
                    settings["delay"]=policy.enableDestinationEvaluationDelay?policy.destinationEvaluationDelayTime:0;
                    settings["poll"]=policy.pollForDestinationChange?policy.destinationPollFrequency:0;
                }
            }
            else if(interactor is XRSocketInteractor socket)
            {
                settings["socket"]=true;settings["active"]=socket.socketActive;
                if(scene.Standalone){
                    ConfigureSockets(scene);
                    settings["hoverSnap"]=socket.hoverSocketSnapping;
                    settings["socketScaleMode"]=(int)socket.socketScaleMode;
                    settings["fixedScale"]=V(socket.fixedScale);
                    settings["targetBoundsSize"]=V(socket.targetBoundsSize);
                }
                if(scene.Standalone&&socket.GetType().Assembly!=typeof(XRSocketInteractor).Assembly){
                    settings["custom"]=true;
                    Xr(scene)["custom"]=true;
                    scene.CaptureScript(socket,typeof(XRSocketInteractor),node,path,"CanHover","CanSelect",
                        "CanHoverSnap","get_socketSnappingLimit","get_ejectExistingSocketsWhenSnapping",
                        "GetAttachTransform","ProcessInteractor","OnHoverEntering","OnHoverEntered","OnHoverExiting",
                        "OnHoverExited","OnSelectEntering","OnSelectEntered","OnSelectExiting","OnSelectExited");
                }
                settings["radius"]=socket.socketSnappingRadius;settings["delay"]=socket.recycleDelayTime;
                settings["monitorContacts"]=true;
                settings["keep"]=socket.keepSelectedTargetValid;
                settings["hoverSocketSnapping"]=socket.hoverSocketSnapping;
                if(!socket.GetComponentsInChildren<Collider>(true).Any(c=>c.isTrigger&&
                   (c.gameObject==socket.gameObject||c.attachedRigidbody&&c.attachedRigidbody.gameObject==socket.gameObject)))
                    scene.Report.Warn("PS404",path,"No socket trigger. Starting selections and manager requests still work. Add a trigger for contact selection.");
            }
            else if(interactor is SpecsInteractor s)
            {
                settings["ui"]=s.enableUI;
                settings["hoverActivate"]=s.allowHoveredActivate;
                void GestureInput(string role,SpecsGesture g)
                {
                    if(!g||!scene.Standalone)return;
                    if(g.source!=s.source||scene.Id(g.transform)==0){
                        scene.Report.Error("PS408",path,role+" requires a gesture for the same hand in the export.");return;
                    }
                    settings[role]=scene.Reference(g,path+"."+role);
                }
                GestureInput("selectGesture",s.selectionGesture);
                GestureInput("activateGesture",s.activationGesture);
                settings["source"]=(int)s.source;settings["mode"]=(int)s.targeting;
                settings["radius"]=s.directRadius;settings["poke"]=s.pokeButtons;
                settings["pokeRadius"]=s.pokeRadius;settings["distance"]=s.rayDistance;settings["mask"]=s.physicsMask.value;
            }
            else
            {
                settings["source"]=interactor.handedness==InteractorHandedness.Left?1:interactor.handedness==InteractorHandedness.Right?2:0;
                settings["mode"]=interactor is XRDirectInteractor?1:interactor is XRRayInteractor?2:interactor is XRPokeInteractor?3:0;
                settings["mask"]=Physics.DefaultRaycastLayers;settings["radius"]=.035f;settings["distance"]=12;settings["pokeRadius"]=.008f;
                void HoverEvents(UIHoverEnterEvent enter,UIHoverExitEvent exit)
                {
                    var events=(JObject)settings["events"];
                    var extra=Signals(scene,path,interactor,("uiHoverEntered",enter),("uiHoverExited",exit));
                    foreach(var pair in extra)events[pair.Key]=pair.Value;
                }
                settings["keep"]=interactor.keepSelectedTargetValid;
                void Button(string role,UnityEngine.XR.Interaction.Toolkit.Inputs.Readers.XRInputButtonReader button)
                {
                    if(!scene.Standalone||button==null)return;
                    int mode=(int)button.inputSourceMode;
                    if(mode==0||mode==1&&(button.inputActionPerformed?.bindings.Count??0)==0||
                       mode==2&&!button.inputActionReferencePerformed||mode==3&&button.GetObjectReference()==null)return;
                    settings[role]=scene.Reader(button,path+"."+role);
                }
                void Axis<T>(string role,UnityEngine.XR.Interaction.Toolkit.Inputs.Readers.XRInputValueReader<T> reader) where T:struct
                {
                    if(!scene.Standalone||reader==null)return;
                    int mode=(int)reader.inputSourceMode;
                    if(mode==0||mode==1&&(reader.inputAction?.bindings.Count??0)==0||
                       mode==2&&!reader.inputActionReference||mode==3&&reader.GetObjectReference()==null)return;
                    settings[role]=scene.Reader(reader,path+"."+role);
                }
                settings["uiInteractor"]=interactor is IUIInteractor;
                if(interactor is XRBaseInputInteractor input){
                    settings["hoverActivate"]=input.allowHoveredActivate;
                    settings["selectActionTrigger"]=(int)input.selectActionTrigger;
                    Button("selectInput",input.selectInput);Button("activateInput",input.activateInput);
                }
                if(interactor is NearFarInteractor nearFar){
                    Casters(nearFar,settings,scene,path);
                    if(scene.Standalone){
                        settings["managedRay"]=true;
                        CaptureInput(nearFar,settings,node,scene,path);
                    }
                    Button("uiPressInput",nearFar.uiPressInput);
                    Axis("uiScrollInput",nearFar.uiScrollInput);
                    HoverEvents(nearFar.uiHoverEntered,nearFar.uiHoverExited);
                }
                if(interactor is XRDirectInteractor direct){
                    if(scene.Standalone){
                        settings["managedDirect"]=true;
                        settings["closestOnly"]=false;
                        CaptureInput(direct,settings,node,scene,path);
                    }
                    settings["ui"]=false;
                    settings["nearOrder"]=2;
                    settings["mask"]=direct.physicsLayerMask.value;
                    settings["nearTriggers"]=(int)direct.physicsTriggerInteraction;
                    if(direct.TryGetComponent<SphereCollider>(out var trigger)){
                        var scale=trigger.transform.lossyScale;
                        settings["radius"]=trigger.radius*Mathf.Max(Mathf.Abs(scale.x),Mathf.Abs(scale.y),Mathf.Abs(scale.z));
                    }
                }
                if(interactor is XRRayInteractor ray){
                    Rig(scene);
                    if(scene.Standalone){
                        settings["managedRay"]=true;
                        CaptureInput(ray,settings,node,scene,path);
                    }
                    settings["lineType"]=(int)ray.lineType;
                    settings["referenceFrame"]=scene.Id(ray.referenceFrame);
                    if(ray.rayOriginTransform&&ray.rayOriginTransform!=ray.transform)settings["rayOrigin"]=scene.Id(ray.rayOriginTransform);
                    settings["sampleFrequency"]=Mathf.Clamp(ray.sampleFrequency,2,128);
                    if(ray.sampleFrequency>128)scene.Report.Warn("PS405",path,"Ray sample frequency is capped at 128 per frame.");
                    settings["velocity"]=ray.velocity;settings["acceleration"]=ray.acceleration;
                    settings["additionalGroundHeight"]=ray.additionalGroundHeight;settings["additionalFlightTime"]=ray.additionalFlightTime;
                    settings["endPointDistance"]=ray.endPointDistance;settings["endPointHeight"]=ray.endPointHeight;
                    settings["controlPointDistance"]=ray.controlPointDistance;settings["controlPointHeight"]=ray.controlPointHeight;
                    settings["hoverToSelect"]=ray.hoverToSelect;
                    settings["hoverTimeToSelect"]=ray.hoverTimeToSelect;
                    settings["autoDeselect"]=ray.autoDeselect;
                    settings["timeToAutoDeselect"]=ray.timeToAutoDeselect;
                    if(ray is XRGazeInteractor){
                        settings["gaze"]=true;settings["source"]=-1;
                        if(!scene.Standalone)settings["keep"]=false;
                    }
                    Button("uiPressInput",ray.uiPressInput);
                    Axis("uiScrollInput",ray.uiScrollInput);
                    Axis("rotateManipulationInput",ray.rotateManipulationInput);
                    Axis("translateManipulationInput",ray.translateManipulationInput);
                    Axis("directionalManipulationInput",ray.directionalManipulationInput);
                    Axis("scaleDistanceDeltaInput",ray.scaleDistanceDeltaInput);
                    Axis("scaleOverTimeInput",ray.scaleOverTimeInput);
                    Button("scaleToggleInput",ray.scaleToggleInput);
                    settings["rotateSpeed"]=ray.rotateSpeed;settings["translateSpeed"]=ray.translateSpeed;
                    settings["rotateMode"]=(int)ray.rotateMode;settings["scaleMode"]=(int)ray.scaleMode;
                    settings["cast"]=(int)ray.hitDetectionType;
                    settings["manipulate"]=ray.manipulateAttachTransform;
                    settings["rotateReferenceFrame"]=scene.Id(ray.rotateReferenceFrame);
                    settings["sphereRadius"]=ray.sphereCastRadius;
                    settings["coneAngle"]=ray.coneCastAngle;
                    settings["triggers"]=(int)ray.raycastTriggerInteraction;
                    settings["snapVolumes"]=(int)ray.raycastSnapVolumeInteraction;
                    settings["forceGrab"]=ray.useForceGrab;settings["closestOnly"]=ray.hitClosestOnly;
                    settings["blockUI"]=ray.blockUIOnInteractableSelection;
                    settings["distance"]=ray.maxRaycastDistance;settings["mask"]=ray.raycastMask.value;
                    settings["ui"]=ray.enableUIInteraction;
                    HoverEvents(ray.uiHoverEntered,ray.uiHoverExited);
                }
                if(interactor is XRPokeInteractor poke){
                    if(scene.Standalone){
                        Xr(scene)["custom"]=true;
                        Xr(scene)["filterLists"]=true;
                        settings["managedPoke"]=settings["custom"]=true;
                        scene.CaptureScript(poke,typeof(XRBaseInteractor),node,path,
                            "PreprocessInteractor","ProcessInteractor","GetValidTargets",
                            "OnHoverEntering","OnHoverExited","GetAttachTransform");
                    }
                    settings["nativePoke"]=true;settings["ui"]=poke.enableUIInteraction;
                    settings["clickDown"]=poke.clickUIOnDown;settings["mask"]=poke.physicsLayerMask.value;
                    settings["triggers"]=(int)poke.physicsTriggerInteraction;
                    settings["needsFilter"]=poke.requirePokeFilter;
                    settings["radius"]=poke.pokeHoverRadius;settings["pokeRadius"]=poke.pokeInteractionOffset;
                    settings["width"]=poke.pokeWidth;settings["selectWidth"]=poke.pokeSelectWidth;
                    settings["depth"]=poke.pokeDepth;
                    HoverEvents(poke.uiHoverEntered,poke.uiHoverExited);
                    if(interactor.handedness==InteractorHandedness.None)
                        scene.Report.Warn("PS426",path,"Set left or right Handedness on the XR Poke Interactor. Touch has no index joint.");
                }
                else if(scene.Standalone&&!(interactor is XRGazeInteractor)&&
                    (settings["selectInput"]==null||interactor.handedness==InteractorHandedness.None))
                    scene.Report.Warn("PS405",path,"Check "+interactor.GetType().Name+" handedness and Select Input. An unbound interactor falls back to pinch or touch.");
            }
            node["interactor"]=settings;
        }

        public bool Capture(Component component,JObject node,SceneCompiler scene,string path)
        {
            if(scene.Standalone&&scene.scripts.types["$xrRegistry"]==null&&
                component is XRInteractionManager or XRBaseInteractor or XRBaseInteractable or
                    XRInteractableSnapVolume or XRInteractionGroup){
                Xr(scene);
                scene.scripts.types["$xrRegistry"]=RegistryCallbacks(scene.scripts);
            }
            if(scene.Live&&CaptureLiveVisual(component,node,scene))return true;
            if(CaptureHaptics(component,node,scene,path))return true;
            if(CaptureAffordance(component,node,scene,path))return true;
            if(CaptureLocomotion(component,node,scene,path))return true;
            if(CaptureHands(component,node,scene,path)||CaptureRig(component,node,scene,path))return true;
            if(component is XRInteractableSnapVolume volume){
                Rig(scene);
                var bound=volume.interactableObject as XRBaseInteractable;
                if(!bound)bound=volume.GetComponentInParent<XRBaseInteractable>(true);
                var snap=volume.snapCollider?volume.snapCollider:volume.GetComponent<Collider>();
                if(!snap||!bound)scene.Report.Warn("PS435",path,"Assign an XR Interactable Snap Volume collider and target.");
                node["snapVolume"]=new JObject{{"type",TypeKey(volume.GetType())},{"enabled",volume.enabled},
                    {"manager",scene.Id(volume.interactionManager?volume.interactionManager.transform:null)},
                    {"target",bound?scene.Id(bound.transform):0},{"collider",snap?scene.Reference(snap,path+".snapCollider"):null},
                    {"snapTo",volume.snapToCollider?scene.Reference(volume.snapToCollider,path+".snapToCollider"):null},
                    {"disable",volume.disableSnapColliderWhenSelected}};
                return true;
            }
            if(component is SpecsCanvas panel)
            {
                Xr(scene);
                node["spatialCanvas"]=panel.enabled;
                var canvas=panel.GetComponent<Canvas>();
                if(!canvas.worldCamera||canvas.renderMode!=RenderMode.WorldSpace)
                    scene.Report.Warn("PS412",path,"Spatial Canvas needs an event camera and world-space rendering for XRI in Unity.");
                return true;
            }
            // This manager is conditionally compiled by XRI based on UI Toolkit module availability.
            if(component.GetType().FullName=="UnityEngine.XR.Interaction.Toolkit.UI.XRUIToolkitManager")
            {
                Xr(scene)["toolkit"]=((Behaviour)component).enabled;
                node["toolkitManager"]=true;
                if(scene.Standalone){
                    var compiler=scene.scripts;
                    compiler.IncludeImplementation(component.GetType());
                    var handler=component.GetType().Assembly.GetType("UnityEngine.XR.Interaction.Toolkit.UI.XRUIToolkitHandler",true);
                    compiler.types["$xrPanelReset"]=compiler.RegisterCallback(handler.GetMethod("HandlePointerUpdate"));
                    if(compiler.types["$xrRegistry"]==null)
                        compiler.types["$xrRegistry"]=RegistryCallbacks(compiler);
                    scene.data["ui"]=true;
                    scene.CaptureScript((MonoBehaviour)component,typeof(MonoBehaviour),node,path);
                }
                return true;
            }
            if(component is TrackedDeviceGraphicRaycaster caster)
            {
                Xr(scene);node["trackedRaycaster"]=caster.enabled;
                if(scene.Standalone)
                    scene.CaptureScript(caster,typeof(UnityEngine.EventSystems.BaseRaycaster),node,path,
                        "Raycast","get_eventCamera","get_sortOrderPriority","get_renderOrderPriority");
                node["trackedSettings"]=new JObject{
                    {"ignoreReversedGraphics",caster.ignoreReversedGraphics},
                    {"checkFor2DOcclusion",caster.checkFor2DOcclusion},
                    {"checkFor3DOcclusion",caster.checkFor3DOcclusion},
                    {"blockingMask",caster.blockingMask.value},
                    {"raycastTriggerInteraction",(int)caster.raycastTriggerInteraction}
                };
                if(caster.checkFor2DOcclusion)scene.data["queries2D"]=true;
                return true;
            }
            if(component is XRUIInputModule module){
                Xr(scene)["uiInput"]=module.enabled&&module.enableXRInput;
                if(scene.Standalone){
                    Xr(scene)["uiOrder"]=XRInteractionUpdateOrder.k_UIInputModule;
                    Xr(scene)["interactionOrder"]=XRInteractionUpdateOrder.k_InteractionManager;
                }
                Xr(scene)["trackedScrollDeltaMultiplier"]=module.trackedScrollDeltaMultiplier;
                if(scene.Standalone){
                    Xr(scene)["module"]=true;
                    scene.data["ui"]=true;
                    if(scene.scripts.types["$xrUI"]==null)
                        scene.scripts.types["$xrUI"]=UIProviders(scene.scripts);
                    scene.CaptureScript(module,typeof(UnityEngine.EventSystems.BaseInputModule),node,path);
                }
                return true;
            }
            if(component is XRPokeFilter filter){
                Xr(scene);
                if(scene.Standalone){
                    Xr(scene)["filterLists"]=true;
                    scene.CaptureScript(filter,typeof(MonoBehaviour),node,path);
                    return true;
                }
                node["pokeProvider"]=new JObject{{"enabled",filter.enabled},{"type",TypeKey(filter.GetType())},
                    {"collider",scene.Reference(filter.pokeCollider,path)},{"owner",scene.Reference(filter.pokeInteractable,path)}};
                return true;
            }
            if(component is SpecsPokeDriver)return true;
            if(component is UnityEngine.XR.Interaction.Toolkit.Inputs.InputActionManager input)
            {
                if(scene.Standalone&&input.actionAssets!=null)
                    node["enableActions"]=new JArray(input.actionAssets.Where(a=>a&&input.enabled).Select(a=>scene.inputs.Asset(a)));
                return true;
            }
            if(component is PolyHands driver)
            {
                var xr=Xr(scene);xr["surfaces"]=driver.worldQueries;xr["origin"]=scene.Id(driver.trackingOrigin);
                node["handDriver"]=true;
                return true;
            }
            if(component.GetType().FullName=="UnityEngine.XR.Hands.OpenXR.OpenXRHandSubsystemManager"){
                Xr(scene);
                node["handManager"]=new JObject{{"type",TypeKey(component.GetType())},{"enabled",((Behaviour)component).enabled}};
                return true;
            }
            if(component is XRHandTrackingEvents tracker)
            {
                Xr(scene);
                if(tracker.handedness!=Handedness.Left&&tracker.handedness!=Handedness.Right)
                    scene.Report.Error("PS409",path,"Select a left or right hand on XR Hand Tracking Events.");
                if(node["handEvents"]!=null)scene.Report.Error("PS410",path,"Use a separate GameObject per XR Hand Tracking Events component.");
                node["handEvents"]=new JObject{
                    {"type",TypeKey(tracker.GetType())},{"enabled",tracker.enabled},{"side",(int)tracker.handedness},
                    {"phases",(int)tracker.updateType},
                    {"events",Signals(scene,path,tracker,("trackingAcquired",tracker.trackingAcquired),("trackingLost",tracker.trackingLost),
                        ("trackingChanged",tracker.trackingChanged),("poseUpdated",tracker.poseUpdated),("jointsUpdated",tracker.jointsUpdated))}
                };
                return true;
            }
            if(component is SpecsGesture gesture)
            {
                Xr(scene);
                if(gesture.source==SpatialSource.Touch||gesture.minPinch>gesture.maxPinch||(!gesture.shapeOrPose&&(gesture.extended&gesture.curled)!=0))
                    scene.Report.Error("PS406",path,"Choose a hand and a consistent gesture definition.");
                if(gesture.shapeOrPose&&!(gesture.shapeOrPose is UnityEngine.XR.Hands.Gestures.XRHandShape)&&!(gesture.shapeOrPose is UnityEngine.XR.Hands.Gestures.XRHandPose))
                    scene.Report.Error("PS413",path,"Shape or pose must be an XR Hand Shape or XR Hand Pose asset.");
                var distances=new JArray();
                if(gesture.distances!=null)foreach(var d in gesture.distances)
                {
                    if((uint)d.first>=SpecsHands.JointCount||(uint)d.second>=SpecsHands.JointCount||
                        !float.IsFinite(d.minimum)||!float.IsFinite(d.maximum)||d.minimum<0||d.minimum>d.maximum)
                        scene.Report.Error("PS406",path,"Joint distances require valid joints and a nonnegative minimum no greater than the maximum.");
                    distances.Add(new JArray((int)d.first,(int)d.second,d.minimum,d.maximum));
                }
                if(node["gestures"]==null)node["gestures"]=new JArray();
                ((JArray)node["gestures"]).Add(new JObject{
                    {"source",(int)gesture.source},{"enabled",gesture.enabled},{"extended",gesture.shapeOrPose?0:(int)gesture.extended},{"curled",gesture.shapeOrPose?0:(int)gesture.curled},
                    {"shape",scene.Standalone?scene.Reference(gesture.shapeOrPose,path+".shape"):null},{"reference",scene.Id(gesture.poseTarget)},
                    {"min",gesture.minPinch},{"max",gesture.maxPinch},{"tolerance",gesture.tolerance},{"knuckles",gesture.includeKnuckles},{"hold",gesture.holdSeconds},{"dropout",gesture.dropoutSeconds},
                    {"distances",distances},{"release",gesture.releaseSeconds},{"events",Signals(scene,path,gesture,("entered",gesture.entered),("exited",gesture.exited))}
                });
                return true;
            }
            if(component is XRInteractionManager manager)
            {
                Xr(scene);node["manager"]=true;node["managerEnabled"]=manager.enabled;
                FilterLists(scene,node,path,manager.startingHoverFilters,manager.startingSelectFilters);return true;
            }
            if(component is XRBaseTargetFilter filterAsset)
            {
                if(!scene.Standalone)return true;
                if(!(filterAsset is XRTargetFilter filterComponent)||node["targetFilter"]!=null){
                    scene.Report.Error("PS487",path,"Use one built-in XR Target Filter per GameObject. Custom target filters require Unity.");
                    return true;
                }
                Xr(scene);
                var list=new JArray();
                foreach(var evaluator in filterComponent){
                    if(evaluator==null||evaluator.weight==null){
                        scene.Report.Error("PS487",path,"Restore the missing target evaluator or weight curve.");
                        continue;
                    }
                    var row=new JObject{{"type",TypeKey(evaluator.GetType())},{"enabled",evaluator.enabled},
                        {"weight",CurveData.Curve(evaluator.weight)}};
                    if(evaluator.GetType()==typeof(XRDistanceEvaluator))row["maxDistance"]=((XRDistanceEvaluator)evaluator).maxDistance;
                    else if(evaluator.GetType()==typeof(XRLastSelectedEvaluator))row["maxTime"]=((XRLastSelectedEvaluator)evaluator).maxTime;
                    else if(evaluator.GetType()==typeof(XRAngleGazeEvaluator)){
                        var gaze=(XRAngleGazeEvaluator)evaluator;
                        row["maxAngle"]=gaze.maxAngle;
                        row["gaze"]=scene.Id(gaze.gazeTransform);
                    }
                    else scene.Report.Error("PS487",path,"Unsupported target evaluator "+evaluator.GetType().Name+". Use Distance, Angle Gaze or Last Selected.");
                    list.Add(row);
                }
                scene.data["curves"]=true;
                node["targetFilter"]=new JObject{{"type",TypeKey(filterComponent.GetType())},{"enabled",filterComponent.enabled},{"evaluators",list}};
                return true;
            }
            if(component is XRBaseInteractable interactable)
            {
                Xr(scene);Interactable(interactable,node,scene,path);return true;
            }
            if(component is XRBaseInteractor interactor)
            {
                Xr(scene);Interactor(interactor,node,scene,path);return true;
            }
            if(component is XRBaseGrabTransformer transformer){
                if(!scene.Standalone)return true;
                ConfigureTransformers(scene);
                var boundary=typeof(XRBaseGrabTransformer);
                var source=component.GetType();
                // Use the installed component's own Process and grab hooks,
                // including authored constraints, poses and scaling rules.
                for(var parent=source;parent!=null&&parent!=boundary;parent=parent.BaseType){
                    if(parent.Assembly!=boundary.Assembly)continue;
                    scene.scripts.IncludeImplementation(parent);
                    if(parent==typeof(XRDualGrabFreeTransformer))
                        scene.scripts.IncludeImplementation(typeof(XRSingleGrabFreeTransformer));
                    if(parent==typeof(XRGeneralGrabTransformer))
                        scene.scripts.IncludeImplementation(typeof(UnityEngine.XR.Interaction.Toolkit.Utilities.BurstMathUtility),
                            typeof(Unity.XR.CoreUtils.Vector3Extensions));
                }
                scene.CaptureScript(transformer,boundary,node,path,TransformerHooks);
                return true;
            }
            var type=component.GetType();
            // Content samples frequently live inside UnityEngine.XR.* namespaces.
            // Only skip actual toolkit implementation components. User code must
            // pass through the normal C# compiler and its diagnostics.
            var assembly=type.Assembly.GetName().Name;
            if(assembly=="Unity.XR.Interaction.Toolkit"||assembly=="Unity.XR.Hands"||
               assembly=="Unity.XR.CoreUtils"||
               assembly=="Unity.XR.Management"||assembly=="Unity.XR.OpenXR")
            {
                Xr(scene);
                scene.Report.Warn("PS407",path,type.Name+" runs on the Unity host only. Use the PolySpecs rig to target standalone SPECS.");
                return true;
            }
            return false;
        }
    }
}
