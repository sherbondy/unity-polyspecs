using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using PolySpecs.Editor;
using Unity.XR.CoreUtils;
using UnityEngine;
using UnityEngine.XR.Hands;
using UnityEngine.XR.Hands.Gestures;
using static PolySpecs.Editor.Format;

namespace PolySpecs.XR.Editor
{
    internal sealed partial class XriCompiler
    {
        bool shapes;
        string posePath;
        static JArray Direction(int axis,int alignment,int direction,float tolerance,bool horizontal)=>
            new JArray(axis,alignment,direction,tolerance,horizontal);

        public bool CaptureAsset(ScriptableObject asset,JObject fields,SceneCompiler scene,string path)
        {
            if(asset is XRHandShape shape)
            {
                shapes=true;
                var conditions=new JArray();
                foreach(var rule in shape.fingerShapeConditions)
                {
                    if(rule==null||(uint)rule.fingerID>4)throw new NotSupportedException("Invalid XR Hand Shape finger condition.");
                    var targets=new JArray();
                    foreach(var bound in rule.targets??Array.Empty<XRFingerShapeCondition.Target>())
                    {
                        if((uint)bound.shapeType>=5)throw new NotSupportedException("Set a finger shape type on each XR Hand Shape target.");
                        if(rule.fingerID==XRHandFingerID.Thumb&&bound.shapeType==XRFingerShapeType.Pinch||
                           rule.fingerID==XRHandFingerID.Little&&bound.shapeType==XRFingerShapeType.Spread)
                            scene.Report.Warn("PS414",path,rule.fingerID+" has no "+bound.shapeType+" value.");
                        targets.Add(new JObject{{"shapeType",(int)bound.shapeType},{"desired",bound.desired},
                            {"lowerTolerance",bound.lowerTolerance},{"upperTolerance",bound.upperTolerance}});
                    }
                    conditions.Add(new JObject{{"fingerID",(int)rule.fingerID},{"targets",targets}});
                }
                fields["fingerShapeConditions"]=conditions;
                return true;
            }
            if(asset is XRHandPose pose)
            {
                shapes=true;
                posePath=path;
                if(!pose.handShape||pose.relativeOrientation==null)throw new NotSupportedException("XR Hand Pose needs a shape and an orientation.");
                fields["handShape"]=scene.Reference(pose.handShape,path+".handShape");
                var relative=pose.relativeOrientation;
                var users=new JArray();var targets=new JArray();
                foreach(var c in relative.userConditions??Array.Empty<XRHandRelativeOrientation.UserCondition>())
                    users.Add(Direction((int)c.handAxis,(int)c.alignmentCondition,(int)c.referenceDirection,c.angleTolerance,c.ignorePositionY));
                foreach(var c in relative.targetConditions??Array.Empty<XRHandRelativeOrientation.TargetCondition>())
                    targets.Add(Direction((int)c.handAxis,(int)c.alignmentCondition,(int)c.referenceDirection,c.angleTolerance,c.ignorePositionY));
                fields["relativeOrientation"]=new JObject{{"userConditions",users},{"targetConditions",targets},
                    {"targetTransform",scene.Reference(relative.targetTransform,path+".targetTransform")}};
                return true;
            }
            return false;
        }

        static bool CaptureHands(Component c,JObject node,SceneCompiler scene,string path)
        {
            var full=c.GetType().FullName;
            if(full=="UnityEngine.SpatialTracking.TrackedPoseDriver"||full=="UnityEngine.InputSystem.XR.TrackedPoseDriver"){
                var xr=Xr(scene);
                // Both TrackedPoseDriver implementations serialize RotationAndPosition,
                // RotationOnly, PositionOnly in that order. Lens supplies the viewer.
                using var serialized=new UnityEditor.SerializedObject(c);
                int trackingType=serialized.FindProperty("m_TrackingType")?.intValue??0;
                if(scene.Id(c.transform)!=(int?)scene.data["camera"]){
                    if(!HandPoseDriver(c,node,scene,trackingType))
                        scene.Report.Warn("PS428",path,"Tracked Pose Driver on a non-camera object needs a SPECS hand or pose source.");
                }else if(scene.Standalone&&c is Behaviour driver&&driver.enabled)xr["trackedCamera"]=trackingType;
                return true;
            }
            if(c is XRHandMeshController mesh){
                if(!scene.Standalone)return true;
                Xr(scene);
                if(!mesh.handTrackingEvents||!mesh.handMeshRenderer){
                    scene.Report.Error("PS429",path,"Assign a renderer and XR Hand Tracking Events to the mesh controller.");
                    return true;
                }
                node["handMesh"]=new JObject{{"type",TypeKey(typeof(XRHandMeshController))},{"enabled",mesh.enabled},
                    {"show",mesh.showMeshWhenTrackingIsAcquired},{"hide",mesh.hideMeshWhenTrackingIsLost},
                    {"tracker",scene.Reference(mesh.handTrackingEvents,path+".handTrackingEvents")},
                    {"renderer",scene.Reference(mesh.handMeshRenderer,path+".handMeshRenderer")}};
                return true;
            }
            if(c is XROrigin space)
            {
                var xr=Xr(scene);
                int id=scene.Id(space.Origin?space.Origin.transform:space.transform);
                if(xr["space"]!=null)scene.Report.Warn("PS415",path,"Use one XR Origin per standalone scene.");
                xr["space"]=id;
                // Unity joints are relative to the XR tracking space under the
                // floor offset. A PolyHands source may override this explicitly.
                xr["trackingSpace"]=space.CameraFloorOffsetObject?scene.Id(space.CameraFloorOffsetObject.transform):id;
                xr["head"]=space.Camera?scene.Id(space.Camera.transform):0;
                Locomotion(scene);
                node["xrSpace"]=new JObject{{"height",space.CameraYOffset},{"mode",(int)space.RequestedTrackingOriginMode}};
                return true;
            }
            if(c is XRHandSkeletonDriver skeleton)
            {
                if(!scene.Standalone)return true;
                Xr(scene);
                if(!skeleton.rootTransform||!skeleton.handTrackingEvents)
                {
                    scene.Report.Error("PS416",path,"Set the skeleton root and XR Hand Tracking Events.");
                    return true;
                }
                if(c.GetType()!=typeof(XRHandSkeletonDriver))
                    scene.Report.Warn("PS417",path,"Custom skeleton driver uses the standard joint hierarchy.");
                var joints=new JArray();var used=new HashSet<int>();
                foreach(var r in skeleton.jointTransformReferences)
                {
                    if(!r.jointTransform)continue;
                    var id=r.xrHandJointID.ToIndex();
                    var transformId=scene.Id(r.jointTransform);
                    if((uint)id>=SpecsHands.JointCount||transformId==0||!used.Add(id))
                        scene.Report.Error("PS418",path,"Use one exported transform per valid joint.");
                    else joints.Add(new JArray(id,transformId));
                }
                node["skeleton"]=new JObject{{"type",TypeKey(c.GetType())},{"enabled",skeleton.enabled},
                    {"root",scene.Reference(skeleton.rootTransform,path+".rootTransform")},
                    {"tracker",scene.Reference(skeleton.handTrackingEvents,path+".handTrackingEvents")},{"joints",joints}};
                return true;
            }
            return false;
        }

        public void Complete(SceneCompiler scene)
        {
            if(!scene.Standalone||!shapes&&!scene.scripts.UsesFingerShapes)return;
            var xr=Xr(scene);
            // Read the installed provider, including per-finger calibration. No
            // dependency on a vendor's internal serialized representation.
            var provider=new SpecsHandProvider();
            var limits=new JArray();
            for(int finger=0;finger<5;finger++)
            {
                var c=provider.GetFingerShapeConfiguration((XRHandFingerID)finger);
                limits.Add(new JArray(c.minimumFullCurlDegrees1,c.maximumFullCurlDegrees1,
                    c.minimumFullCurlDegrees2,c.maximumFullCurlDegrees2,c.minimumFullCurlDegrees3,c.maximumFullCurlDegrees3,
                    c.minimumBaseCurlDegrees,c.maximumBaseCurlDegrees,c.minimumTipCurlDegrees1,c.maximumTipCurlDegrees1,
                    c.minimumTipCurlDegrees2,c.maximumTipCurlDegrees2,c.minimumPinchDistance,c.maximumPinchDistance,
                    c.minimumSpreadDegrees,c.maximumSpreadDegrees));
            }
            xr["limits"]=limits;
            if(posePath!=null&&((int?)xr["space"]==null||(int?)xr["head"]==0))
                scene.Report.Warn("PS419",posePath,"XR Hand Pose requires an XR Origin with a head Camera. XR Hand Shape does not require an origin.");
        }
    }
}
