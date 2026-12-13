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
    internal sealed partial class XriCompiler : ISceneAdapter, IAssetAdapter, ISceneFinalizer
    {
        static JObject Xr(SceneCompiler scene)
        {
            if(scene.data["xr"]==null)scene.data["xr"]=new JObject{{"hands",true}};
            return (JObject)scene.data["xr"];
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
        static void Interactable(XRBaseInteractable x,JObject node,SceneCompiler scene,string path)
        {
            bool grab=x is XRGrabInteractable;
            var ids=new HashSet<int>();
            IEnumerable<Collider> colliders=x.colliders.Count>0?x.colliders:x.GetComponentsInChildren<Collider>(true).Where(c=>c.GetComponentInParent<XRBaseInteractable>(true)==x);
            foreach(var collider in colliders)
                if(collider&&scene.Id(collider.transform)!=0)ids.Add(scene.Id(collider.transform));
            if(ids.Count==0)scene.Report.Warn("PS402",path,"No exported 3D collider on this XRI target.");
            var value=new JObject{
                {"type",TypeKey(x.GetType())},{"enabled",x.enabled},{"grab",grab},{"layers",x.interactionLayers.value},
                {"multiple",x.selectMode==InteractableSelectMode.Multiple},{"colliders",new JArray(ids.OrderBy(i=>i))},
                {"events",Signals(scene,path,x,("hoverEntered",x.hoverEntered),("hoverExited",x.hoverExited),("selectEntered",x.selectEntered),
                    ("selectExited",x.selectExited),("firstHoverEntered",x.firstHoverEntered),("lastHoverExited",x.lastHoverExited),
                    ("firstSelectEntered",x.firstSelectEntered),("lastSelectExited",x.lastSelectExited),("activated",x.activated),("deactivated",x.deactivated))}
            };
            if(x is ClimbInteractable climb)CaptureClimb(climb,value,scene,path);
            else if(!grab&&!(x is XRSimpleInteractable)&&!CaptureTeleport(x as BaseTeleportationInteractable,value,scene,path))
                scene.Report.Warn("PS401",path,x.GetType().Name+" maps to a simple interactable. Custom interaction logic requires Unity.");
            var filter=x.GetComponentsInChildren<XRPokeFilter>(true).FirstOrDefault(p=>p.enabled&&
                (p.pokeInteractable?p.pokeInteractable==x:p.GetComponentInParent<XRBaseInteractable>(true)==x));
            if(filter){
                var data=filter.pokeConfiguration?.Value;
                value["filterId"]=scene.Id(filter.transform);
                if(data==null||!filter.pokeCollider)scene.Report.Warn("PS427",path,"Assign the XR Poke Filter collider and threshold data before exporting.");
                else value["pokeFilter"]=new JObject{
                    {"collider",scene.Id(filter.pokeCollider.transform)},{"attach",scene.Id(x.GetAttachTransform(null))},
                    {"direction",(int)data.pokeDirection},{"offset",data.interactionDepthOffset},
                    {"angle",data.enablePokeAngleThreshold?data.pokeAngleThreshold:180f}};
            }
            if(x is XRGrabInteractable g)
            {
                var general=g.startingMultipleGrabTransformers?.OfType<XRGeneralGrabTransformer>().FirstOrDefault()??x.GetComponent<XRGeneralGrabTransformer>();
                JArray Custom(IEnumerable<IXRGrabTransformer> items)=>new JArray(
                    (items??Enumerable.Empty<IXRGrabTransformer>()).OfType<XRBaseGrabTransformer>()
                    .Where(item=>item&&item.GetType().Assembly!=typeof(XRBaseGrabTransformer).Assembly)
                    .Select(item=>scene.Reference(item,path)));
                var single=Custom(g.startingSingleGrabTransformers);
                var multiple=Custom(g.startingMultipleGrabTransformers);
                if(single.Count+multiple.Count==0)single=Custom(g.GetComponents<XRBaseGrabTransformer>());
                if(single.Count>0)value["single"]=single;
                if(multiple.Count>0)value["multi"]=multiple;
                value["position"]=g.trackPosition;value["rotation"]=g.trackRotation;
                if(single.Count+multiple.Count>0)value["trackScale"]=g.trackScale;
                value["scale"]=g.trackScale&&general&&general.allowTwoHandedScaling;
                value["dynamic"]=g.useDynamicAttach;value["attach"]=scene.Id(g.attachTransform);
                value["throw"]=g.throwOnDetach;value["velocityScale"]=g.throwVelocityScale;
                value["forceGravity"]=g.forceGravityOnDetach;value["farAttach"]=(int)g.farAttachMode;
                if(general){
                    value["threshold"]=general.thresholdMoveRatioForScale;value["multiplier"]=general.scaleMultiplier;
                    if(general.clampScaling){value["minScale"]=general.minimumScaleRatio;value["maxScale"]=general.maximumScaleRatio;}
                }
                if(g.movementType!=XRBaseInteractable.MovementType.Instantaneous||g.smoothPosition||g.smoothRotation||g.smoothScale)
                    scene.Report.Warn("PS403",path,"Standalone grabs follow the attach pose immediately. Unity handles smoothing and velocity tracking in Play to Lens.");
            }
            node["interactable"]=value;
        }
        static void Interactor(XRBaseInteractor interactor,JObject node,SceneCompiler scene,string path)
        {
            var settings=new JObject{{"type",TypeKey(interactor.GetType())},{"layers",interactor.interactionLayers.value},
                {"enabled",interactor.enabled},{"hover",interactor.allowHover},{"select",interactor.allowSelect},
                {"attach",scene.Id(interactor.attachTransform)},{"events",Signals(scene,path,interactor,
                    ("selectEntered",interactor.selectEntered),("selectExited",interactor.selectExited),
                    ("hoverEntered",interactor.hoverEntered),("hoverExited",interactor.hoverExited))}};
            if(interactor is XRSocketInteractor socket)
            {
                settings["socket"]=true;settings["active"]=socket.socketActive;
                settings["radius"]=socket.socketSnappingRadius;settings["delay"]=socket.recycleDelayTime;
                if(!interactor.TryGetComponent<Collider>(out _))
                    scene.Report.Warn("PS404",path,"Use a sphere or box trigger on the socket for a bounded snap region.");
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
                if(interactor is XRBaseInputInteractor input)settings["hoverActivate"]=input.allowHoveredActivate;
                if(interactor is NearFarInteractor nearFar){
                    Casters(nearFar,settings,scene,path);
                    HoverEvents(nearFar.uiHoverEntered,nearFar.uiHoverExited);
                }
                if(interactor is XRDirectInteractor direct){
                    settings["ui"]=false;
                    settings["mask"]=direct.physicsLayerMask.value;
                    settings["nearTriggers"]=(int)direct.physicsTriggerInteraction;
                    if(direct.TryGetComponent<SphereCollider>(out var trigger)){
                        var scale=trigger.transform.lossyScale;
                        settings["radius"]=trigger.radius*Mathf.Max(Mathf.Abs(scale.x),Mathf.Abs(scale.y),Mathf.Abs(scale.z));
                    }
                }
                if(interactor is XRRayInteractor ray){
                    if((int)ray.hitDetectionType!=0)Rig(scene);
                    settings["cast"]=(int)ray.hitDetectionType;
                    settings["manipulate"]=ray.manipulateAttachTransform;
                    settings["rotateReferenceFrame"]=scene.Id(ray.rotateReferenceFrame);
                    settings["sphereRadius"]=ray.sphereCastRadius;
                    settings["coneAngle"]=ray.coneCastAngle;
                    settings["triggers"]=(int)ray.raycastTriggerInteraction;
                    settings["forceGrab"]=ray.useForceGrab;
                    settings["blockUI"]=ray.blockUIOnInteractableSelection;
                    settings["distance"]=ray.maxRaycastDistance;settings["mask"]=ray.raycastMask.value;
                    settings["ui"]=ray.enableUIInteraction;
                    HoverEvents(ray.uiHoverEntered,ray.uiHoverExited);
                }
                if(interactor is XRPokeInteractor poke){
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
                else scene.Report.Warn("PS405",path,interactor.GetType().Name+" uses SPECS hand or touch input and straight-line targeting. Check Handedness. Use SpecsInteractor for matching editor behavior.");
            }
            node["interactor"]=settings;
        }

        public bool Capture(Component component,JObject node,SceneCompiler scene,string path)
        {
            if(scene.Live&&CaptureLiveVisual(component,node,scene))return true;
            if(CaptureAffordance(component,node,scene,path))return true;
            if(CaptureLocomotion(component,node,scene,path))return true;
            if(CaptureHands(component,node,scene,path)||CaptureRig(component,node,scene,path))return true;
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
                return true;
            }
            if(component is TrackedDeviceGraphicRaycaster caster)
            {
                Xr(scene);node["trackedRaycaster"]=caster.enabled;
                node["checkOcclusion"]=caster.checkFor3DOcclusion;
                return true;
            }
            if(component is XRUIInputModule module){
                Xr(scene)["uiInput"]=module.enabled&&module.enableXRInput;return true;
            }
            if(component is XRPokeFilter filter){
                Xr(scene);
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
            if(component is XRInteractionManager)
            {
                Xr(scene);node["manager"]=true;return true;
            }
            if(component is XRBaseInteractable interactable)
            {
                Xr(scene);Interactable(interactable,node,scene,path);return true;
            }
            if(component is XRBaseInteractor interactor)
            {
                Xr(scene);Interactor(interactor,node,scene,path);return true;
            }
            if(component is XRGeneralGrabTransformer)return true;
            if(component is XRBaseGrabTransformer transformer&&component.GetType().Assembly!=typeof(XRBaseGrabTransformer).Assembly){
                scene.CaptureScript(transformer,typeof(XRBaseGrabTransformer),node,path,
                    "OnLink","OnGrab","OnGrabCountChanged","Process","OnUnlink","get_canProcess");
                return true;
            }
            var type=component.GetType();
            // Content samples frequently live inside UnityEngine.XR.* namespaces.
            // Only skip actual toolkit implementation components. User code must
            // pass through the normal C# compiler and its diagnostics.
            var assembly=type.Assembly.GetName().Name;
            if(assembly=="Unity.XR.Interaction.Toolkit"||assembly=="Unity.XR.Hands"||
               assembly=="Unity.XR.CoreUtils"||assembly=="Unity.InputSystem"||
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
