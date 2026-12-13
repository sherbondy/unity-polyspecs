using System;
using System.Linq;
using System.IO;
using Newtonsoft.Json;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Checks;
using PolySpecs.Editor;
using System.Reflection;
using Unity.XR.CoreUtils;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Readers;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Locomotion;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Movement;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Comfort;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Turning;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Climbing;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Teleportation;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Gravity;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Jump;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/motion-"+Guid.NewGuid().ToString("N"));

try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.motion",includeAudio=false};
    var rig=new GameObject("Origin");
    var probe=rig.AddComponent<MotionProbe>();
    var floor=new GameObject("Floor offset");
    floor.transform.SetParent(rig.transform,false);
    floor.transform.localPosition=Vector3.up*1.6f;
    cam.transform.SetParent(floor.transform,false);
    cam.transform.localPosition=new Vector3(.18f,0,-.06f);
    var space=rig.AddComponent<XROrigin>();
    space.Origin=rig;space.CameraFloorOffsetObject=floor;space.Camera=cam;space.CameraYOffset=1.6f;
    var motor=rig.AddComponent<CharacterController>();
    motor.radius=.16f;motor.height=1.65f;motor.center=new Vector3(0,.825f,0);
    motor.skinWidth=.01f;motor.stepOffset=.22f;motor.minMoveDistance=0;
    var motion=new GameObject("Locomotion");
    motion.transform.SetParent(rig.transform,false);
    var body=motion.AddComponent<XRBodyTransformer>();body.xrOrigin=space;body.useCharacterControllerIfExists=true;
    var mediator=motion.AddComponent<LocomotionMediator>();
    T Provider<T>()where T:LocomotionProvider{
        var p=motion.AddComponent<T>();
        p.mediator=mediator;
        return p;
    }
    XRInputValueReader<Vector2> Stick(string key)=>new XRInputValueReader<Vector2>(key,XRInputValueReader.InputSourceMode.ManualValue);
    XRInputButtonReader Press()=>new XRInputButtonReader{inputSourceMode=XRInputButtonReader.InputSourceMode.ManualValue};
    var gravity=probe.gravity=Provider<GravityProvider>();
    gravity.useGravity=true;
    var move=probe.step=Provider<ScaledMove>();
    var hood=GameObject.CreatePrimitive(PrimitiveType.Quad);
    hood.name="Comfort";
    UnityEngine.Object.DestroyImmediate(hood.GetComponent<Collider>());
    hood.transform.SetParent(cam.transform,false);
    hood.transform.localPosition=Vector3.forward*.2f;
    var vignette=hood.AddComponent<TunnelingVignetteController>();
    vignette.defaultParameters=new VignetteParameters{apertureSize=.48f,featheringEffect=.22f,
        vignetteColor=Color.black,vignetteColorBlend=Color.blue,easeInTime=.12f,easeOutTime=.18f};
    vignette.locomotionVignetteProviders=new System.Collections.Generic.List<LocomotionVignetteProvider>{
        new LocomotionVignetteProvider{enabled=true,locomotionProvider=move}
    };
    move.moveSpeed=2;move.gravityProvider=gravity;move.inAirControlModifier=1;
    move.leftHandMoveInput=Stick("Left");move.rightHandMoveInput=Stick("Right");
    var snap=probe.snap=Provider<SnapTurnProvider>();
    snap.rightHandTurnInput=Stick("Right");snap.leftHandTurnInput=Stick("Left");
    snap.turnAmount=90;snap.debounceTime=.3f;snap.delayTime=.08f;
    var smooth=Provider<ContinuousTurnProvider>();
    smooth.rightHandTurnInput=Stick("Right");smooth.leftHandTurnInput=Stick("Left");
    smooth.turnSpeed=60;
    var jump=probe.jump=Provider<JumpProvider>();
    jump.gravityProvider=gravity;jump.jumpInput=Press();jump.jumpHeight=.7f;jump.variableHeightJump=false;
    var climb=Provider<ClimbProvider>();climb.gravityProvider=gravity;
    climb.climbSettings=new ClimbSettingsDatumProperty(new ClimbSettings{allowFreeXMovement=false,allowFreeYMovement=true,allowFreeZMovement=false});
    GrabMoveProvider Pull(string name,float x){
        var hand=new GameObject(name);
        hand.transform.SetParent(rig.transform,false);
        hand.transform.localPosition=new Vector3(x,1.3f,.35f);
        var provider=hand.AddComponent<GrabMoveProvider>();provider.mediator=mediator;
        provider.controllerTransform=hand.transform;provider.grabMoveInput=Press();
        provider.gravityProvider=gravity;provider.enableFreeXMovement=true;provider.enableFreeYMovement=true;
        return provider;
    }
    var pair=Provider<TwoHandedGrabMoveProvider>();
    pair.leftGrabMoveProvider=Pull("Left",-.2f);pair.rightGrabMoveProvider=Pull("Right",.2f);
    pair.requireTwoHandsForTranslation=false;pair.enableRotation=true;pair.enableScaling=true;
    pair.maximumScale=2;pair.minimumScale=.5f;pair.gravityProvider=gravity;
    var ground=new GameObject("Ground").AddComponent<BoxCollider>();
    ground.transform.position=new Vector3(0,-.25f,0);ground.size=new Vector3(8,.5f,8);
    var wall=new GameObject("Rail").AddComponent<BoxCollider>();
    wall.transform.position=new Vector3(0,.8f,2);wall.size=new Vector3(6,1.6f,.08f);
    var manager=new GameObject("Manager").AddComponent<XRInteractionManager>();
    var ray=new GameObject("Right ray").AddComponent<XRRayInteractor>();
    ray.transform.SetParent(floor.transform,false);ray.handedness=InteractorHandedness.Right;ray.maxRaycastDistance=5;
    var block=GameObject.CreatePrimitive(PrimitiveType.Cube);
    block.name="Track";block.transform.position=new Vector3(.4f,1.35f,.6f);block.transform.localScale=.3f*Vector3.one;
    var grab=block.AddComponent<XRGrabInteractable>();
    grab.movementType=XRBaseInteractable.MovementType.Instantaneous;
    grab.useDynamicAttach=true;grab.throwOnDetach=false;
    // Measure the custom transformer's output immediately. The separate
    // grab trajectory fixture covers nonzero easing and smoothing.
    grab.attachEaseInTime=0;
    block.GetComponent<Rigidbody>().isKinematic=true;
    probe.constraint=block.AddComponent<TravelLock>();
    grab.startingSingleGrabTransformers.Add(probe.constraint);
    var rung=GameObject.CreatePrimitive(PrimitiveType.Cube);
    rung.name="Rung";rung.transform.position=new Vector3(-.4f,1.36f,.75f);rung.transform.localScale=new Vector3(.34f,.1f,.12f);
    var handle=rung.AddComponent<ClimbInteractable>();
    rung.GetComponent<Rigidbody>().isKinematic=true;
    handle.climbProvider=climb;handle.filterInteractionByDistance=false;handle.climbTransform=rung.transform;
    handle.climbSettingsOverride=climb.climbSettings;
    var assistance=new GameObject("Climb assist").AddComponent<ClimbTeleportInteractor>();
    assistance.climbProvider=climb;
    var teleport=Provider<TeleportationProvider>();teleport.delayTime=.04f;
    var landing=new GameObject("Climb landing").transform;landing.position=new Vector3(1,0,1);
    var zone=new GameObject("Climb volume");zone.transform.position=Vector3.left*5;
    zone.AddComponent<BoxCollider>();
    var volume=zone.AddComponent<TeleportationMultiAnchorVolume>();
    volume.anchorTransforms.Add(landing);
    volume.teleportationProvider=teleport;
    handle.climbAssistanceTeleportVolume=volume;
    assistance.enabled=false;
    opts.extension=Path.GetFullPath("../Validation/Interop/MotionTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{report.Failed,issues=report.issues.Where(x=>x.severity=="error").Take(6).ToList()};
    File.WriteAllText("Builds/latest-motion.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);

}
