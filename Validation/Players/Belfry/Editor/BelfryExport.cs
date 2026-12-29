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

using UnityEngine.XR.Interaction.Toolkit.Transformers;
using Mode=UnityEngine.XR.Interaction.Toolkit.Interactables.XRBaseInteractable.MovementType;
using Phase=UnityEngine.XR.Interaction.Toolkit.XRInteractionUpdateOrder.UpdatePhase;using UnityEngine.SceneManagement;

var last=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||EditorApplication.isCompiling||EditorUtility.scriptCompilationFailed||
    !Application.dataPath.EndsWith("/.work/Unity67/Belfry/Assets",StringComparison.Ordinal)||
    last.isDirty||SceneManager.sceneCount!=1||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Belfry project required.");
var lastPath=last.path;
const string source="Assets/BelfryClient.unity";
const string client="Belfry";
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
    var game=new GameObject("Client").AddComponent<BelfryTrial>();
    var room=game.room=new GameObject("Room").AddComponent<XRInteractionManager>();
    XRDirectInteractor Gripper(string name,float x,InteractorHandedness side)
    {
        var hand=new GameObject(name);
        hand.transform.position=Vector3.right*x;
        var sensor=hand.AddComponent<SphereCollider>();
        sensor.radius=.01f;
        sensor.center=Vector3.up;
        sensor.isTrigger=true;
        hand.AddComponent<Rigidbody>().isKinematic=true;
        var grip=hand.AddComponent<XRDirectInteractor>();
        grip.attachTransform=hand.transform;
        grip.interactionManager=room;
        grip.handedness=side;
        grip.keepSelectedTargetValid=true;
        return grip;
    }
    game.left=Gripper("Left",1.4f,InteractorHandedness.Left);
    game.right=Gripper("Right",1.6f,InteractorHandedness.Right);
    game.stand=new GameObject("Base").transform;
    game.stand.position=new Vector3(1.5f,0f,0f);
    var bar=new GameObject("Handle");
    bar.transform.SetParent(game.stand,false);
    bar.AddComponent<BoxCollider>().size=.25f*Vector3.one;
    var rb=game.body=bar.AddComponent<Rigidbody>();
    rb.useGravity=false;
    rb.angularDamping=0;
    var item=game.item=bar.AddComponent<XRGrabInteractable>();
    item.interactionManager=room;
    game.art=new GameObject("Art").transform;
    game.art.SetParent(bar.transform,false);
    game.art.localPosition=Vector3.up*.1f;
    game.fixedGrip=new GameObject("Secondary").transform;
    game.fixedGrip.SetParent(bar.transform,false);
    game.fixedGrip.localPosition=Vector3.right*.1f;
    item.predictedVisualsTransform=game.art;
    item.selectMode=InteractableSelectMode.Multiple;
    item.movementType=XRBaseInteractable.MovementType.Instantaneous;
    item.useDynamicAttach=true;
    item.reinitializeDynamicAttachEverySingleGrab=true;
    item.trackScale=true;
    item.attachEaseInTime=0;
    item.snapToColliderVolume=false;
    item.throwSmoothingCurve=AnimationCurve.Constant(0,1,1);
    item.throwSmoothingDuration=.25f;
    item.throwOnDetach=true;
    item.throwVelocityScale=1.5f;
    item.throwAngularVelocityScale=1;
    item.unparentTransformOnGrab=true;
    item.retainTransformParent=true;
    saved=EditorSceneManager.SaveScene(scene,source);
    if(!saved)throw new InvalidOperationException("Cannot save");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,packageId="dev.polyspecs.tests.belfry",extension=Path.GetFullPath("Inputs/BelfryTrace.js"),apiUsageFrame=-1});
    if(!report.accepted||!report.signatureVerified)
        return new{dir,report.Failed,first=report.issues.Where(i=>i.severity=="error").Take(6).ToArray()};
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=new[]{source},locationPathName=dir+"/"+client+".app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[]{"POLYSPECS_BELFRY_PLAYER"},options=UnityEditor.BuildOptions.StrictMode});
    if(result.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)throw new InvalidOperationException("Player build failed");
    File.WriteAllText("Builds/latest-belfry.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.accepted,report.signatureVerified,
        issues=report.issues.Select(i=>i.code).Distinct().ToArray()};
}finally{
    if(string.IsNullOrEmpty(lastPath))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if(saved&&!AssetDatabase.DeleteAsset(source))throw new InvalidOperationException("Remove scene");
}
