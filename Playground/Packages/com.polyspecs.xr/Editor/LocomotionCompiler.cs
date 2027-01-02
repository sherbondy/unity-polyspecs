using System.Linq;
using Newtonsoft.Json.Linq;
using PolySpecs.Editor;
using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit.Inputs;
using UnityEngine.XR.Management;
using UnityEngine.XR.Interaction.Toolkit.Locomotion;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Teleportation;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Movement;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Turning;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Climbing;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Gravity;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Comfort;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Jump;
using static PolySpecs.Editor.Format;

namespace PolySpecs.XR.Editor
{
    internal sealed partial class XriCompiler : IPlayerLibrary
    {
        static void Locomotion(SceneCompiler scene)
        {
            Xr(scene);
            if(scene.Standalone)scene.data["locomotion"]=true;
        }
        // Keep XRI's execution order, state machine, queues, body constraints,
        // event arguments and user overrides in one managed object graph. The
        // engine supplies inputs, transforms and CharacterController.Move.
        public void Configure(SceneCompiler scene)
        {
            var scripts=scene.scripts;
            ConfigureHandValues(scripts);
            ConfigureSimulation(scripts);
            ConfigureManagers(scene);
            ConfigureCasters(scripts);
            ConfigurePoke(scripts);
            ConfigureRays(scripts);
            ConfigureUI(scripts);
            ConfigureAttachment(scripts);
            scripts.IncludeImplementation(typeof(UnityEngine.XR.Interaction.Toolkit.Interactors.XRDirectInteractor));
            scripts.IncludeImplementation(typeof(UnityEngine.XR.Interaction.Toolkit.Interactables.XRGrabInteractable));
            scripts.IncludeRecordConstructor(typeof(UnityEngine.XR.Interaction.Toolkit.Transformers.DropEventArgs));
            scripts.IncludeProviderMethods(typeof(Unity.XR.CoreUtils.TransformExtensions),"InverseTransformPose");
            // The input manager observes both Input System and XR devices.
            // Keep the installed version's per-hand selection rules, event
            // ordering and controller monitoring in one managed instance.
            scripts.IncludePackageData(typeof(XRInputModalityManager));
            scripts.IncludeImplementation(typeof(XRInputModalityManager),
                typeof(XRInputTrackingAggregator),typeof(XRGeneralSettings));
            // Lens supplies tracking directly, without preloading the desktop
            // player's XRGeneralSettings asset or starting its native loaders.
            // Retain the package's real Instance and InitManagerOnStart reads.
            scripts.UseHostStartup(typeof(XRGeneralSettings));
            scripts.IncludePackageData(typeof(XRMovableBody));
            scripts.IncludePackageData(typeof(ClimbSettings));
            scripts.IncludePackageData(typeof(GravityProvider));
            scripts.IncludePackageData(typeof(Unity.XR.CoreUtils.Datums.Datum<ClimbSettings>));
            // Static helpers are also called from user scripts in scenes
            // without any grab, socket or locomotion components. Retain the
            // package's managed IL for both UnityEngine and Mathematics overloads.
            var math = typeof(UnityEngine.XR.Interaction.Toolkit.Utilities.BurstMathUtility);
            scripts.IncludePackageData(math);
            scripts.IncludeImplementation(math);
            scripts.IncludeImplementation(typeof(XRBodyTransformer),typeof(LocomotionMediator),
                typeof(LocomotionProvider),typeof(LocomotionStateExtensions),typeof(TeleportationProvider),
                typeof(ContinuousMoveProvider),typeof(ConstrainedMoveProvider),typeof(GrabMoveProvider),
                typeof(TwoHandedGrabMoveProvider),typeof(ContinuousTurnProvider),typeof(SnapTurnProvider),
                typeof(GravityProvider),typeof(JumpProvider),typeof(ClimbProvider),
                typeof(UnderCameraBodyPositionEvaluator),typeof(ScriptableConstrainedBodyManipulator),
                typeof(CharacterControllerBodyManipulator),typeof(ClimbSettingsDatum),typeof(ClimbSettingsDatum).BaseType);
            scripts.ComponentRegistered+=(type,hooks)=>{
                if(!typeof(LocomotionProvider).IsAssignableFrom(type))return;
                Locomotion(scene);
                // Only retain calls that can cross from native interactions
                // into a provider. Everything else is ordinary player IL.
                var record=new JObject{{"state",scripts.ManagedGetter(type,nameof(LocomotionProvider.locomotionState))}};
                int Callback(string name,params System.Type[] args)=>scripts.RegisterCallback(type.GetMethod(name,args));
                if(typeof(TeleportationProvider).IsAssignableFrom(type)){
                    record["role"]="teleport";
                    record["queue"]=Callback(nameof(TeleportationProvider.QueueTeleportRequest),typeof(TeleportRequest));
                }else if(typeof(ClimbProvider).IsAssignableFrom(type)){
                    record["role"]="climb";
                    var interactor=typeof(UnityEngine.XR.Interaction.Toolkit.Interactors.IXRSelectInteractor);
                    record["start"]=Callback(nameof(ClimbProvider.StartClimbGrab),typeof(ClimbInteractable),interactor);
                    record["finish"]=Callback(nameof(ClimbProvider.FinishClimbGrab),interactor);
                    record["anchor"]=scripts.ManagedGetter(type,nameof(ClimbProvider.climbAnchorInteractable));
                }
                hooks["$provider"]=record;
            };
        }

        static void CaptureClimb(ClimbInteractable climb,JObject value,SceneCompiler scene,string path)
        {
            Locomotion(scene);
            if(!scene.Standalone)return;
            value["climb"]=new JObject{
                {"climbProvider",scene.Reference(climb.climbProvider,path)},
                {"climbAssistanceTeleportVolume",scene.Reference(climb.climbAssistanceTeleportVolume,path)},
                {"climbTransform",scene.Reference(climb.climbTransform,path)},
                {"climbSettingsOverride",Settings(scene,climb.climbSettingsOverride,path+".climbSettingsOverride")?["value"]},
                {"filterInteractionByDistance",climb.filterInteractionByDistance},
                {"maxInteractionDistance",climb.maxInteractionDistance}
            };
        }
        public bool Replaces(MeshRenderer renderer)
        {
            if(!renderer.TryGetComponent<TunnelingVignetteController>(out _))return false;
            var materials=renderer.sharedMaterials;
            return materials.Length==1&&materials[0]&&materials[0].shader&&materials[0].shader.name=="VR/TunnelingVignette";
        }

        static JObject Parameters(VignetteParameters v)=>v==null?null:new JObject{
            {"$type",TypeKey(typeof(VignetteParameters))},
            {"apertureSize",v.apertureSize},{"featheringEffect",v.featheringEffect},
            {"easeInTime",v.easeInTime},{"easeOutDelayTime",v.easeOutDelayTime},{"easeOutTime",v.easeOutTime},
            {"easeInTimeLock",v.easeInTimeLock},{"apertureVerticalPosition",v.apertureVerticalPosition},
            {"vignetteColor",new JObject{{"$c",V(v.vignetteColor)}}},
            {"vignetteColorBlend",new JObject{{"$c",V(v.vignetteColorBlend)}}}
        };

        public JToken CaptureSettings(object value,SceneCompiler scene,string path)
        {
            if(value is VignetteParameters v)return Parameters(v);
            if(value is LocomotionVignetteProvider source)return new JObject{
                {"$type",TypeKey(typeof(LocomotionVignetteProvider))},
                {"locomotionProvider",scene.Reference(source.locomotionProvider,path)},
                {"enabled",source.enabled},{"overrideDefaultParameters",source.overrideDefaultParameters},
                {"overrideParameters",Parameters(source.overrideParameters)}
            };
            return null;
        }

        static JArray CurrentVignette(TunnelingVignetteController controller)
        {
            if(!controller||!controller.isActiveAndEnabled)return new JArray(false);
            var p=controller.currentParameters;
            if(p==null||p.apertureSize>=1)return new JArray(false);
            return new JArray(true,p.apertureSize,p.featheringEffect,p.apertureVerticalPosition,
                V(p.vignetteColor),V(p.vignetteColorBlend));
        }

        bool CaptureLocomotion(Component c,JObject node,SceneCompiler scene,string path)
        {
            if(c is TunnelingVignetteController mask)
            {
                node["visible"]=false;
                if(!scene.Standalone&&!scene.Live)return true;
                scene.data["comfort"]=true;
                var type=TypeKey(typeof(TunnelingVignetteController));
                if(scene.Live){
                    scene.liveCarriers.Add(scene.Id(mask.transform));
                    scene.liveOptions[scene.Id(mask.transform)]=()=>CurrentVignette(mask);
                    node["vignette"]=new JObject{{"type",type},{"live",CurrentVignette(mask)}};
                    return true;
                }
                Locomotion(scene);
                var inputs=new JArray();
                if(mask.locomotionVignetteProviders!=null)
                    foreach(var source in mask.locomotionVignetteProviders)inputs.Add(CaptureSettings(source,scene,path));
                node["vignette"]=new JObject{{"type",type},{"enabled",mask.enabled},
                    {"defaults",Parameters(mask.defaultParameters)},{"inputs",inputs}};
                return true;
            }
            if(!(c is LocomotionProvider)&&!(c is LocomotionMediator)&&!(c is XRBodyTransformer))return false;
            Locomotion(scene);
            if(!scene.Standalone)return true;
            scene.CaptureScript((MonoBehaviour)c,typeof(MonoBehaviour),node,path);
            return true;
        }
        static bool CaptureTeleport(BaseTeleportationInteractable target,JObject value,SceneCompiler scene,string path)
        {
            if(!target)return false;
            Locomotion(scene);
            if(!scene.Standalone)return true;
            var spec=new JObject{
                {"teleportationProvider",scene.Reference(target.teleportationProvider,path)},
                {"matchOrientation",(int)target.matchOrientation},{"teleportTrigger",(int)target.teleportTrigger},
                {"matchDirectionalInput",target.matchDirectionalInput},
                {"filterSelectionByHitNormal",target.filterSelectionByHitNormal},
                {"upNormalToleranceDegrees",target.upNormalToleranceDegrees}
            };
            if(target is TeleportationAnchor anchor){
                spec["teleportAnchorTransform"]=scene.Reference(anchor.teleportAnchorTransform,path);
                if(!anchor.teleportAnchorTransform)scene.Report.Warn("PS432",path,"Teleportation Anchor has no destination Transform.");
            }else if(target is TeleportationMultiAnchorVolume volume){
                spec["anchorTransforms"]=new JArray(volume.anchorTransforms.Select(t=>t?scene.Reference(t,path):null));
                if(scene.Standalone){
                    // Resolve both built-in and game-defined policies through
                    // the real player interface. Both operate on the live list.
                    scene.scripts.IncludeImplementation(typeof(FurthestTeleportationAnchorFilter),
                        typeof(GazeTeleportationAnchorFilter),
                        typeof(UnityEngine.XR.Interaction.Toolkit.Utilities.LocomotionUtility),
                        typeof(UnityEngine.XR.Interaction.Toolkit.Utilities.BurstMathUtility));
                    spec["profile"]=Settings(scene,volume.destinationEvaluationSettings,path+".destinationEvaluationSettings",
                        "enableDestinationEvaluationDelay","destinationEvaluationDelayTime","pollForDestinationChange",
                        "destinationPollFrequency","destinationEvaluationFilter");
                    // XRI supplies one shared fallback object after Awake.
                    // Authoring a scene does not guarantee Awake has run.
                    var fallback=scene.data["teleportDefault"];
                    if(fallback==null){
                        var asset=ScriptableObject.CreateInstance<FurthestTeleportationAnchorFilter>();
                        try{
                            asset.name=nameof(FurthestTeleportationAnchorFilter);
                            scene.data["teleportDefault"]=fallback=scene.Reference(asset,path+".defaultFilter");
                        }finally{Object.DestroyImmediate(asset);}
                    }
                    spec["defaultFilter"]=fallback.DeepClone();
                }
            }else if(!(target is TeleportationArea))return false;
            value["teleport"]=spec;
            var callbacks=scene.Callbacks(path+".teleporting",target.teleporting,target,"m_Teleporting","PS411");
            if(callbacks.Count>0)value["events"]["teleporting"]=callbacks;
            return true;
        }
    }
}
