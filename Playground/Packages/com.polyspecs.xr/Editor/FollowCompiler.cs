using System;
using System.Reflection;
using Newtonsoft.Json.Linq;
using PolySpecs.Editor;
using UnityEditor;
using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit.Inputs;
using UnityEngine.XR.Interaction.Toolkit.UI;
using UnityEngine.XR.Interaction.Toolkit.UI.BodyUI;
using static PolySpecs.Editor.Format;

namespace PolySpecs.XR.Editor
{
    internal sealed partial class XriCompiler
    {
        static bool CaptureFollow(Component source,JObject node,SceneCompiler scene,string path)
        {
            if(!(source is XRTransformStabilizer||source is XRHandSkeletonPokeDisplacer||source is LazyFollow||source is HandMenu))return false;
            if(!scene.Standalone)return true;
            Rig(scene);Xr(scene)["follow"]=true;
            var record=new JObject{{"type",TypeKey(source.GetType())},{"enabled",((Behaviour)source).enabled}};
            using var serialized=new SerializedObject(source);
            void Reference(string name,UnityEngine.Object obj){
                if(obj)record[name]=scene.Reference(obj,path+"."+name);
            }
            if(source is XRTransformStabilizer st){
                Reference("targetTransform",st.targetTransform);
                Reference("aimTarget",serialized.FindProperty("m_AimTargetObject")?.objectReferenceValue);
                record["useLocalSpace"]=st.useLocalSpace;
                record["positionStabilization"]=st.positionStabilization;
                record["angleStabilization"]=st.angleStabilization;
                node["stabilizer"]=record;
            }else if(source is XRHandSkeletonPokeDisplacer d){
                scene.data["feedback"]=scene.data["reactive"]=true;
                Reference("pokeInteractor",serialized.FindProperty("m_PokeInteractorObject")?.objectReferenceValue);
                record["pokeStrengthSnapThreshold"]=d.pokeStrengthSnapThreshold;
                record["smoothingAmount"]=d.smoothingAmount;record["fixedOffset"]=d.fixedOffset;
                node["pokeDisplacer"]=record;
            }else if(source is LazyFollow lazy){
                Reference("target",lazy.target);
                record["targetOffset"]=V(lazy.targetOffset);
                record["positionFollowMode"]=(int)lazy.positionFollowMode;
                record["rotationFollowMode"]=(int)lazy.rotationFollowMode;
                record["followInLocalSpace"]=lazy.followInLocalSpace;
                record["applyTargetInLocalSpace"]=lazy.applyTargetInLocalSpace;
                record["movementSpeed"]=lazy.movementSpeed;
                record["movementSpeedVariancePercentage"]=lazy.movementSpeedVariancePercentage;
                record["snapOnEnable"]=lazy.snapOnEnable;
                record["minDistanceAllowed"]=lazy.minDistanceAllowed;
                record["maxDistanceAllowed"]=lazy.maxDistanceAllowed;
                record["timeUntilThresholdReachesMaxDistance"]=lazy.timeUntilThresholdReachesMaxDistance;
                record["minAngleAllowed"]=lazy.minAngleAllowed;
                record["maxAngleAllowed"]=lazy.maxAngleAllowed;
                record["timeUntilThresholdReachesMaxAngle"]=lazy.timeUntilThresholdReachesMaxAngle;
                node["lazyFollow"]=record;
            }else if(source is HandMenu menu){
                Reference("handMenuUIGameObject",menu.handMenuUIGameObject);
                Reference("leftPalmAnchor",menu.leftPalmAnchor);
                Reference("rightPalmAnchor",menu.rightPalmAnchor);
                record["menuHandedness"]=(int)menu.menuHandedness;
                record["handMenuUpDirection"]=(int)menu.handMenuUpDirection;
                record["minFollowDistance"]=menu.minFollowDistance;
                record["maxFollowDistance"]=menu.maxFollowDistance;
                record["minToMaxDelaySeconds"]=menu.minToMaxDelaySeconds;
                record["hideMenuWhenGazeDiverges"]=menu.hideMenuWhenGazeDiverges;
                record["menuVisibleGazeDivergenceThreshold"]=menu.menuVisibleGazeDivergenceThreshold;
                record["menuHideGazeDivergenceThresholdBuffer"]=menu.menuHideGazeDivergenceThresholdBuffer;
                record["animateMenuHideAndRevel"]=menu.animateMenuHideAndRevel;
                record["revealHideAnimationDuration"]=menu.revealHideAnimationDuration;
                record["hideMenuOnSelect"]=menu.hideMenuOnSelect;
                // XRI exposes the hand follow preset as a serialized datum.
                // Resolve both an inline value and a shared asset in the editor.
                var property=typeof(HandMenu).GetField("m_HandTrackingFollowPreset",BindingFlags.Instance|BindingFlags.NonPublic);
                var preset=(property?.GetValue(menu) as FollowPresetDatumProperty)?.Value;
                if(!menu.handMenuUIGameObject||preset==null){
                    scene.Report.Warn("PS436",path,"Assign the Hand Menu UI object and a tracking follow preset.");
                    return true;
                }
                record["preset"]=new JObject{
                    {"axis",(int)preset.palmReferenceAxis},{"invert",preset.invertAxisForRightHand},
                    {"left",V(preset.leftHandLocalPosition)},{"right",V(preset.rightHandLocalPosition)},
                    {"leftRotation",V(Quaternion.Euler(preset.leftHandLocalRotation))},
                    {"rightRotation",V(Quaternion.Euler(preset.rightHandLocalRotation))},
                    {"face",preset.requirePalmFacingUser},{"faceAngle",preset.palmFacingUserDegreeAngleThreshold},
                    {"faceBuffer",preset.PalmFacingUserHideMenuAngleThresholdDelta},
                    {"up",preset.requirePalmFacingUp},{"upAngle",preset.palmFacingUpDegreeAngleThreshold},
                    {"upBuffer",preset.PalmFacingUpHideMenuAngleThresholdDelta},
                    {"delay",preset.hideDelaySeconds},{"snap",preset.snapToGaze},{"snapAngle",preset.snapToGazeAngleThreshold},
                    {"smooth",preset.allowSmoothing},{"slow",preset.followLowerSmoothingValue},{"fast",preset.followUpperSmoothingValue}
                };
                node["handMenu"]=record;
            }
            return true;
        }
    }
}
