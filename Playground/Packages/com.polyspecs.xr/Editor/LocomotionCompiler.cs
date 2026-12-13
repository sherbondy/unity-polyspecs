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
                {"climbTransform",scene.Reference(climb.climbTransform,path)},
                {"axis",Axes(climb.climbSettingsOverride?.Value)},
                {"filterInteractionByDistance",climb.filterInteractionByDistance},
                {"maxInteractionDistance",climb.maxInteractionDistance}
            };
        }
        static bool CaptureLocomotion(Component c,JObject node,SceneCompiler scene,string path)
        {
            if(c is TunnelingVignetteController mask)
            {
                // The mesh supplied with XRI is a carrier for a view-space
                // shader. Drawing that geometry with a generic material
                // covers the camera even when the effect is inactive.
                node["visible"]=false;
                if(!scene.Standalone)return true;
                Locomotion(scene);
                scene.data["comfort"]=true;
                var inputs=new JArray();
                foreach(var source in mask.locomotionVignetteProviders)
                {
                    if(source==null||!source.enabled||!source.locomotionProvider)continue;
                    var v=source.overrideDefaultParameters?source.overrideParameters:mask.defaultParameters;
                    if(v==null)continue;
                    inputs.Add(new JObject{
                        {"provider",scene.Reference(source.locomotionProvider,path)},
                        {"aperture",v.apertureSize},{"feather",v.featheringEffect},
                        {"inTime",v.easeInTime},{"delay",v.easeOutDelayTime},{"outTime",v.easeOutTime},
                        {"lockIn",v.easeInTimeLock},{"offset",v.apertureVerticalPosition},
                        {"color",V(v.vignetteColor)},{"blend",V(v.vignetteColorBlend)}
                    });
                }
                node["vignette"]=new JObject{{"type",TypeKey(mask.GetType())},{"enabled",mask.enabled},{"inputs",inputs}};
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
                var settings=volume.destinationEvaluationSettings?.Value;
                spec["anchorTransforms"]=new JArray(volume.anchorTransforms.Where(t=>t).Select(t=>scene.Reference(t,path)));
                spec["delay"]=settings!=null&&settings.enableDestinationEvaluationDelay?settings.destinationEvaluationDelayTime:0;
                spec["poll"]=settings!=null&&settings.pollForDestinationChange?settings.destinationPollFrequency:0;
                var filter=volume.destinationEvaluationFilter;
                if(filter is GazeTeleportationAnchorFilter gaze){
                    spec["angle"]=gaze.maxGazeAngle;
                    scene.data["curves"]=true;
                    if(gaze.gazeAngleScoreCurve!=null)spec["gaze"]=CurveData.Curve(gaze.gazeAngleScoreCurve);
                    if(gaze.enableDistanceWeighting&&gaze.distanceWeightCurve!=null)
                        spec["distance"]=CurveData.Curve(gaze.distanceWeightCurve);
                }else if(filter!=null&&!(filter is FurthestTeleportationAnchorFilter)){
                    scene.Report.Warn("PS432",path,"Custom teleport volume filter uses the farthest active anchor on SPECS.");
                }
            }else if(!(target is TeleportationArea))return false;
            if(target.matchDirectionalInput)
                scene.Report.Warn("PS432",path,"Hand teleport uses ray direction in place of a controller thumbstick heading.");
            value["teleport"]=spec;
            var callbacks=scene.Callbacks(path+".teleporting",target.teleporting,target,"m_Teleporting","PS411");
            if(callbacks.Count>0)value["events"]["teleporting"]=callbacks;
            return true;
        }
    }
}
