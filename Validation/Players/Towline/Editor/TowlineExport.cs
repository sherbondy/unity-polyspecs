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
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Climbing;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Jump;
using UnityEngine.SceneManagement;

var last=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||EditorApplication.isCompiling||EditorUtility.scriptCompilationFailed||
    !Application.dataPath.EndsWith("/.work/Unity67/Towline/Assets",StringComparison.Ordinal)||
    last.isDirty||SceneManager.sceneCount!=1||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Towline project required.");
var lastPath=last.path;
const string source="Assets/TowlineClient.unity";
const string client="Towline";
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
    var game=new GameObject("Client").AddComponent<TowlineTrial>();
    var root=new GameObject("Origin");
    root.layer=2; // The ground query must not hit the rig itself.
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
    game.motor.useCharacterControllerIfExists=false;
    game.gravity=Add<GravityProvider>(true);
    game.gravity.useGravity=false;
    game.jump=Add<JumpProvider>(true);
    game.jump.gravityProvider=game.gravity;
    game.jump.jumpHeight=.8f;
    game.jump.variableHeightJump=false;
    game.jump.disableGravityDuringJump=true;
    game.jump.inAirJumpCount=0;
    game.jump.jumpForgivenessWindow=0;
    XRInputButtonReader Press()=>new XRInputButtonReader{inputSourceMode=XRInputButtonReader.InputSourceMode.ManualValue};
    game.jump.jumpInput=Press();
    game.climb=Add<ClimbProvider>(true);
    game.climb.gravityProvider=game.gravity;
    game.climb.enableGravityOnClimbEnd=true;
    game.climb.climbSettings=new ClimbSettingsDatumProperty(new ClimbSettings{
        allowFreeXMovement=false,allowFreeYMovement=true,allowFreeZMovement=false});
    GrabMoveProvider Grab(string name,float x)
    {
        var hand=new GameObject(name);
        hand.transform.SetParent(drive.transform,false);
        hand.transform.localPosition=new Vector3(x,1.3f,.35f);
        var provider=hand.AddComponent<GrabMoveProvider>();
        provider.mediator=game.mediator;
        provider.controllerTransform=hand.transform;
        provider.grabMoveInput=Press();
        provider.enableMoveWhileSelecting=true;
        provider.gravityProvider=game.gravity;
        return provider;
    }
    game.left=Grab("Left",-.2f);
    game.right=Grab("Right",.2f);
    game.pair=Add<TwoHandedGrabMoveProvider>(true);
    game.pair.leftGrabMoveProvider=game.left;
    game.pair.rightGrabMoveProvider=game.right;
    game.pair.gravityProvider=game.gravity;
    game.pair.overrideSharedSettingsOnInit=false;
    game.pair.requireTwoHandsForTranslation=false;
    game.pair.enableRotation=true;
    game.pair.enableScaling=true;
    game.pair.enableFreeXMovement=true;
    game.pair.enableFreeYMovement=true;
    game.pair.enableFreeZMovement=true;
    game.pair.minimumScale=.7f;
    game.pair.maximumScale=1.5f;
    var ground=new GameObject("Ground").AddComponent<BoxCollider>();
    ground.transform.position=Vector3.down*.25f;
    ground.size=new Vector3(8,.5f,8);
    var manager=new GameObject("Manager").AddComponent<XRInteractionManager>();
    XRRayInteractor Ray(GrabMoveProvider provider,InteractorHandedness side)
    {
        var ray=new GameObject("Pointer "+side).AddComponent<XRRayInteractor>();
        ray.transform.SetParent(provider.controllerTransform,false);
        ray.handedness=side;
        ray.enabled=false;
        ray.interactionManager=manager;
        return ray;
    }
    game.first=Ray(game.left,InteractorHandedness.Left);
    game.second=Ray(game.right,InteractorHandedness.Right);
    var target=new GameObject("Rung");
    target.transform.position=new Vector3(.3f,1.4f,1.8f);
    var shape=target.AddComponent<BoxCollider>();
    shape.size=new Vector3(.3f,.1f,.1f);
    game.rung=target.AddComponent<ClimbInteractable>();
    game.rung.interactionManager=manager;
    game.rung.climbSettingsOverride=new ClimbSettingsDatumProperty((ClimbSettingsDatum)null);
    game.rung.climbProvider=game.climb;
    game.rung.climbTransform=target.transform;
    game.rung.colliders.Add(shape);
    saved=EditorSceneManager.SaveScene(scene,source);
    if(!saved)throw new InvalidOperationException("Cannot save");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,packageId="dev.polyspecs.tests.towline",extension=Path.GetFullPath("Inputs/TowlineTrace.js"),apiUsageFrame=-1});
    if(!report.accepted||!report.signatureVerified)
        return new{dir,report.Failed,first=report.issues.Where(i=>i.severity=="error").Take(6).ToArray()};
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=new[]{source},locationPathName=dir+"/"+client+".app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[]{"POLYSPECS_TOWLINE_PLAYER"},options=UnityEditor.BuildOptions.StrictMode});
    if(result.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)throw new InvalidOperationException("Player build failed");
    File.WriteAllText("Builds/latest-towline.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.accepted,report.signatureVerified,
        issues=report.issues.Select(i=>i.code).Distinct().ToArray()};
}finally{
    if(string.IsNullOrEmpty(lastPath))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if(saved&&!AssetDatabase.DeleteAsset(source))throw new InvalidOperationException("Remove scene");
}
