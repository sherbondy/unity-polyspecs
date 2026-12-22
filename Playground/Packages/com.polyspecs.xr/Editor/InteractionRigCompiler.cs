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
using static PolySpecs.Editor.Format;

namespace PolySpecs.XR.Editor
{
    internal sealed partial class XriCompiler
    {
        readonly HashSet<Component> members=new HashSet<Component>();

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
                {"members",list},{"overrides",overrides}};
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
            }else if(n.enableNearCasting){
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
            }else if(n.enableFarCasting){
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

        bool CaptureRig(Component component,JObject node,SceneCompiler scene,string path)
        {
            if(CaptureFollow(component,node,scene,path))return true;
            if(component is XRGazeAssistance gaze){
                Rig(scene);
                var pairs=new JArray();
                foreach(var item in gaze.rayInteractors){
                    if(item?.interactor is Component target&&target&&scene.Id(target.transform)!=0)
                        pairs.Add(new JArray(scene.Id(target.transform),item.teleportRay));
                }
                node["gazeAssistance"]=new JObject{{"type",TypeKey(gaze.GetType())},{"enabled",gaze.enabled},
                    {"gaze",scene.Id(gaze.gazeInteractor?gaze.gazeInteractor.transform:null)},
                    {"rays",pairs},{"angle",gaze.fallbackDivergence},{"hide",gaze.hideCursorWithNoActiveRays}};
                if(!gaze.gazeInteractor||pairs.Count==0)
                    scene.Report.Warn("PS438",path,"Assign a Gaze Interactor and at least one ray for gaze fallback.");
                return true;
            }
            if(component is InteractionAttachController controller){
                Rig(scene);
                var data=new JObject{{"type",TypeKey(controller.GetType())},{"enabled",controller.enabled},
                    {"transformToFollow",scene.Reference(controller.transformToFollow,path)},
                    {"useManipulationInput",controller.useManipulationInput},
                    {"manipulationXAxisMode",(int)controller.manipulationXAxisMode},
                    {"manipulationYAxisMode",(int)controller.manipulationYAxisMode},
                    {"combineManipulationAxes",controller.combineManipulationAxes},
                    {"manipulationTranslateSpeed",controller.manipulationTranslateSpeed},
                    {"manipulationRotateSpeed",controller.manipulationRotateSpeed},
                    {"manipulationRotateReferenceFrame",scene.Reference(controller.manipulationRotateReferenceFrame,path)}};
                if(scene.Standalone&&controller.manipulationInput!=null)
                    data["manipulationInput"]=scene.Reader(controller.manipulationInput,path);
                node["attachController"]=data;
                return true;
            }
            if(component is XRInteractionGroup group){Group(group,node,scene,path);return true;}
            if(component is XRInputModalityManager modality){
                Rig(scene);
                int Root(GameObject target)=>target?scene.Id(target.transform):0;
                node["modality"]=new JObject{{"type",TypeKey(modality.GetType())},{"enabled",modality.enabled},
                    {"hands",new JArray(Root(modality.leftHand),Root(modality.rightHand))},
                    {"controllers",new JArray(Root(modality.leftController),Root(modality.rightController))},
                    {"events",Signals(scene,path,modality,("trackedHandModeStarted",modality.trackedHandModeStarted),
                        ("trackedHandModeEnded",modality.trackedHandModeEnded))}};
                return true;
            }
            if(component is SphereInteractionCaster||component is CurveInteractionCaster){
                Rig(scene);
                var caster=(InteractionCasterBase)component;
                string key=caster is SphereInteractionCaster?"sphereCaster":"curveCaster";
                node[key]=new JObject{{"type",TypeKey(caster.GetType())},{"enabled",caster.enabled}};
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
