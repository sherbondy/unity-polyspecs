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
        // Unity XR Hands owns gesture event arguments, validity transitions,
        // comparison rules, and the per-joint value implementation. Supply
        // only the poses and capabilities available from the active provider.
        static void ConfigureHandValues(ScriptCompiler scripts)
        {
            var common=typeof(XRCommonHandGestures);
            var api=common.Assembly;
            Type Value(string name)=>api.GetType(common.Namespace+"."+name,true);
            scripts.IncludeImplementation(typeof(XRHandJoint),common,Value("XRCommonHandGesturesState"),
                Value("XRCommonHandGesturesFlagsExtensions"),typeof(XRHandAimState),typeof(MetaAimHandState),Value("HashCodeUtil"),Value("XRHand"),
                Value("Processing.XRHandProcessingUtility"),Value("ProviderImplementation.XRHandProviderUtility"));
            // Use the installed package's device description, state struct,
            // thresholds and QueueStateEvent code. The provider owns live
            // tracked controls, which are external to the managed device.
            var aim=api.GetType(common.Namespace+".MetaAimHand");
            var state=api.GetType(common.Namespace+".MetaAimHandDeviceState");
            if(aim!=null&&state!=null){
                scripts.IncludeImplementation(state,typeof(UnityEngine.InputSystem.XR.XRDeviceDescriptor),
                    typeof(UnityEngine.InputSystem.XR.XRFeatureDescriptor),typeof(UnityEngine.InputSystem.XR.UsageHint));
                var names=aim.GetMethods(System.Reflection.BindingFlags.DeclaredOnly|System.Reflection.BindingFlags.Public|
                    System.Reflection.BindingFlags.Instance|System.Reflection.BindingFlags.Static)
                    .Where(m=>m.Name is "CreateHand" or "UpdateHand").Select(m=>m.Name).Distinct().ToArray();
                if(names.Length!=0)scripts.IncludeProviderMethods(aim,names);
            }
            var system=typeof(XRHandSubsystem);
            scripts.IncludePackageData(common);
            var math=Value("Gestures.XRFingerShapeMath");
            scripts.IncludePackageData(math);
            scripts.IncludeImplementation(math,Value("Gestures.XRFingerShape"),Value("Gestures.XRFingerShapeCondition"),
                Value("Gestures.XRFingerShapeConfiguration"),Value("Gestures.XRFingerShapeConfigurationState"),
                Value("ProviderImplementation.XRHandSubsystemProvider+FingerConfigDefaults"),
                Value("HandsUtility"),Value("XRHandJointIDUtility"));
            scripts.RetainProviderOnUse(math,()=>{
                var method=math.GetMethod("ClearFingerStateCaches",System.Reflection.BindingFlags.NonPublic|
                    System.Reflection.BindingFlags.Static);
                scripts.types["$fingerCache"]=scripts.ProviderMethod(method);
            },"CalculateFingerShape","CalculateFingerShapeUncached","SetFingerShapeConfiguration","ResetFingerShapeConfiguration");
            var shape=Value("Gestures.XRHandShape");
            var pose=Value("Gestures.XRHandPose");
            scripts.IncludeImplementation(shape,pose,Value("XRHandJointsUpdatedEventArgs"),
                Value("Gestures.XRHandRelativeOrientation"),Value("Gestures.XRHandOrientationUtility"));
            scripts.RequireCallbacks(Value("Processing.IXRHandProcessor"));
            scripts.IncludeProviderMethods(system,
                "RegisterHandExtendedDataHandler","UnregisterHandExtendedDataHandler",
                "RegisterConfigurationHandler","UnregisterConfigurationHandler",
                "TryGetExtendedData","TryGetConfiguration","TryUpdateConfiguration");
            var mesh=Value("Meshing.XRHandMeshData");
            scripts.IncludeImplementation(mesh,Value("Meshing.XRHandMeshDataQueryResult"),
                Value("Meshing.XRHandMeshDataQueryParams"),
                Value("Meshing.ProviderImplementation.XRHandMeshDataExtensions"),
                Value("Meshing.ProviderImplementation.XRHandMeshDataQueryResultExtensions"));
            scripts.RetainProviderOnUse(system,()=>{
                var ctor=mesh.GetConstructor(System.Reflection.BindingFlags.Instance|
                    System.Reflection.BindingFlags.NonPublic,null,new[]{typeof(Handedness)},null);
                scripts.types["$handMesh"]=scripts.ProviderMethod(ctor);
            },"TryGetMeshData");
            scripts.RetainProviderOnUse(typeof(XRHandSubsystem),()=>{
                const System.Reflection.BindingFlags find=System.Reflection.BindingFlags.Instance|
                    System.Reflection.BindingFlags.Public|System.Reflection.BindingFlags.NonPublic;
                var methods=new JObject();
                methods["init"]=scripts.ProviderMethod(common.GetConstructor(find,null,new[]{typeof(Handedness)},null));
                foreach(var field in common.GetFields(System.Reflection.BindingFlags.Instance|System.Reflection.BindingFlags.Public))
                {
                    if(!field.Name.EndsWith("Updated",StringComparison.Ordinal)||
                       !typeof(Delegate).IsAssignableFrom(field.FieldType))continue;
                    var channel=char.ToUpperInvariant(field.Name[0])+field.Name.Substring(1,field.Name.Length-8);
                    foreach(var verb in new[]{"Update","Invalidate"})
                        methods[verb+channel]=scripts.ProviderMethod(common.GetMethod(verb+channel,find));
                }
                if(methods.Count!=21)throw new NotSupportedException("Check the installed XR Hands gesture interface.");
                scripts.types["$handActions"]=methods;
            },"get_leftHandCommonGestures","get_rightHandCommonGestures",
                nameof(XRHandSubsystem.GetCommonGestures),nameof(XRHandSubsystem.TryGetCommonGestures));
        }

        bool shapes;
        string posePath;
        public bool CaptureAsset(ScriptableObject asset,JObject fields,SceneCompiler scene,string path)
        {
            if(asset is XRHandShape shape)
            {
                foreach(var rule in shape.fingerShapeConditions)
                {
                    if(rule==null||(uint)rule.fingerID>4)throw new NotSupportedException("Invalid XR Hand Shape finger condition.");
                    foreach(var bound in rule.targets??Array.Empty<XRFingerShapeCondition.Target>())
                    {
                        if((uint)bound.shapeType>=5)throw new NotSupportedException("Set a finger shape type on each XR Hand Shape target.");
                        if(rule.fingerID==XRHandFingerID.Thumb&&bound.shapeType==XRFingerShapeType.Pinch||
                           rule.fingerID==XRHandFingerID.Little&&bound.shapeType==XRFingerShapeType.Spread)
                            scene.Report.Warn("PS414",path,rule.fingerID+" has no "+bound.shapeType+" value.");
                    }
                }
            }
            else if(asset is XRHandPose pose)
            {
                posePath=path;
                if(!pose.handShape||pose.relativeOrientation==null)
                    throw new NotSupportedException("XR Hand Pose needs a shape and an orientation.");
            }
            else return false;

            // Both game scripts and the built-in gesture tracker evaluate
            // the same managed asset. Use standard ScriptableObject capture
            // for lists, fields, nested constructors and shared references.
            shapes=true;
            var owner=asset is XRHandPose?typeof(XRHandPose):typeof(XRHandShape);
            var hooks=scene.scripts.types;
            if(hooks["$handConditions"]==null)hooks["$handConditions"]=new JObject();
            hooks["$handConditions"][TypeKey(owner)]=scene.scripts.ProviderMethod(
                owner.GetMethod(nameof(XRHandShape.CheckConditions),new[]{typeof(XRHandJointsUpdatedEventArgs)}));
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
            if(!scene.Standalone)return;
            if(scene.scripts.Creates("XR.Interaction.Toolkit.Interactables.XRInteractableSnapVolume"))Rig(scene);
            if(scene.scripts.Creates("XR.Interaction.Toolkit.Inputs.Haptics.HapticImpulsePlayer"))Xr(scene)["haptics"]=true;
            if(!shapes&&!scene.scripts.UsesFingerShapes)return;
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
