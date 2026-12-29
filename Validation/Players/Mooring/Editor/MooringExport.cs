using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using Unity.XR.CoreUtils;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Readers;
using UnityEngine.XR.Interaction.Toolkit.Locomotion;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Movement;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Teleportation;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Turning;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Gravity;
using UnityEngine.SceneManagement;

var last=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||EditorApplication.isCompiling||EditorUtility.scriptCompilationFailed||
    !Application.dataPath.EndsWith("/.work/Unity67/Mooring/Assets",StringComparison.Ordinal)||
    last.isDirty||SceneManager.sceneCount!=1||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Mooring project required.");
var lastPath=last.path;
const string source="Assets/MooringClient.unity";
const string client="Mooring";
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
    var game=new GameObject("Client").AddComponent<MooringTrial>();
    var root=new GameObject("Origin");
    var floor=new GameObject("Floor");
    floor.transform.SetParent(root.transform,false);
    floor.transform.localPosition=Vector3.up*1.6f;
    cam.transform.SetParent(floor.transform,false);
    cam.transform.localPosition=new Vector3(.18f,0,-.06f);
    cam.transform.localRotation=Quaternion.identity;
    cam.orthographic=false;
    var origin=root.AddComponent<XROrigin>();
    origin.Origin=root;
    origin.CameraFloorOffsetObject=floor;
    origin.Camera=cam;
    origin.CameraYOffset=1.6f;
    var motor=game.controller=root.AddComponent<CharacterController>();
    motor.radius=.16f;
    motor.height=1.65f;
    motor.center=new Vector3(0,.825f,0);
    motor.skinWidth=.01f;
    motor.stepOffset=.22f;
    motor.minMoveDistance=0;
    var drive=new GameObject("Travel");
    drive.transform.SetParent(root.transform,false);
    game.motor=drive.AddComponent<XRBodyTransformer>();
    game.motor.xrOrigin=origin;
    game.motor.useCharacterControllerIfExists=true;
    game.mediator=drive.AddComponent<LocomotionMediator>();
    T Add<T>(bool active=false) where T:LocomotionProvider
    {
        var p=drive.AddComponent<T>();
        p.mediator=game.mediator;
        p.enabled=active;
        return p;
    }
    XRInputValueReader<Vector2> Stick()=>new XRInputValueReader<Vector2>("Test",XRInputValueReader.InputSourceMode.ManualValue);
    game.travel=Add<TeleportationProvider>(true);
    game.snap=Add<SnapTurnProvider>();
    game.snap.turnAmount=62;
    game.snap.debounceTime=.18f;
    game.snap.delayTime=0;
    game.snap.leftHandTurnInput=Stick();
    game.snap.rightHandTurnInput=Stick();
    game.turn=Add<ContinuousTurnProvider>();
    game.turn.turnSpeed=60;
    game.turn.leftHandTurnInput=Stick();
    game.turn.rightHandTurnInput=Stick();
    game.walk=Add<ContinuousMoveProvider>();
    game.weight=Add<GravityProvider>(true);
    game.weight.useGravity=false;
    game.walk.gravityProvider=game.weight;
    game.walk.moveSpeed=1.5f;
    game.walk.inAirControlModifier=1;
    game.walk.leftHandMoveInput=Stick();
    game.walk.rightHandMoveInput=Stick();
    saved=EditorSceneManager.SaveScene(scene,source);
    if(!saved)throw new InvalidOperationException("Cannot save");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,packageId="dev.polyspecs.tests.mooring",extension=Path.GetFullPath("Inputs/MooringTrace.js"),apiUsageFrame=-1});
    if(!report.accepted||!report.signatureVerified)
        return new{dir,report.Failed,first=report.issues.Where(i=>i.severity=="error").Take(6).ToArray()};
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=new[]{source},locationPathName=dir+"/"+client+".app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[]{"POLYSPECS_MOORING_PLAYER"},options=UnityEditor.BuildOptions.StrictMode});
    if(result.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)throw new InvalidOperationException("Player build failed");
    File.WriteAllText("Builds/latest-mooring.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.accepted,report.signatureVerified,
        issues=report.issues.Select(i=>i.code).Distinct().ToArray()};
}finally{
    if(string.IsNullOrEmpty(lastPath))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if(saved&&!AssetDatabase.DeleteAsset(source))throw new InvalidOperationException("Remove scene");
}
