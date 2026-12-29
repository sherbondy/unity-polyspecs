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
    !Application.dataPath.EndsWith("/.work/Unity67/Prism/Assets",StringComparison.Ordinal)||
    last.isDirty||SceneManager.sceneCount!=1||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Prism project required.");
var lastPath=last.path;
const string source="Assets/PrismClient.unity";
const string client="Prism";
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
    var game=new GameObject("Client").AddComponent<PrismTrial>();
    cam.orthographic=false;
    cam.transform.SetPositionAndRotation(new Vector3(0,0,-2),Quaternion.identity);
    var room=game.room=new GameObject("Room").AddComponent<XRInteractionManager>();
    var pen=game.pen=new GameObject("Pointer").AddComponent<XRRayInteractor>();
    pen.interactionManager=room;
    pen.referenceFrame=room.transform;
    pen.rayOriginTransform=pen.transform;
    var socket=new GameObject("Attach").transform;
    socket.SetParent(pen.transform,false);
    pen.attachTransform=socket;
    pen.handedness=InteractorHandedness.Right;
    pen.enableUIInteraction=false;
    pen.blendVisualLinePoints=false;
    pen.selectInput.inputSourceMode=XRInputButtonReader.InputSourceMode.ManualValue;
    pen.activateInput.inputSourceMode=XRInputButtonReader.InputSourceMode.ManualValue;
    pen.maxRaycastDistance=5;
    pen.sampleFrequency=14;
    pen.raycastMask=1;
    pen.raycastTriggerInteraction=QueryTriggerInteraction.Ignore;
    pen.raycastSnapVolumeInteraction=XRRayInteractor.QuerySnapVolumeInteraction.Ignore;
    pen.hitClosestOnly=true;
    XRSimpleInteractable Pad(string title,float distance){
        var box=new GameObject(title).AddComponent<BoxCollider>();
        box.transform.position=Vector3.forward*distance;
        box.size=Vector3.one*.5f;
        var item=box.gameObject.AddComponent<XRSimpleInteractable>();
        item.interactionManager=room;
        return item;
    }
    game.nearPad=Pad("Near",1f);
    game.farPad=Pad("Far",3f);
    game.blocker=new GameObject("Blocker").AddComponent<BoxCollider>();
    game.blocker.size=new Vector3(.3f,.4f,.02f);
    game.blocker.transform.position=new Vector3(0,0,.4f);
    game.blocker.enabled=false;
    game.zero=new GameObject("Dot").AddComponent<SphereCollider>();
    game.zero.transform.position=new Vector3(2f,0,1f);
    game.zero.radius=0f;
    game.zero.isTrigger=true;
    game.zero.gameObject.layer=2;
    saved=EditorSceneManager.SaveScene(scene,source);
    if(!saved)throw new InvalidOperationException("Cannot save");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,packageId="dev.polyspecs.tests.prism",extension=Path.GetFullPath("Inputs/PrismTrace.js"),apiUsageFrame=-1});
    if(!report.accepted||!report.signatureVerified)
        return new{dir,report.Failed,first=report.issues.Where(i=>i.severity=="error").Take(6).ToArray()};
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=new[]{source},locationPathName=dir+"/"+client+".app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[]{"POLYSPECS_PRISM_PLAYER"},options=UnityEditor.BuildOptions.StrictMode});
    if(result.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)throw new InvalidOperationException("Player build failed");
    File.WriteAllText("Builds/latest-prism.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.accepted,report.signatureVerified,
        issues=report.issues.Select(i=>i.code).Distinct().ToArray()};
}finally{
    if(string.IsNullOrEmpty(lastPath))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if(saved&&!AssetDatabase.DeleteAsset(source))throw new InvalidOperationException("Remove scene");
}
