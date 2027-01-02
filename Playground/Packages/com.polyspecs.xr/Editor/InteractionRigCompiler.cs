using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using PolySpecs.Editor;
using UnityEditor;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Attachment;
using UnityEngine.XR.Interaction.Toolkit.Inputs;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Interactors.Casters;
using UnityEngine.XR.Interaction.Toolkit.Gaze;
using UnityEngine.XR.Interaction.Toolkit.Interactors.Visuals;
using UnityEngine.XR.Interaction.Toolkit.Interactables.Visuals;
using static PolySpecs.Editor.Format;

namespace PolySpecs.XR.Editor
{
    internal sealed partial class XriCompiler
    {
        readonly HashSet<Component> members=new HashSet<Component>();

        // Use the installed package's actual input and ray algorithms, including
        // legacy controller readers reached from migrated prefabs.
        static void ConfigureRays(PolySpecs.Editor.ScriptCompiler c)
        {
            Type X(string name)=>typeof(XRRayInteractor).Assembly.GetType("UnityEngine.XR.Interaction.Toolkit."+name,true);
            c.IncludeImplementation(typeof(XRRayInteractor),typeof(XRGazeInteractor),typeof(NearFarInteractor),
                typeof(InteractionAttachController));
            c.RequireCallbacks(typeof(IInteractionAttachController));
            c.RequireCallbacks(typeof(ICurveInteractionDataProvider));
            // Keep the installed visual behaviours and their serializable
            // profiles in the player graph. Providers may be user scripts.
            c.IncludeImplementation(typeof(XRInteractorLineVisual),typeof(CurveVisualController),
                typeof(XRInteractorReticleVisual),typeof(XRTintInteractableVisual),
                typeof(LineProperties),X("Utilities.GradientUtility"),X("Utilities.BurstLerpUtility"));
            c.RequireCallbacks(typeof(ILineRenderable));
            c.RequireCallbacks(typeof(IAdvancedLineRenderable));
            c.RequireCallbacks(typeof(IXRReticleDirectionProvider));
            c.IncludeImplementation(typeof(XRHoverInteractorExtensions),typeof(XRSelectInteractorExtensions));
            c.RequireCallbacks(typeof(IXRCustomReticleProvider));
            c.RequireCallbacks(typeof(IXRRayProvider));
            c.RequireCallbacks(typeof(IXRScaleValueProvider));
            c.IncludeImplementation(X("Utilities.Curves.CurveUtility"));
            c.IncludeImplementation(X("Interactors.XRBaseInputInteractor"));
            c.IncludeProviderMethods(X("Interactors.XRBaseInteractor"),"CreateAttachTransform");
            c.IncludeProviderMethods(X("XRController"),"get_axisToPressThreshold","get_directionalAnchorRotation",
                "get_inputDevice","get_moveObjectIn","get_moveObjectOut","get_rotateObjectLeft","get_rotateObjectRight");
            c.IncludeProviderMethods(X("XRScreenSpaceController"),"get_dragDeltaAction","get_scaleDelta",
                "get_screenTouchCountAction","get_twistDeltaRotationAction");
            c.IncludeProviderMethods(X("ActionBasedController"),"get_directionalAnchorRotationAction","get_rotateAnchorAction",
                "get_scaleDeltaAction","get_scaleToggleAction","get_translateAnchorAction");
            c.IncludeProviderMethods(X("XRBaseController"),"get_currentControllerState","get_uiPressInteractionState","get_uiScrollValue","set_hideControllerModel","SetupControllerState","get_activateInteractionState","get_selectInteractionState");
            c.IncludeProviderMethods(typeof(InputAction).Assembly.GetType("UnityEngine.InputSystem.InputExtensions",true),"IsInProgress");
            c.RequireCallbacks(X("Attachment.IFarAttachProvider"));
            c.IncludeImplementation(X("Interactors.XRBaseInputInteractor+LogicalInputState"));
            c.IncludeImplementation(X("Feedback.SimpleAudioFeedback"),X("Feedback.SimpleHapticFeedback"),X("Feedback.HapticImpulseData"));
            c.IncludeRecordConstructor(X("ActivateEventArgs"));
            c.IncludeRecordConstructor(X("DeactivateEventArgs"));
            c.RequireCallbacks(X("Interactables.IXRActivateInteractable"));
            c.IncludeProviderMethods(X("Inputs.Haptics.HapticImpulsePlayer"),"GetOrCreateInHierarchy");

        }

        // Keep XRI's continuity, hover and poke state machines, including
        // thresholds authored inline or as a shared ScriptableObject.
        static void ConfigurePoke(PolySpecs.Editor.ScriptCompiler scripts)
        {
            var host=typeof(XRPokeInteractor);
            Type X(string name)=>host.Assembly.GetType("UnityEngine.XR.Interaction.Toolkit.Filtering."+name,true);
            scripts.IncludeProviderMethods(typeof(XRBaseInteractor),"TryGetXROrigin");
            var filter=X("XRPokeFilter");
            scripts.IncludeImplementation(host,filter,X("XRPokeLogic"),typeof(Unity.XR.CoreUtils.Vector3Extensions));
            scripts.IncludePackageData(filter);
            var threshold=X("PokeThresholdDatumProperty");
            var datum=X("PokeThresholdDatum");
            scripts.IncludeImplementation(threshold,threshold.BaseType,datum,datum.BaseType,X("PokeThresholdData"));
            scripts.RequireCallbacks(X("IXRSelectFilter"));
            scripts.RequireCallbacks(X("IXRInteractionStrengthFilter"));
            scripts.RequireCallbacks(X("IPokeStateDataProvider"));
            // The input host can query or edit the same live controls as
            // gameplay scripts. Keep the actual setters (including provider
            // initialization and UI registration) as the sole source of truth.
            scripts.ComponentRegistered+=(type,hooks)=>{
                var owner=host.IsAssignableFrom(type)?host:filter.IsAssignableFrom(type)?filter:null;
                if(owner==null)return;
                var entry=new JObject();
                foreach(var property in owner.GetProperties(System.Reflection.BindingFlags.Instance|System.Reflection.BindingFlags.Public|System.Reflection.BindingFlags.DeclaredOnly)
                        .OrderBy(p=>p.Name,StringComparer.Ordinal)){
                    if(property.GetIndexParameters().Length!=0)continue;
                    foreach(var method in property.GetAccessors())
                        entry[method.Name]=scripts.ProviderMethod(method);
                }
                hooks["$pokeProperties"]=entry;
            };
        }

        // Keep XRI's device-model, event ordering, drag thresholds and
        // registration lifecycle in the installed player's code. The Lens
        // supplies poses, uGUI hit testing and the EventSystem instance.
        static void ConfigureUI(PolySpecs.Editor.ScriptCompiler scripts)
        {
            var host=typeof(UnityEngine.XR.Interaction.Toolkit.UI.XRUIInputModule);
            Type X(string name)=>host.Assembly.GetType("UnityEngine.XR.Interaction.Toolkit."+name,true);
            scripts.IncludePackageData(X("UI.TrackedDeviceModel"));
            // Raycasters retain the XRPokeLogic state per object and per
            // interactor. This also covers ones added to a Canvas at runtime.
            scripts.IncludeImplementation(X("UI.TrackedDeviceGraphicRaycaster"));
            scripts.RequireCallbacks(X("Filtering.IMultiPokeStateDataProvider"));
            scripts.IncludeImplementation(X("UI.TrackedDeviceEventData"),X("UI.UIInputModule"),host,X("Inputs.ScrollUtility"));
            var settings=X("XRInteractionRuntimeSettings");
            var core=settings.BaseType;
            scripts.IncludeImplementation(settings,core,core.BaseType,core.BaseType.BaseType,
                core.Assembly.GetType("Unity.XR.CoreUtils.XRLoggingUtils",true));
            var locator=X("Utilities.ComponentLocatorUtility`1");
            scripts.IncludeImplementation(locator.MakeGenericType(typeof(UnityEngine.EventSystems.EventSystem)),
                locator.MakeGenericType(host));
            scripts.RequireCallbacks(X("UI.IUIInteractor"));
            scripts.RequireCallbacks(X("UI.IUIInteractorRegistrationHandler"));
            scripts.RequireCallbacks(X("UI.IUIHoverInteractor"));
        }

        static JObject UIProviders(PolySpecs.Editor.ScriptCompiler scripts)
        {
            var host=typeof(UnityEngine.XR.Interaction.Toolkit.UI.XRUIInputModule);
            Type UI(string name)=>host.Assembly.GetType("UnityEngine.XR.Interaction.Toolkit.UI."+name,true);
            var service=UI("RegisteredUIInteractorCache");
            var model=UI("TrackedDeviceModel");
            const System.Reflection.BindingFlags find=System.Reflection.BindingFlags.Instance|
                System.Reflection.BindingFlags.Public|System.Reflection.BindingFlags.NonPublic|
                System.Reflection.BindingFlags.Static|System.Reflection.BindingFlags.DeclaredOnly;
            var config=new JObject{
                {"constructor",scripts.ProviderMethod(service.GetConstructor(find,null,new[]{UI("IUIInteractor")},null))},
                {"GetInteractor",scripts.ProviderMethod(host.GetMethod("GetInteractor",find))}
            };
            foreach(var name in new[]{"HandleOnEnable","HandleOnDisable","HandleOnRegistered",
                "HandleOnUnregistered","UpdateEnableUIInteraction","TryGetUIModel","IsOverUIGameObject"})
                config[name]=scripts.ProviderMethod(service.GetMethod(name,find));
            foreach(var name in new[]{"get_invalid","set_position","set_orientation","set_positionProvider",
                "set_raycastLayerMask","set_pokeDepth","set_scrollDelta","set_interactionType","set_clickOnDown",
                "set_select","get_raycastPoints","get_currentRaycast","get_currentRaycastEndpointIndex",
                "set_changedThisFrame","Reset","UpdatePokeSelectState"})
                config[name]=scripts.ProviderMethod(model.GetMethod(name,find));
            return config;
        }

        static void ConfigureAttachment(PolySpecs.Editor.ScriptCompiler scripts)
        {
            var host=typeof(AttachPointVelocityTracker);
            var buffer=host.Assembly.GetType("UnityEngine.XR.Interaction.Toolkit.Utilities.Collections.CircularBuffer`1",true);
            scripts.IncludeImplementation(host,typeof(AttachPointVelocityProviderExtensions),
                buffer.MakeGenericType(typeof(ValueTuple<Vector3,float>)),
                buffer.MakeGenericType(typeof(ValueTuple<Quaternion,float>)));
            // The tracker keeps a twenty-sample history. Only pay its
            // runtime cost in games that read a poke velocity.
            void RetainVelocity(){
                if(scripts.types["$xrVelocity"]==null)
                    scripts.types["$xrVelocity"]=VelocityCallbacks(scripts);
            }
            foreach(var owner in new[]{typeof(IAttachPointVelocityProvider),typeof(XRPokeInteractor)})
                scripts.RetainProviderOnUse(owner,RetainVelocity,
                    "GetAttachPointVelocity","GetAttachPointAngularVelocity");
            scripts.RequireCallbacks(typeof(IAttachPointVelocityProvider));
            scripts.RequireCallbacks(typeof(IAttachPointVelocityTracker));
        }

        static JObject VelocityCallbacks(PolySpecs.Editor.ScriptCompiler scripts)
        {
            var t=typeof(AttachPointVelocityTracker);
            return new JObject {
                {"constructor",scripts.ProviderMethod(t.GetConstructor(Type.EmptyTypes))},
                {"sample",scripts.ProviderMethod(t.GetMethod("UpdateAttachPointVelocityData",
                    new[]{typeof(Transform),typeof(Transform)}))},
                {"reset",scripts.ProviderMethod(t.GetMethod("ResetVelocityTracking"))},
                {"GetAttachPointVelocity",scripts.ProviderMethod(t.GetMethod("GetAttachPointVelocity"))},
                {"GetAttachPointAngularVelocity",scripts.ProviderMethod(t.GetMethod("GetAttachPointAngularVelocity"))}
            };
        }

        static void ConfigureCasters(PolySpecs.Editor.ScriptCompiler scripts)
        {
            // These are normal package behaviours. The same caster and
            // PhysicsScene back script calls and near/far targeting.
            var assembly=typeof(InteractionCasterBase).Assembly;
            Type X(string name)=>assembly.GetType("UnityEngine.XR.Interaction.Toolkit."+name,true);
            scripts.IncludeImplementation(typeof(InteractionCasterBase),typeof(SphereInteractionCaster),
                typeof(CurveInteractionCaster),typeof(XRTransformStabilizer),
                typeof(UnityEngine.XR.Interaction.Toolkit.Utilities.BurstMathUtility),
                typeof(UnityEngine.XR.Interaction.Toolkit.UI.TrackedDeviceModel));
            var toolkit=assembly.GetType("UnityEngine.XR.Interaction.Toolkit.UI.XRUIToolkitHandler");
            if(toolkit!=null)scripts.IncludeImplementation(toolkit);
            scripts.IncludeRecordConstructor(X("UI.UIHoverEventArgs"));
            scripts.RequireCallbacks(typeof(IInteractionCaster));
            scripts.RequireCallbacks(typeof(ICurveInteractionCaster));
            scripts.RequireCallbacks(typeof(UnityEngine.XR.Interaction.Toolkit.UI.IUIModelUpdater));
        }

        static void Rig(SceneCompiler scene) => Xr(scene)["rig"]=true;

        // Track the meaning of each action separately. The official hand
        // prefab pairs pinch position with wrist rotation, not tip rotation.
        static bool HandPoseDriver(Component c,JObject node,SceneCompiler scene,int trackingType)
        {
            if(!(c is UnityEngine.InputSystem.XR.TrackedPoseDriver driver))return false;
            int side=0;
            string Viewer(InputAction action,string suffix){
                if(action==null)return null;
                bool head=false,gaze=false;
                foreach(var binding in action.bindings){
                    var path=binding.effectivePath;
                    if(string.IsNullOrEmpty(path)||!path.EndsWith(suffix,StringComparison.OrdinalIgnoreCase))continue;
                    head|=path.StartsWith("<XRHMD>/",StringComparison.OrdinalIgnoreCase)||path.StartsWith("<HandheldARInputDevice>/",StringComparison.OrdinalIgnoreCase);
                    gaze|=path.StartsWith("<EyeGaze>/",StringComparison.OrdinalIgnoreCase);
                }
                return gaze?(head?"gazeOrHead":"gaze"):head?"head":null;
            }
            string Read(InputAction action,string suffix){
                if(action==null)return null;
                foreach(var binding in action.bindings){
                    var path=binding.effectivePath;
                    if(string.IsNullOrEmpty(path)||!path.EndsWith(suffix,StringComparison.OrdinalIgnoreCase))continue;
                    int hand=path.IndexOf("{LeftHand}",StringComparison.OrdinalIgnoreCase)>=0?1:
                        path.IndexOf("{RightHand}",StringComparison.OrdinalIgnoreCase)>=0?2:0;
                    if(hand==0||side!=0&&side!=hand)continue;
                    string control=path.Substring(path.LastIndexOf('/')+1).ToLowerInvariant();
                    string kind=control.Substring(0,control.Length-suffix.Length);
                    if(kind=="device"||kind=="pointer")kind=path.Contains("MetaAimHand")||kind=="pointer"?"aim":"grip";
                    if(kind!="poke"&&kind!="aim"&&kind!="pinch"&&kind!="wrist"&&kind!="grip")continue;
                    side=hand;
                    return kind;
                }
                return null;
            }
            var position=trackingType==1?null:Read(driver.positionInput.action,"position");
            var rotation=trackingType==2?null:Read(driver.rotationInput.action,"rotation");
            if(side==0){
                position=trackingType==1?null:Viewer(driver.positionInput.action,"position");
                rotation=trackingType==2?null:Viewer(driver.rotationInput.action,"rotation");
                if(position!=null||rotation!=null)side=-1;
            }
            if(position==null&&trackingType!=1||rotation==null&&trackingType!=2)return false;
            Rig(scene);
            node["poseDriver"]=new JObject{{"type",TypeKey(c.GetType())},{"enabled",driver.enabled},{"source",side},
                {"position",position},{"rotation",rotation}};
            return true;
        }

        void Group(XRInteractionGroup group,JObject node,SceneCompiler scene,string path)
        {
            Rig(scene);
            if(scene.Standalone&&scene.scripts.types["$xrGroup"]==null)
                scene.scripts.types["$xrGroup"]=GroupCallbacks(scene.scripts);
            var list=new JArray();
            int Member(UnityEngine.Object value)=>value is Component c?scene.Id(c.transform):0;
            foreach(var member in group.startingGroupMembers){
                var id=Member(member);
                if(id==0||!(member is XRBaseInteractor||member is XRInteractionGroup)||!members.Add((Component)member)){
                    scene.Report.Warn("PS430",path,"Use a unique exported interactor or nested group for each starting member.");
                    continue;
                }
                list.Add(new JArray(id,member is XRInteractionGroup));
            }
            var overrides=new JArray();
            using var serialized=new SerializedObject(group);
            var map=serialized.FindProperty("m_StartingInteractionOverridesMap");
            for(int i=0;i<(map?.arraySize??0);i++){
                var entry=map.GetArrayElementAtIndex(i);
                int source=Member(entry.FindPropertyRelative("groupMember").objectReferenceValue);
                var items=entry.FindPropertyRelative("overrideGroupMembers");
                for(int j=0;j<items.arraySize;j++){
                    int target=Member(items.GetArrayElementAtIndex(j).objectReferenceValue);
                    if(target!=0&&source!=0)overrides.Add(new JArray(source,target));
                }
            }
            node["interactionGroup"]=new JObject{{"type",TypeKey(group.GetType())},{"enabled",group.enabled},
                {"manager",scene.Id(group.interactionManager?group.interactionManager.transform:null)},
                {"members",list},{"overrides",overrides},{"groupName",group.groupName}};
        }

        static void Casters(NearFarInteractor n,JObject settings,SceneCompiler scene,string path)
        {
            Rig(scene);
            settings["nearFar"]=true;
            settings["nearOrder"]=(int)n.nearCasterSortingStrategy;
            settings["sortAfter"]=n.sortNearTargetsAfterTargetFilter;
            if(n.interactionAttachController is Component attach)settings["attachController"]=scene.Id(attach.transform);
            settings["near"]=n.enableNearCasting;
            settings["far"]=n.enableFarCasting;
            settings["ui"]=n.enableUIInteraction;
            settings["poke"]=false;
            settings["forceGrab"]=(int)n.farAttachMode==0;
            settings["blockUI"]=n.blockUIOnInteractableSelection;
            if(n.nearInteractionCaster is SphereInteractionCaster sphere&&sphere){
                settings["nearMask"]=sphere.physicsLayerMask.value;
                settings["nearTriggers"]=(int)sphere.physicsTriggerInteraction;
                settings["radius"]=sphere.castRadius;
                settings["nearCaster"]=scene.Id(sphere.transform);
            }else if(!scene.Standalone&&n.enableNearCasting){
                settings["near"]=false;
                scene.Report.Warn("PS431",path,"Assign a Sphere Interaction Caster. Near casts disabled for this interactor.");
            }
            if(n.farInteractionCaster is CurveInteractionCaster curve&&curve){
                settings["mask"]=curve.raycastMask.value;
                settings["triggers"]=(int)curve.raycastTriggerInteraction;
                settings["snapVolumes"]=(int)curve.raycastSnapVolumeInteraction;
                settings["distance"]=curve.castDistance;
                settings["cast"]=(int)curve.hitDetectionType;
                settings["sphereRadius"]=curve.sphereCastRadius;
                settings["coneAngle"]=curve.coneCastAngle;
                settings["farCaster"]=scene.Id(curve.transform);
            }else if(!scene.Standalone&&n.enableFarCasting){
                settings["far"]=false;
                scene.Report.Warn("PS431",path,"Assign a Curve Interaction Caster. Far casts disabled for this interactor.");
            }
        }

        static JObject Profile(LineProperties properties,SceneCompiler scene,string path)
        {
            var value=new JObject();
            if(properties==null)return value;
            if(scene.Standalone&&properties.reticleOverride)
                value["reticle"]=scene.Reference(properties.reticleOverride,path+".reticleOverride");
            if(properties.adjustGradient&&properties.gradient!=null){
                value["colors"]=new JArray(Enumerable.Range(0,9).Select(i=>V(properties.gradient.Evaluate(i/8f))));
            }
            if(properties.adjustWidth)value["widths"]=new JArray(properties.startWidth,properties.endWidth);
            return value;
        }

        // Keep XRI's screen drivers as ordinary managed components. The
        // gesture loader, device and state layout are conditionally built by
        // the package when AR Foundation is present. Resolve them from the
        // installed assembly without adding an AR dependency to XR projects.
        static bool CaptureScreenDriver(Component component,JObject node,SceneCompiler scene,string path)
        {
            if(!scene.Standalone||component is not MonoBehaviour script)return false;
            var toolkit=typeof(XRRayInteractor).Assembly;
            var driver=component.GetType();
            while(driver!=null&&driver.Assembly!=toolkit)driver=driver.BaseType;
            if(driver==null||
                (driver.Namespace!="UnityEngine.XR.Interaction.Toolkit.AR.Inputs"&&
                driver.FullName!="UnityEngine.XR.Interaction.Toolkit.Filtering.TouchscreenHoverFilter"))return false;
            const string root="UnityEngine.XR.Interaction.Toolkit.";
            Type Find(string key)=>toolkit.GetType(root+key,false);
            var c=scene.scripts;
            Rig(scene);
            c.IncludeImplementation(driver,Find("Utilities.DisplayUtility"),Find("Inputs.Readers.XRInputReaderUtility"));
            c.IncludePackageData(Find("Utilities.DisplayUtility"));
            c.IncludeProviderStartup(Find("Utilities.DisplayUtility"));
            if(driver.Name=="TouchscreenHoverFilter")c.RequireCallbacks(Find("Filtering.IXRHoverFilter"));
            if(driver.Name=="TouchscreenGestureInputLoader"){
                var controller=Find("AR.Inputs.TouchscreenGestureInputController");
                if(controller!=null){
                    var loader=Find("AR.Inputs.TouchscreenGestureInputLayoutLoader");
                    c.IncludeImplementation(controller,Find("AR.Inputs.TouchscreenGestureInputControllerState"),
                        Find("AR.GestureTouchesUtility"),Find("AR.CommonTouch"),loader);
                    // Preserve closed recognizer bases and dispatch their own
                    // gesture lifecycle through the Input System update queue.
                    foreach(var name in new[]{"Tap","Drag","Pinch","Twist","TwoFingerDrag"}){
                        var gesture=Find("AR."+name+"Gesture");
                        var recognizer=Find("AR."+name+"GestureRecognizer");
                        c.IncludeImplementation(gesture,gesture.BaseType,recognizer,recognizer.BaseType);
                    }
                    c.IncludePackageData(Find("AR.GestureTouchesUtility"));
                    c.IncludeProviderStartup(Find("AR.GestureTouchesUtility"));
                    c.IncludeProviderStartup(loader);
                }
            }
            scene.CaptureScript(script,typeof(MonoBehaviour),node,path);
            return true;
        }

        bool CaptureRig(Component component,JObject node,SceneCompiler scene,string path)
        {
            if(CaptureScreenDriver(component,node,scene,path))return true;
            if(CaptureSimulation(component,node,scene,path)||CaptureFollow(component,node,scene,path))return true;
            if(component is XRGazeAssistance gaze){
                Rig(scene);
                if(scene.Standalone)ConfigureAim(scene.scripts);
                var pairs=new JArray();
                foreach(var item in gaze.rayInteractors){
                    if(item?.interactor is Component target&&target&&scene.Id(target.transform)!=0)
                        pairs.Add(new JArray(scene.Id(target.transform),item.teleportRay));
                }
                node["gazeAssistance"]=new JObject{{"type",TypeKey(gaze.GetType())},{"enabled",gaze.enabled},
                    {"gaze",scene.Id(gaze.gazeInteractor?gaze.gazeInteractor.transform:null)},
                    {"rays",pairs},{"angle",gaze.fallbackDivergence},{"hide",gaze.hideCursorWithNoActiveRays},
                    {"angleLimit",gaze.aimAssistRequiredAngle},{"speed",gaze.aimAssistRequiredSpeed},
                    {"percent",gaze.aimAssistPercent},{"maxSpeed",gaze.aimAssistMaxSpeedPercent}};
                if(!gaze.gazeInteractor||pairs.Count==0)
                    scene.Report.Warn("PS438",path,"Assign a Gaze Interactor and at least one ray for gaze fallback.");
                return true;
            }
            if(component is InteractionAttachController controller){
                Rig(scene);
                if(scene.Standalone){
                    scene.CaptureScript(controller,typeof(MonoBehaviour),node,path);
                    return true;
                }
                var data=new JObject{{"type",TypeKey(controller.GetType())},{"enabled",controller.enabled},
                    {"transformToFollow",scene.Reference(controller.transformToFollow,path)},
                    {"useManipulationInput",controller.useManipulationInput},
                    {"manipulationXAxisMode",(int)controller.manipulationXAxisMode},
                    {"manipulationYAxisMode",(int)controller.manipulationYAxisMode},
                    {"combineManipulationAxes",controller.combineManipulationAxes},
                    {"manipulationTranslateSpeed",controller.manipulationTranslateSpeed},
                    {"manipulationRotateSpeed",controller.manipulationRotateSpeed},
                    {"manipulationRotateReferenceFrame",scene.Reference(controller.manipulationRotateReferenceFrame,path)}};
                node["attachController"]=data;
                return true;
            }
            if(component is XRInteractionGroup group){Group(group,node,scene,path);return true;}
            if(component is XRInputModalityManager modality){
                Rig(scene);
                if(scene.Standalone){
                    scene.CaptureScript(modality,typeof(MonoBehaviour),node,path);
                    // An empty hand slot normally deactivates the only usable
                    // interaction tree when a controller-only project sees
                    // tracked hands. Adapt each side independently. Decorative
                    // controller models and dedicated hand rigs stay intact.
                    bool Reuse(GameObject hand,GameObject controller) =>
                        !hand&&controller&&controller!=modality.gameObject&&
                        controller.GetComponentsInChildren<XRBaseInteractor>(true).Any(i=>i&&i is not XRSocketInteractor);
                    int sides=(Reuse(modality.leftHand,modality.leftController)?1:0)|
                              (Reuse(modality.rightHand,modality.rightController)?2:0);
                    if(sides!=0){
                        node["controllerHands"]=sides;
                        scene.Report.Warn("PS488",path,"The Lens uses the "+
                            (sides==3?"left and right":sides==1?"left":"right")+
                            " controller interaction rig as the hand rig. Assign a hand root in XR Input Modality Manager to keep separate rigs.");
                    }
                    return true;
                }
                int Root(GameObject target)=>target?scene.Id(target.transform):0;
                node["modality"]=new JObject{{"type",TypeKey(modality.GetType())},{"enabled",modality.enabled},
                    {"hands",new JArray(Root(modality.leftHand),Root(modality.rightHand))},
                    {"controllers",new JArray(Root(modality.leftController),Root(modality.rightController))},
                    {"events",Signals(scene,path,modality,("trackedHandModeStarted",modality.trackedHandModeStarted),
                        ("trackedHandModeEnded",modality.trackedHandModeEnded))}};
                return true;
            }
            if(component is InteractionCasterBase caster){
                Rig(scene);
                if(scene.Standalone)scene.CaptureScript(caster,typeof(MonoBehaviour),node,path);
                string key=caster is ICurveInteractionCaster?"curveCaster":"sphereCaster";
                node[key]=new JObject{{"type",TypeKey(caster.GetType())},{"enabled",caster.enabled},
                    {"managed",scene.Standalone}};
                return true;
            }
            if(scene.Standalone&&(component is XRInteractorLineVisual||component is CurveVisualController||
                component is XRInteractorReticleVisual||component is XRTintInteractableVisual)){
                Rig(scene);
                // The installed visual behaviours consume the same interactor
                // state and events as the game, including before-render line
                // updates, custom reticles and material property blocks.
                scene.CaptureScript((MonoBehaviour)component,typeof(MonoBehaviour),node,path);
                return true;
            }
            if(component is XRInteractorReticleVisual reticle){
                Rig(scene);
                node["reticleVisual"]=new JObject{
                    {"type",TypeKey(reticle.GetType())},{"enabled",reticle.enabled},
                    {"maxRaycastDistance",reticle.maxRaycastDistance},{"raycastMask",reticle.raycastMask.value},
                    {"reticlePrefab",scene.Reference(reticle.reticlePrefab,path+".reticlePrefab")},
                    {"prefabScalingFactor",reticle.prefabScalingFactor},{"undoDistanceScaling",reticle.undoDistanceScaling},
                    {"alignPrefabWithSurfaceNormal",reticle.alignPrefabWithSurfaceNormal},
                    {"endpointSmoothingTime",reticle.endpointSmoothingTime},
                    {"drawWhileSelecting",reticle.drawWhileSelecting},{"drawOnNoHit",reticle.drawOnNoHit}};
                return true;
            }
            if(component is CurveVisualController visual&&visual.lineRenderer&&
                visual.curveInteractionDataProvider is XRBaseInteractor interactor){
                Rig(scene);
                var props=new JObject{{"type",TypeKey(visual.GetType())},{"enabled",visual.enabled},
                    {"line",scene.Id(visual.lineRenderer.transform)},{"pointer",scene.Id(interactor.transform)},
                    {"length",visual.maxVisualCurveDistance},{"rest",visual.restingVisualLineLength},
                    {"extend",visual.extendLineToEmptyHit},{"start",visual.curveStartOffset},{"end",visual.curveEndOffset}};
                if(scene.Standalone&&visual.defaultReticle)
                    props["defaultCursor"]=scene.Reference(visual.defaultReticle,path+".defaultReticle");
                if(visual.customizeLinePropertiesForState){
                    props["idle"]=Profile(visual.noValidHitProperties,scene,path);
                    props["hover"]=Profile(visual.hoverHitProperties,scene,path);
                    props["select"]=Profile(visual.selectHitProperties,scene,path);
                    props["ui"]=Profile(visual.uiHitProperties,scene,path);
                    props["press"]=Profile(visual.uiPressHitProperties,scene,path);
                }
                node["interactorVisual"]=props;
                return true;
            }
            if(component is XRInteractorLineVisual ray&&ray.TryGetComponent<LineRenderer>(out var line)&&ray.TryGetComponent<XRRayInteractor>(out var provider)){
                Rig(scene);
                JObject State(Gradient gradient){
                    var data=new JObject{{"widths",new JArray(ray.lineWidth,ray.lineWidth)}};
                    if(ray.setLineColorGradient&&gradient!=null)
                        data["colors"]=new JArray(Enumerable.Range(0,9).Select(i=>V(gradient.Evaluate(i/8f))));
                    return data;
                }
                var valid=State(ray.validColorGradient);
                node["interactorVisual"]=new JObject{{"type",TypeKey(ray.GetType())},{"enabled",ray.enabled},
                    {"line",scene.Id(line.transform)},{"pointer",scene.Id(provider.transform)},
                    {"defaultCursor",scene.Standalone?scene.Reference(ray.reticle,path+".reticle"):null},
                    {"blockedCursor",scene.Standalone?scene.Reference(ray.blockedReticle,path+".blockedReticle"):null},
                    {"length",ray.overrideInteractorLineLength?ray.lineLength:provider.maxRaycastDistance},
                    {"extend",true},{"idle",State(ray.invalidColorGradient)},{"hover",valid},{"select",valid},
                    {"ui",valid},{"press",valid}};
                return true;
            }
            return false;
        }
    }
}
