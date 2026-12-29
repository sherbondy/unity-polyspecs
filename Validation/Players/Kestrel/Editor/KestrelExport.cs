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
    !Application.dataPath.EndsWith("/.work/Unity67/Kestrel/Assets",StringComparison.Ordinal)||
    last.isDirty||SceneManager.sceneCount!=1||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Kestrel project required.");
var lastPath=last.path;
const string source="Assets/KestrelClient.unity";
const string client="Kestrel";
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
    var game=new GameObject("Client").AddComponent<KestrelTrial>();
    var room=game.room=new GameObject("Room").AddComponent<XRInteractionManager>();
    XRDirectInteractor Grip(string name,bool trigger)
    {
        var hand=new GameObject(name);
        if(trigger){
            hand.transform.position=Vector3.up;
            hand.AddComponent<Rigidbody>().isKinematic=true;
        }
        var shape=hand.AddComponent<SphereCollider>();
        shape.radius=.045f;shape.isTrigger=true;
        var grip=hand.AddComponent<XRDirectInteractor>();
        grip.attachTransform=hand.transform;
        grip.interactionManager=room;
        grip.handedness=trigger?InteractorHandedness.Right:InteractorHandedness.Left;
        grip.keepSelectedTargetValid=true;
        grip.improveAccuracyWithSphereCollider=true;
        grip.physicsLayerMask=1;
        grip.physicsTriggerInteraction=QueryTriggerInteraction.Ignore;
        return grip;
    }
    game.sweep=Grip("Swept",false);
    game.trigger=Grip("Trigger",true);
    XRSimpleInteractable Pad(string name,float x,float y,int layer,bool sensor)
    {
        var pad=new GameObject(name);
        pad.transform.position=new Vector3(x,y,0);
        pad.layer=layer;
        var box=pad.AddComponent<BoxCollider>();
        box.size=Vector3.one*.07f;
        box.isTrigger=sensor;
        var t=pad.AddComponent<XRSimpleInteractable>();
        t.interactionManager=room;
        if(sensor)t.colliders.Add(box);
        t.distanceCalculationMode=XRBaseInteractable.DistanceCalculationMode.TransformPosition;
        return t;
    }
    game.a=Pad("North",.50f,0,0,false);
    game.b=Pad("South",.56f,0,0,false);
    game.c=Pad("Gate",.52f,0,9,true);
    game.pad=Pad("Lower",.5f,1,0,false);
    game.sensor=game.trigger.GetComponent<SphereCollider>();
    game.foreign=game.c.GetComponent<BoxCollider>();
    game.box=game.pad.GetComponent<BoxCollider>();
    saved=EditorSceneManager.SaveScene(scene,source);
    if(!saved)throw new InvalidOperationException("Cannot save");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,packageId="dev.polyspecs.tests.kestrel",extension=Path.GetFullPath("Inputs/KestrelTrace.js"),apiUsageFrame=-1});
    if(!report.accepted||!report.signatureVerified)
        return new{dir,report.Failed,first=report.issues.Where(i=>i.severity=="error").Take(6).ToArray()};
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=new[]{source},locationPathName=dir+"/"+client+".app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[]{"POLYSPECS_KESTREL_PLAYER"},options=UnityEditor.BuildOptions.StrictMode});
    if(result.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)throw new InvalidOperationException("Player build failed");
    File.WriteAllText("Builds/latest-kestrel.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.accepted,report.signatureVerified,
        issues=report.issues.Select(i=>i.code).Distinct().ToArray()};
}finally{
    if(string.IsNullOrEmpty(lastPath))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if(saved&&!AssetDatabase.DeleteAsset(source))throw new InvalidOperationException("Remove scene");
}
