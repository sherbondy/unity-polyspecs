using System.Linq;
using Newtonsoft.Json.Linq;
using PolySpecs.Editor;
using UnityEngine;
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
    internal sealed partial class XriCompiler
    {
        static void Locomotion(SceneCompiler scene)
        {
            Xr(scene);
            if(scene.Standalone)scene.data["locomotion"]=true;
        }
        static JArray Axes(ClimbSettings settings)=>settings==null?null:new JArray(
            settings.allowFreeXMovement,settings.allowFreeYMovement,settings.allowFreeZMovement);
        static void CaptureClimb(ClimbInteractable climb,JObject value,SceneCompiler scene,string path)
        {
            Locomotion(scene);
            scene.data["movement"]=true;
            value["climb"]=new JObject{
                {"climbProvider",scene.Reference(climb.climbProvider,path)},
                {"climbAssistanceTeleportVolume",scene.Reference(climb.climbAssistanceTeleportVolume,path)},
                {"climbTransform",scene.Reference(climb.climbTransform,path)},
                {"axis",Axes(climb.climbSettingsOverride?.Value)},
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
            var list=(JArray)(node["motion"]??(node["motion"]=new JArray()));
            var record=new JObject{{"type",TypeKey(c.GetType())},{"enabled",((Behaviour)c).enabled}};
            void Read(string name,object value){
                if(value!=null)record[name]=scene.Reader(value,path+"."+name);
            }
            if(c is LocomotionProvider provider){
                record["mediator"]=scene.Reference(provider.mediator,path);
                record["transformationPriority"]=provider.transformationPriority;
            }
            if(c is ConstrainedMoveProvider constrained){
                record["enableFreeXMovement"]=constrained.enableFreeXMovement;
                record["enableFreeYMovement"]=constrained.enableFreeYMovement;
                record["enableFreeZMovement"]=constrained.enableFreeZMovement;
                record["gravityProvider"]=scene.Reference(constrained.gravityProvider,path);
            }
            switch(c){
                case TeleportationProvider teleport:
                    record["role"]="teleport";
                    record["delayTime"]=teleport.delayTime;
                    break;
                case ContinuousMoveProvider move:
                    record["role"]="move";
                    record["moveSpeed"]=move.moveSpeed;
                    record["enableStrafe"]=move.enableStrafe;
                    record["enableFly"]=move.enableFly;
                    record["inAirControlModifier"]=move.inAirControlModifier;
                    record["forwardSource"]=scene.Reference(move.forwardSource,path);
                    record["gravityProvider"]=scene.Reference(move.gravityProvider,path);
                    Read("leftHandMoveInput",move.leftHandMoveInput);
                    Read("rightHandMoveInput",move.rightHandMoveInput);
                    scene.CaptureScript(move,typeof(ContinuousMoveProvider),node,path,"ComputeDesiredMove","MoveRig");
                    break;
                case ContinuousTurnProvider turn:
                    record["role"]="turn";
                    record["turnSpeed"]=turn.turnSpeed;
                    record["enableTurnAround"]=turn.enableTurnAround;
                    record["enableTurnLeftRight"]=turn.enableTurnLeftRight;
                    Read("leftHandTurnInput",turn.leftHandTurnInput);
                    Read("rightHandTurnInput",turn.rightHandTurnInput);
                    scene.CaptureScript(turn,typeof(ContinuousTurnProvider),node,path,"GetTurnAmount");
                    break;
                case SnapTurnProvider snap:
                    record["role"]="snap";
                    record["turnAmount"]=snap.turnAmount;
                    record["debounceTime"]=snap.debounceTime;
                    record["delayTime"]=snap.delayTime;
                    record["enableTurnAround"]=snap.enableTurnAround;
                    record["enableTurnLeftRight"]=snap.enableTurnLeftRight;
                    Read("leftHandTurnInput",snap.leftHandTurnInput);
                    Read("rightHandTurnInput",snap.rightHandTurnInput);
                    scene.CaptureScript(snap,typeof(SnapTurnProvider),node,path,"GetTurnAmount");
                    break;
                case GrabMoveProvider grab:
                    record["role"]="pull";
                    record["moveFactor"]=grab.moveFactor;
                    record["controllerTransform"]=scene.Reference(grab.controllerTransform,path);
                    record["canMove"]=grab.canMove;
                    record["enableMoveWhileSelecting"]=grab.enableMoveWhileSelecting;
                    Read("grabMoveInput",grab.grabMoveInput);
                    break;
                case TwoHandedGrabMoveProvider pair:
                    record["role"]="pair";
                    record["leftGrabMoveProvider"]=scene.Reference(pair.leftGrabMoveProvider,path);
                    record["rightGrabMoveProvider"]=scene.Reference(pair.rightGrabMoveProvider,path);
                    record["overrideSharedSettingsOnInit"]=pair.overrideSharedSettingsOnInit;
                    record["requireTwoHandsForTranslation"]=pair.requireTwoHandsForTranslation;
                    record["enableRotation"]=pair.enableRotation;
                    record["enableScaling"]=pair.enableScaling;
                    record["moveFactor"]=pair.moveFactor;
                    record["minimumScale"]=pair.minimumScale;
                    record["maximumScale"]=pair.maximumScale;
                    break;
                case GravityProvider gravity:
                    record["role"]="gravity";
                    record["useGravity"]=gravity.useGravity;
                    record["useLocalSpaceGravity"]=gravity.useLocalSpaceGravity;
                    record["terminalVelocity"]=gravity.terminalVelocity;
                    record["gravityAccelerationModifier"]=gravity.gravityAccelerationModifier;
                    record["updateCharacterControllerCenterEachFrame"]=gravity.updateCharacterControllerCenterEachFrame;
                    record["sphereCastRadius"]=gravity.sphereCastRadius;
                    record["sphereCastDistanceBuffer"]=gravity.sphereCastDistanceBuffer;
                    record["sphereCastLayerMask"]=gravity.sphereCastLayerMask.value;
                    record["sphereCastTriggerInteraction"]=(int)gravity.sphereCastTriggerInteraction;
                    break;
                case JumpProvider jump:
                    record["role"]="jump";
                    record["gravityProvider"]=scene.Reference(jump.gravityProvider,path);
                    record["disableGravityDuringJump"]=jump.disableGravityDuringJump;
                    record["unlimitedInAirJumps"]=jump.unlimitedInAirJumps;
                    record["inAirJumpCount"]=jump.inAirJumpCount;
                    record["jumpForgivenessWindow"]=jump.jumpForgivenessWindow;
                    record["jumpHeight"]=jump.jumpHeight;
                    record["variableHeightJump"]=jump.variableHeightJump;
                    record["minJumpHoldTime"]=jump.minJumpHoldTime;
                    record["maxJumpHoldTime"]=jump.maxJumpHoldTime;
                    record["earlyOutDecelerationSpeed"]=jump.earlyOutDecelerationSpeed;
                    Read("jumpInput",jump.jumpInput);
                    break;
                case ClimbProvider climb:
                    record["role"]="climb";
                    record["enableGravityOnClimbEnd"]=climb.enableGravityOnClimbEnd;
                    record["gravityProvider"]=scene.Reference(climb.gravityProvider,path);
                    record["axis"]=Axes(climb.climbSettings?.Value);
                    break;
                case LocomotionMediator mediator:
                    record["role"]="mediator";
                    record["bodyTransformer"]=scene.Reference(mediator.GetComponent<XRBodyTransformer>(),path);
                    break;
                case XRBodyTransformer body:
                    record["role"]="body";
                    record["useCharacterControllerIfExists"]=body.useCharacterControllerIfExists;
                    record["xrOrigin"]=scene.Reference(body.xrOrigin,path);
                    break;
                default:return false;
            }
            if(c is LocomotionProvider&&!(c is TeleportationProvider))scene.data["movement"]=true;
            list.Add(record);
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
