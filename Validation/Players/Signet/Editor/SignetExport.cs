using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.XR.Hands;
using UnityEngine.XR.Hands.Gestures;
using PolySpecs;
using User=UnityEngine.XR.Hands.Gestures.XRHandRelativeOrientation.UserCondition;
using Target=UnityEngine.XR.Hands.Gestures.XRHandRelativeOrientation.TargetCondition;
using Match=UnityEngine.XR.Hands.Gestures.XRFingerShapeCondition.Target;
using MathXR=UnityEngine.XR.Hands.Gestures.XRFingerShapeMath;
using Finger=UnityEngine.XR.Hands.XRHandFingerID;
using Values=UnityEngine.XR.Hands.Gestures.XRFingerShapeTypes;
using Phase=UnityEngine.XR.Hands.XRHandSubsystem.UpdateType;
using Unity.XR.CoreUtils;
using UnityEngine.SceneManagement;

var last=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||EditorApplication.isCompiling||EditorUtility.scriptCompilationFailed||
    !Application.dataPath.EndsWith("/.work/Unity67/Signet/Assets",StringComparison.Ordinal)||
    last.isDirty||SceneManager.sceneCount!=1||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Signet project required.");
var lastPath=last.path;
const string source="Assets/SignetClient.unity";
const string client="Signet";
var dir=Path.GetFullPath("Builds/"+client+"-"+Guid.NewGuid().ToString("N"));
if(Directory.Exists(dir)||File.Exists(source))throw new InvalidOperationException("Unused paths required.");
Directory.CreateDirectory(dir);
bool saved=false;
try{
    var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";
    cam.orthographic=true;
    cam.orthographicSize=105;
    cam.transform.position=new Vector3(0,110,0);
    cam.transform.rotation=Quaternion.Euler(90,0,90);
    var game=new GameObject("Client").AddComponent<SignetTrial>();
    var root=new GameObject("Origin");
    var floor=new GameObject("Floor");
    floor.transform.SetParent(root.transform,false);
    floor.transform.localPosition=Vector3.up*0f;
    cam.transform.SetParent(floor.transform,false);
    cam.transform.localPosition=new Vector3(.18f,0,-.06f);
    cam.transform.localRotation=Quaternion.identity;
    cam.orthographic=false;
    var origin=root.AddComponent<XROrigin>();
    origin.Origin=root;
    origin.CameraFloorOffsetObject=floor;
    origin.Camera=cam;
    origin.CameraYOffset=0f;
    game.shape=ScriptableObject.CreateInstance<XRHandShape>();
    game.shape.name="Tap";
    game.shape.fingerShapeConditions.Add(new XRFingerShapeCondition{
        fingerID=Finger.Index,
        targets=new[]{new Match{shapeType=XRFingerShapeType.Pinch,desired=.8f,lowerTolerance=.5f,upperTolerance=.2f}}
    });
    game.pose=ScriptableObject.CreateInstance<XRHandPose>();
    game.pose.name="Forward tap";
    game.pose.handShape=game.shape;
    game.pose.relativeOrientation=new XRHandRelativeOrientation{
        userConditions=new[]{new User{
            handAxis=XRHandAxis.FingersExtendedDirection,
            alignmentCondition=XRHandAlignmentCondition.AlignsWith,
            referenceDirection=XRHandUserRelativeDirection.NoseDirection,
            angleTolerance=25f
        }},
        targetConditions=new[]{new Target{
            handAxis=XRHandAxis.FingersExtendedDirection,
            alignmentCondition=XRHandAlignmentCondition.AlignsWith,
            referenceDirection=XRHandTargetRelativeDirection.TargetForward,
            angleTolerance=20f
        }}
    };
    saved=EditorSceneManager.SaveScene(scene,source);
    if(!saved)throw new InvalidOperationException("Cannot save");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,packageId="dev.polyspecs.tests.signet",extension=Path.GetFullPath("Inputs/SignetTrace.js"),apiUsageFrame=-1});
    if(!report.accepted||!report.signatureVerified)
        return new{dir,report.Failed,first=report.issues.Where(i=>i.severity=="error").Take(6).ToArray()};
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=new[]{source},locationPathName=dir+"/"+client+".app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[]{"POLYSPECS_SIGNET_PLAYER"},options=UnityEditor.BuildOptions.StrictMode});
    if(result.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)throw new InvalidOperationException("Player build failed");
    File.WriteAllText("Builds/latest-signet.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.accepted,report.signatureVerified,
        issues=report.issues.Select(i=>i.code).Distinct().ToArray()};
}finally{
    if(string.IsNullOrEmpty(lastPath))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if(saved&&!AssetDatabase.DeleteAsset(source))throw new InvalidOperationException("Remove scene");
}
