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
using UnityEngine.XR.Interaction.Toolkit.Filtering;
using UnityEngine.SceneManagement;

var last=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||EditorApplication.isCompiling||EditorUtility.scriptCompilationFailed||
    !Application.dataPath.EndsWith("/.work/Unity67/Thimble/Assets",StringComparison.Ordinal)||
    last.isDirty||SceneManager.sceneCount!=1||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Thimble project required.");
var lastPath=last.path;
const string source="Assets/ThimbleClient.unity";
const string client="Thimble";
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
    var game=new GameObject("Client").AddComponent<ThimbleTrial>();
    var room=game.room=new GameObject("Room").AddComponent<XRInteractionManager>();
    var pen=new GameObject("Pen");
    pen.transform.position=Vector3.forward*.78f;
    var tip=game.tip=pen.AddComponent<XRPokeInteractor>();
    tip.attachTransform=pen.transform;
    tip.interactionManager=room;
    tip.handedness=InteractorHandedness.Right;
    tip.enableUIInteraction=false;
    tip.requirePokeFilter=true;
    tip.keepSelectedTargetValid=true;
    tip.pokeHoverRadius=.1f;
    tip.pokeInteractionOffset=.012f;
    tip.pokeDepth=.14f;
    tip.physicsLayerMask=1;
    tip.physicsTriggerInteraction=QueryTriggerInteraction.Ignore;
    XRSimpleInteractable Pad(string title,float x)
    {
        var node=new GameObject(title);
        node.transform.position=new Vector3(x,0,1);
        node.AddComponent<BoxCollider>().size=new Vector3(.25f,.25f,.06f);
        var target=node.AddComponent<XRSimpleInteractable>();
        target.interactionManager=room;
        return target;
    }
    game.pad=Pad("Switch",0);
    game.unfiltered=Pad("Control",.45f);
    game.surface=game.pad.GetComponent<BoxCollider>();
    var guard=game.filter=game.pad.gameObject.AddComponent<XRPokeFilter>();
    guard.pokeInteractable=game.pad;
    guard.pokeCollider=game.surface;
    saved=EditorSceneManager.SaveScene(scene,source);
    if(!saved)throw new InvalidOperationException("Cannot save");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,packageId="dev.polyspecs.tests.thimble",extension=Path.GetFullPath("Inputs/ThimbleTrace.js"),apiUsageFrame=-1});
    if(!report.accepted||!report.signatureVerified)
        return new{dir,report.Failed,first=report.issues.Where(i=>i.severity=="error").Take(6).ToArray()};
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=new[]{source},locationPathName=dir+"/"+client+".app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[]{"POLYSPECS_THIMBLE_PLAYER"},options=UnityEditor.BuildOptions.StrictMode});
    if(result.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)throw new InvalidOperationException("Player build failed");
    File.WriteAllText("Builds/latest-thimble.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.accepted,report.signatureVerified,
        issues=report.issues.Select(i=>i.code).Distinct().ToArray()};
}finally{
    if(string.IsNullOrEmpty(lastPath))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if(saved&&!AssetDatabase.DeleteAsset(source))throw new InvalidOperationException("Remove scene");
}
