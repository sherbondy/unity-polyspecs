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
using UnityEngine.SceneManagement;

var last=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||EditorApplication.isCompiling||EditorUtility.scriptCompilationFailed||
    !Application.dataPath.EndsWith("/.work/Unity67/Berth/Assets",StringComparison.Ordinal)||
    last.isDirty||SceneManager.sceneCount!=1||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Berth project required.");
var lastPath=last.path;
const string source="Assets/BerthClient.unity";
const string client="Berth";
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
    var game=new GameObject("Client").AddComponent<BerthTrial>();
    var room=game.room=new GameObject("Room").AddComponent<XRInteractionManager>();
    XRSocketInteractor Socket(string name,float x)
    {
        var hand=new GameObject(name);
        hand.transform.position=Vector3.right*x;
        hand.AddComponent<SphereCollider>().isTrigger=true;
        hand.AddComponent<Rigidbody>().isKinematic=true;
        var socket=hand.AddComponent<XRSocketInteractor>();
        socket.interactionManager=room;
        socket.recycleDelayTime=0;
        socket.showInteractableHoverMeshes=false;
        return socket;
    }
    game.left=Socket("Left",0);
    game.right=Socket("Right",5);
    game.left.handedness=InteractorHandedness.Left;
    game.right.handedness=InteractorHandedness.Right;
    var primary=game.group=new GameObject("Crew").AddComponent<XRInteractionGroup>();
    var nest=game.nest=new GameObject("Dock").AddComponent<XRInteractionGroup>();
    nest.interactionManager=primary.interactionManager=room;
    primary.startingGroupMembers.Add(game.left);
    primary.startingGroupMembers.Add(game.right);
    primary.AddStartingInteractionOverride(game.right,game.left);
    var obj=new GameObject("Crate");
    obj.transform.position=Vector3.right*10;
    game.main=obj.AddComponent<BoxCollider>();
    var item=game.crate=obj.AddComponent<XRSimpleInteractable>();
    item.colliders.Clear();
    item.colliders.Add(game.main);
    item.interactionManager=room;
    var cap=new GameObject("Lid");
    cap.transform.SetParent(obj.transform,false);
    game.lid=cap.AddComponent<BoxCollider>();
    var sensor=new GameObject("Sensor");
    sensor.transform.SetParent(obj.transform,false);
    game.oldSensor=sensor.AddComponent<SphereCollider>();
    game.oldSensor.isTrigger=true;
    game.snap=sensor.AddComponent<XRInteractableSnapVolume>();
    game.snap.interactableObject=item;
    game.snap.snapCollider=game.oldSensor;
    game.snap.interactionManager=room;
    var other=new GameObject("Sensor B");
    other.transform.position=Vector3.right*10;
    game.newSensor=other.AddComponent<BoxCollider>();
    game.newSensor.isTrigger=true;
    saved=EditorSceneManager.SaveScene(scene,source);
    if(!saved)throw new InvalidOperationException("Cannot save");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,packageId="dev.polyspecs.tests.berth",extension=Path.GetFullPath("Inputs/BerthTrace.js"),apiUsageFrame=-1});
    if(!report.accepted||!report.signatureVerified)
        return new{dir,report.Failed,first=report.issues.Where(i=>i.severity=="error").Take(6).ToArray()};
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=new[]{source},locationPathName=dir+"/"+client+".app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[]{"POLYSPECS_BERTH_PLAYER"},options=UnityEditor.BuildOptions.StrictMode});
    if(result.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)throw new InvalidOperationException("Player build failed");
    File.WriteAllText("Builds/latest-berth.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.accepted,report.signatureVerified,
        issues=report.issues.Select(i=>i.code).Distinct().ToArray()};
}finally{
    if(string.IsNullOrEmpty(lastPath))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if(saved&&!AssetDatabase.DeleteAsset(source))throw new InvalidOperationException("Remove scene");
}
