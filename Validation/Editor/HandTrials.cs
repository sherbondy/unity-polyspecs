// Run in Playground in Edit Mode, then enter Play Mode and run MeasureHands.cs.
using System;
using System.IO;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.XR.Hands;
using UnityEngine.XR.Hands.Gestures;
using Unity.XR.CoreUtils;
using PolySpecs;
using PolySpecs.XR;
using PolySpecs.Editor;
using PolySpecs.Checks;
using BuildOptions=PolySpecs.Editor.BuildOptions;
if(Application.isPlaying||SceneManager.GetActiveScene().isDirty)throw new Exception("Save changes and exit Play Mode.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
string folder=AssetDatabase.GenerateUniqueAssetPath("Assets/BridgeChecks/Hand Trials");
AssetDatabase.CreateFolder("Assets/BridgeChecks",Path.GetFileName(folder));
T Asset<T>(string name) where T:ScriptableObject
{
    var obj=ScriptableObject.CreateInstance<T>();obj.name=name;
    AssetDatabase.CreateAsset(obj,folder+"/"+name+".asset");return obj;
}
var shape=Asset<XRHandShape>("Open index");
shape.fingerShapeConditions=new List<XRFingerShapeCondition>{
    new XRFingerShapeCondition{fingerID=XRHandFingerID.Index,targets=new[]{new XRFingerShapeCondition.Target{
        shapeType=XRFingerShapeType.FullCurl,desired=.15f,lowerTolerance=.15f,upperTolerance=.25f}}}
};
var pose=Asset<XRHandPose>("Point forward");
pose.handShape=shape;
pose.relativeOrientation=new XRHandRelativeOrientation{
    userConditions=new[]{new XRHandRelativeOrientation.UserCondition{
        handAxis=XRHandAxis.FingersExtendedDirection,referenceDirection=XRHandUserRelativeDirection.NoseDirection,
        alignmentCondition=XRHandAlignmentCondition.AlignsWith,angleTolerance=52}},
    targetConditions=new[]{new XRHandRelativeOrientation.TargetCondition{
        handAxis=XRHandAxis.ThumbExtendedDirection,referenceDirection=XRHandTargetRelativeDirection.TargetUp,
        alignmentCondition=XRHandAlignmentCondition.PerpendicularTo,angleTolerance=26}}
};
var first=Asset<PoseProfile>("Day");var second=Asset<PoseProfile>("Night");
first.other=second;second.other=first;first.shape=shape;second.shape=shape;
foreach(var o in new ScriptableObject[]{first,second,shape,pose})EditorUtility.SetDirty(o);
Transform Child(string name,Transform parent)
{
    var t=new GameObject(name).transform;t.SetParent(parent,false);return t;
}
var root=new GameObject("Tracking");
var offset=Child("Offset",root.transform);
var camera=Child("Camera",offset).gameObject.AddComponent<Camera>();
camera.tag="MainCamera";camera.transform.localPosition=new Vector3(0,0,-.7f);
camera.nearClipPlane=.01f;
var space=root.AddComponent<XROrigin>();
space.CameraYOffset=0;space.Origin=root;space.Camera=camera;space.CameraFloorOffsetObject=offset.gameObject;
var driver=root.AddComponent<PolyHands>();driver.trackingOrigin=root.transform;
var target=Child("Orientation reference",root.transform);target.localPosition=new Vector3(0,0,.3f);
for(int side=1;side<=2;side++)
{
    var hand=Child(((Handedness)side).ToString(),root.transform).gameObject;
    var tracker=hand.AddComponent<XRHandTrackingEvents>();
    tracker.handedness=(Handedness)side;
    var rig=hand.AddComponent<XRHandSkeletonDriver>();
    rig.handTrackingEvents=tracker;
    var wrist=Child("Wrist",hand.transform);
    rig.rootTransform=wrist;
    var joints=new List<JointToTransformReference>();
    Transform t=wrist;
    for(int i=6;i<=10;i++){
        var id=XRHandJointIDUtility.FromIndex(i);
        t=Child(id.ToString(),t);
        joints.Add(new JointToTransformReference{xrHandJointID=id,jointTransform=t});
    }
    rig.jointTransformReferences=joints;
    var marker=GameObject.CreatePrimitive(PrimitiveType.Sphere);
    marker.name="Fingertip";marker.transform.SetParent(t,false);marker.transform.localScale=Vector3.one*.019f;
    UnityEngine.Object.DestroyImmediate(marker.GetComponent<Collider>());
    var material=new Material(Shader.Find("Universal Render Pipeline/Unlit")){color=side==1?Color.cyan:Color.white};
    AssetDatabase.CreateAsset(material,folder+"/"+side+".mat");
    marker.GetComponent<MeshRenderer>().sharedMaterial=material;
    var g=hand.AddComponent<SpecsGesture>();g.source=(SpatialSource)side;g.shapeOrPose=pose;g.poseTarget=target;
    var probe=hand.AddComponent<GestureProbe>();
    probe.tracker=tracker;probe.rig=rig;probe.shape=shape;probe.pose=pose;probe.target=target;
    probe.tip=t;probe.profile=first;probe.dwell=g;
}
AssetDatabase.SaveAssets();
if(!EditorSceneManager.SaveScene(scene,folder+"/Hand Trials.unity"))throw new IOException();
var output=Path.GetFullPath("Builds/HandShapes-"+Guid.NewGuid().ToString("N"));
var report=LensBuild.Build(output,new BuildOptions{packageId="dev.polyspecs.tests.hands",extension="../Validation/Interop/ShapeTrace.js"});
File.WriteAllText("Builds/latest-hands.txt",output);
return new{folder,output,report.accepted,report.issues,report.methods,report.packageBytes};
