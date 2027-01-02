using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.XR.Content.Interaction;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Readers;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Locomotion;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Movement;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Turning;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Gravity;
using UnityEngine.XR.Interaction.Toolkit.Samples.StarterAssets;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    (!Application.dataPath.EndsWith("/.work/Unity67/Treadle/Assets", StringComparison.Ordinal) &&
     !Application.dataPath.EndsWith("/.work/Unity67/HandsetTrials/Assets", StringComparison.Ordinal)) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Treadle project.");
var lastPath = last.path;
const string source = "Assets/TreadleClient.unity";
const string client="Treadle";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
try
{
    var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
    var camera = new GameObject("Main Camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    camera.transform.position = new Vector3(0, 0, -10);
    var trial = new GameObject("Client").AddComponent<TreadleTrial>();
    var root=new GameObject("Origin");
    var floor=new GameObject("Floor");
    floor.transform.SetParent(root.transform,false);
    camera.transform.SetParent(floor.transform,false);
    var origin=root.AddComponent<Unity.XR.CoreUtils.XROrigin>();
    origin.Origin=root;
    origin.CameraFloorOffsetObject=floor;
    origin.Camera=camera;
    origin.CameraYOffset=1.5f;
    camera.transform.localPosition=Vector3.zero;
    trial.origin=root.transform;
    var room=new GameObject("Room").AddComponent<XRInteractionManager>();

    var motor=new GameObject("Travel");
    motor.transform.SetParent(root.transform,false);
    var body=motor.AddComponent<XRBodyTransformer>();
    body.xrOrigin=origin;
    body.useCharacterControllerIfExists=false;
    var mediator=motor.AddComponent<LocomotionMediator>();
    T Add<T>() where T:LocomotionProvider
    {
        var provider=motor.AddComponent<T>();
        provider.mediator=mediator;
        return provider;
    }
    XRInputValueReader<Vector2> Stick()=>new XRInputValueReader<Vector2>("Test",XRInputValueReader.InputSourceMode.ManualValue);
    var gravity=Add<GravityProvider>();
    gravity.useGravity=false;
    var walk=Add<DynamicMoveProvider>();
    walk.gravityProvider=gravity;
    walk.moveSpeed=1.5f;
    walk.leftHandMoveInput=Stick();
    walk.rightHandMoveInput=Stick();
    walk.headTransform=camera.transform;
    var spin=Add<ContinuousTurnProvider>();
    spin.leftHandTurnInput=Stick();
    spin.rightHandTurnInput=Stick();
    var snap=Add<SnapTurnProvider>();
    snap.leftHandTurnInput=Stick();
    snap.rightHandTurnInput=Stick();
    var pair=Add<TwoHandedGrabMoveProvider>();
    pair.overrideSharedSettingsOnInit=false;
    pair.gravityProvider=gravity;
    var controls=trial.controls=motor.AddComponent<LocomotionManager>();
    controls.dynamicMoveProvider=walk;
    controls.twoHandedGrabMoveProvider=pair;
    controls.smoothTurnProvider=spin;
    controls.snapTurnProvider=snap;
    controls.gravityProvider=gravity;

    const string actionPath="Assets/Treadle/Motion.inputactions";
    if(!File.Exists(actionPath))
    {
        var actions=ScriptableObject.CreateInstance<InputActionAsset>();
        foreach(var side in new[]{"Left","Right"})
        {
            var map=actions.AddActionMap(side);
            foreach(var kind in new[]{"Move","Turn","SnapTurn","TeleportMode","TeleportModeCancel"})
                map.AddAction(kind,kind.StartsWith("Teleport")?InputActionType.Button:InputActionType.Value);
        }
        File.WriteAllText(actionPath,actions.ToJson());
        UnityEngine.Object.DestroyImmediate(actions);
        AssetDatabase.ImportAsset(actionPath,ImportAssetOptions.ForceSynchronousImport);
    }
    var refs=AssetDatabase.LoadAllAssetsAtPath(actionPath).OfType<InputActionReference>().ToArray();
    InputActionReference ActionFor(string side,string name)=>refs.First(r=>r.action!=null&&r.action.name==name&&r.action.actionMap.name==side);
    void Assign(Component script,string field,UnityEngine.Object value)
    {
        using(var serialized=new SerializedObject(script))
        {
            serialized.FindProperty(field).objectReferenceValue=value;
            serialized.ApplyModifiedPropertiesWithoutUndo();
        }
    }
    GrabMoveProvider Grip(string side,float x, out ControllerInputActionManager input)
    {
        var hand=new GameObject(side);
        hand.transform.SetParent(motor.transform,false);
        hand.transform.localPosition=new Vector3(x,1.3f,.35f);
        hand.transform.localRotation=Quaternion.Euler(0,x*120f,0);
        var beam=hand.AddComponent<XRRayInteractor>();
        beam.interactionManager=room;
        beam.enableUIInteraction=false;
        beam.handedness=x<0?InteractorHandedness.Left:InteractorHandedness.Right;
        var provider=hand.AddComponent<GrabMoveProvider>();
        provider.mediator=mediator;
        provider.controllerTransform=hand.transform;
        provider.grabMoveInput=new XRInputButtonReader{inputSourceMode=XRInputButtonReader.InputSourceMode.ManualValue};
        provider.enableMoveWhileSelecting=true;
        provider.gravityProvider=gravity;
        input=hand.AddComponent<ControllerInputActionManager>();
        Assign(input,"m_RayInteractor",beam);
        foreach(var field in new[]{"Move","Turn","SnapTurn","TeleportMode","TeleportModeCancel"})
            Assign(input,"m_"+field,ActionFor(side,field));
        Assign(controls,"m_"+side+"HandManager",input);
        return provider;
    }
    pair.leftGrabMoveProvider=Grip("Left",-.3f,out trial.left);
    pair.rightGrabMoveProvider=Grip("Right",.3f,out trial.right);
    walk.leftControllerTransform=trial.left.transform;
    walk.rightControllerTransform=trial.right.transform;
    trial.switches=new[]{"Move","Turn","SnapTurn","TeleportMode","TeleportModeCancel"}.SelectMany(k=>new[]{ActionFor("Left",k),ActionFor("Right",k)}).ToArray();
    trial.comfort=new GameObject("Comfort");
    Assign(controls,"m_ComfortMode",trial.comfort);
    controls.useGravity=false;
    controls.enableGrabMovement=false;
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/TreadleTrace.js"), apiUsageFrame = -1,
        gameView = false
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_TREADLE_PLAYER" },
        options = UnityEditor.BuildOptions.StrictMode
    });
    if (result.summary.result != UnityEditor.Build.Reporting.BuildResult.Succeeded)
        throw new InvalidOperationException("Reference player failed.");
    File.WriteAllText("Builds/latest-" + client.ToLowerInvariant() + ".txt", dir);
    return new { dir, report.methods, report.packageBytes, report.accepted, report.signatureVerified,
        report.objects, report.triangles, report.textures,
        issues = report.issues.Select(i => i.code).Distinct().ToArray() };
}
finally
{
    if (string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
