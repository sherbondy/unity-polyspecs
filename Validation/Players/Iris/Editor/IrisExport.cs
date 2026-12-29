using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Readers;
using UnityEngine.SceneManagement;

var last=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||EditorApplication.isCompiling||EditorUtility.scriptCompilationFailed||
    !Application.dataPath.EndsWith("/.work/Unity67/Iris/Assets",StringComparison.Ordinal)||
    last.isDirty||SceneManager.sceneCount!=1||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Iris project required.");
var lastPath=last.path;
const string source="Assets/IrisClient.unity";
const string client="Iris";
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
    var game=new GameObject("Client").AddComponent<IrisTrial>();
    cam.orthographic=false;
    cam.transform.SetPositionAndRotation(new Vector3(0,0,-2),Quaternion.identity);
    var room=game.room=new GameObject("Room").AddComponent<XRInteractionManager>();
    var pen=game.gaze=new GameObject("Gaze").AddComponent<XRGazeInteractor>();
    var aim=game.aim=new GameObject("Aim").transform;
    aim.SetParent(pen.transform,false);
    pen.referenceFrame=room.transform;
    pen.rayOriginTransform=aim;
    pen.interactionManager=room;
    pen.enableUIInteraction=false;
    pen.maxRaycastDistance=5;
    pen.raycastMask=1;
    pen.raycastTriggerInteraction=QueryTriggerInteraction.Collide;
    pen.raycastSnapVolumeInteraction=XRRayInteractor.QuerySnapVolumeInteraction.Ignore;
    pen.hoverToSelect=true;
    pen.hoverTimeToSelect=.115f;
    pen.autoDeselect=true;
    pen.timeToAutoDeselect=.085f;
    pen.gazeAssistanceColliderFixedSize=.45f;
    var box=game.surface=new GameObject("Target").AddComponent<BoxCollider>();
    box.transform.position=Vector3.forward*2;
    box.size=new Vector3(.3f,.6f,.2f);
    var pad=game.pad=box.gameObject.AddComponent<XRSimpleInteractable>();
    pad.interactionManager=room;
    pad.allowGazeInteraction=pad.allowGazeSelect=pad.allowGazeAssistance=true;
    var child=new GameObject("Volume");
    child.transform.SetParent(pad.transform,false);
    var first=child.AddComponent<BoxCollider>();
    first.size=Vector3.one*.8f;
    first.isTrigger=true;
    var backup=game.backup=child.AddComponent<SphereCollider>();
    backup.radius=.48f;
    backup.isTrigger=true;
    backup.enabled=false;
    child.layer=2;
    var other=game.secondary=child.AddComponent<XRInteractableSnapVolume>();
    other.interactionManager=room;
    other.snapCollider=first;
    other.snapToCollider=box;
    other.interactableObject=pad;
    saved=EditorSceneManager.SaveScene(scene,source);
    if(!saved)throw new InvalidOperationException("Cannot save");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,packageId="dev.polyspecs.tests.iris",extension=Path.GetFullPath("Inputs/IrisTrace.js"),apiUsageFrame=-1});
    if(!report.accepted||!report.signatureVerified)
        return new{dir,report.Failed,first=report.issues.Where(i=>i.severity=="error").Take(6).ToArray()};
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=new[]{source},locationPathName=dir+"/"+client+".app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[]{"POLYSPECS_IRIS_PLAYER"},options=UnityEditor.BuildOptions.StrictMode});
    if(result.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)throw new InvalidOperationException("Player build failed");
    File.WriteAllText("Builds/latest-iris.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.accepted,report.signatureVerified,
        issues=report.issues.Select(i=>i.code).Distinct().ToArray()};
}finally{
    if(string.IsNullOrEmpty(lastPath))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if(saved&&!AssetDatabase.DeleteAsset(source))throw new InvalidOperationException("Remove scene");
}
