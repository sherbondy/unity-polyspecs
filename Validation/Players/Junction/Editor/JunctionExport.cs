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
    !Application.dataPath.EndsWith("/.work/Unity67/Junction/Assets",StringComparison.Ordinal)||
    last.isDirty||SceneManager.sceneCount!=1||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Junction project required.");
var lastPath=last.path;
const string source="Assets/JunctionClient.unity";
const string client="Junction";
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
    var game=new GameObject("Client").AddComponent<JunctionTrial>();
    var root=new GameObject("Room");
    var room=game.first=root.AddComponent<XRInteractionManager>();
    game.second=new GameObject("Staging").AddComponent<XRInteractionManager>();
    game.second.enabled=false;
    game.group=new GameObject("Crew").AddComponent<XRInteractionGroup>();
    game.group.interactionManager=room;
    var hand=new GameObject("Socket");
    hand.transform.position=Vector3.up;
    hand.AddComponent<SphereCollider>().isTrigger=true;
    hand.AddComponent<Rigidbody>().isKinematic=true;
    game.socket=hand.AddComponent<XRSocketInteractor>();
    game.socket.interactionManager=room;
    game.socket.handedness=InteractorHandedness.Left;
    game.group.startingGroupMembers.Add(game.socket);
    XRSimpleInteractable Make(string name,float x)
    {
        var o=new GameObject(name);
        o.transform.position=Vector3.right*x;
        var shape=o.AddComponent<BoxCollider>();
        var item=o.AddComponent<XRSimpleInteractable>();
        item.colliders.Clear();
        item.colliders.Add(shape);
        item.interactionManager=room;
        return item;
    }
    game.parent=Make("Pack",2);
    game.tool=Make("Tool",4);
    game.child=Make("Handle",6);
    game.child.transform.SetParent(game.parent.transform,true);
    game.child.autoFindParentInteractableInHierarchy=true;
    var volume=new GameObject("Snap");
    volume.transform.position=game.tool.transform.position;
    volume.transform.SetParent(game.tool.transform,true);
    var sensor=volume.AddComponent<SphereCollider>();
    sensor.radius=.7f;
    sensor.isTrigger=true;
    game.snap=volume.AddComponent<XRInteractableSnapVolume>();
    game.snap.interactableObject=game.tool;
    game.snap.snapCollider=sensor;
    game.snap.interactionManager=room;
    saved=EditorSceneManager.SaveScene(scene,source);
    if(!saved)throw new InvalidOperationException("Cannot save");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,packageId="dev.polyspecs.tests.junction",extension=Path.GetFullPath("Inputs/JunctionTrace.js"),apiUsageFrame=-1});
    if(!report.accepted||!report.signatureVerified)
        return new{dir,report.Failed,first=report.issues.Where(i=>i.severity=="error").Take(6).ToArray()};
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=new[]{source},locationPathName=dir+"/"+client+".app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[]{"POLYSPECS_JUNCTION_PLAYER"},options=UnityEditor.BuildOptions.StrictMode});
    if(result.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)throw new InvalidOperationException("Player build failed");
    File.WriteAllText("Builds/latest-junction.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.accepted,report.signatureVerified,
        issues=report.issues.Select(i=>i.code).Distinct().ToArray()};
}finally{
    if(string.IsNullOrEmpty(lastPath))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if(saved&&!AssetDatabase.DeleteAsset(source))throw new InvalidOperationException("Remove scene");
}
