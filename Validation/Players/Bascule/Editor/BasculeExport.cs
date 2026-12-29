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
using UnityEngine.XR.Interaction.Toolkit.Attachment;
using UnityEngine.XR.Interaction.Toolkit.Interactors.Casters;
using UnityEngine.XR.Interaction.Toolkit.Interactors.Visuals;
using UnityEngine.SceneManagement;

var last=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||EditorApplication.isCompiling||EditorUtility.scriptCompilationFailed||
    !Application.dataPath.EndsWith("/.work/Unity67/Bascule/Assets",StringComparison.Ordinal)||
    last.isDirty||SceneManager.sceneCount!=1||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Bascule project required.");
var lastPath=last.path;
const string source="Assets/BasculeClient.unity";
const string client="Bascule";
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
    var game=new GameObject("Client").AddComponent<BasculeTrial>();
    cam.orthographic=false;
    cam.transform.SetPositionAndRotation(new Vector3(0,0,-2),Quaternion.identity);
    var root=new GameObject("Origin");
    var floor=new GameObject("Floor");
    floor.transform.SetParent(root.transform,false);
    cam.transform.SetParent(floor.transform,false);
    var origin=root.AddComponent<Unity.XR.CoreUtils.XROrigin>();
    origin.Origin=root;
    origin.CameraFloorOffsetObject=floor;
    origin.Camera=cam;
    origin.CameraYOffset=0;
    var room=game.room=new GameObject("Room").AddComponent<XRInteractionManager>();
    var hand=new GameObject("Pointer");
    var grip=game.grip=new GameObject("Grip").transform;
    grip.SetParent(hand.transform,false);
    grip.localPosition=new Vector3(.04f,0,.03f);
    var controller=game.anchor=hand.AddComponent<InteractionAttachController>();
    controller.transformToFollow=grip;
    controller.useDistanceBasedVelocityScaling=false;
    controller.useMomentum=false;
    controller.smoothOffset=false;
    controller.motionStabilizationMode=MotionStabilizationMode.Never;
    var sphere=game.near=hand.AddComponent<SphereInteractionCaster>();
    sphere.castOrigin=grip;
    sphere.enableStabilization=false;
    sphere.physicsLayerMask=1;
    sphere.castRadius=.055f;
    var line=game.ray=hand.AddComponent<CurveInteractionCaster>();
    line.castOrigin=hand.transform;
    line.enableStabilization=false;
    line.raycastMask=1;
    line.castDistance=5;
    var pen=game.pen=hand.AddComponent<NearFarInteractor>();
    pen.interactionManager=room;
    pen.handedness=InteractorHandedness.Right;
    pen.enableUIInteraction=false;
    pen.interactionAttachController=controller;
    pen.nearInteractionCaster=sphere;
    pen.farInteractionCaster=line;
    pen.selectInput.inputSourceMode=XRInputButtonReader.InputSourceMode.ManualValue;
    XRSimpleInteractable Pad(string title,float distance){
        var box=new GameObject(title).AddComponent<BoxCollider>();
        box.transform.position=Vector3.forward*distance;
        box.size=Vector3.one*.5f;
        var item=box.gameObject.AddComponent<XRSimpleInteractable>();
        item.interactionManager=room;
        return item;
    }
    game.pad=Pad("Pad",1f);
    game.button=Pad("Button",3f);
    saved=EditorSceneManager.SaveScene(scene,source);
    if(!saved)throw new InvalidOperationException("Cannot save");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,packageId="dev.polyspecs.tests.bascule",extension=Path.GetFullPath("Inputs/BasculeTrace.js"),apiUsageFrame=-1});
    if(!report.accepted||!report.signatureVerified)
        return new{dir,report.Failed,first=report.issues.Where(i=>i.severity=="error").Take(6).ToArray()};
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=new[]{source},locationPathName=dir+"/"+client+".app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[]{"POLYSPECS_BASCULE_PLAYER"},options=UnityEditor.BuildOptions.StrictMode});
    if(result.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)throw new InvalidOperationException("Player build failed");
    File.WriteAllText("Builds/latest-bascule.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.accepted,report.signatureVerified,
        issues=report.issues.Select(i=>i.code).Distinct().ToArray()};
}finally{
    if(string.IsNullOrEmpty(lastPath))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if(saved&&!AssetDatabase.DeleteAsset(source))throw new InvalidOperationException("Remove scene");
}
