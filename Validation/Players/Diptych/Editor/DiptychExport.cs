using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.XR.Content.Interaction;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.AffordanceSystem.State;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Locomotion;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Teleportation;
using UnityEngine.XR.Interaction.Toolkit.Samples.StarterAssets;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    (!Application.dataPath.EndsWith("/.work/Unity67/Diptych/Assets", StringComparison.Ordinal) &&
     !Application.dataPath.EndsWith("/.work/Unity67/HandsetTrials/Assets", StringComparison.Ordinal)) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Diptych project.");
var lastPath = last.path;
const string source = "Assets/DiptychClient.unity";
const string client="Diptych";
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
    var trial = new GameObject("Client").AddComponent<DiptychTrial>();
    var root=new GameObject("Origin");
    var floor=new GameObject("Floor");
    floor.transform.SetParent(root.transform,false);
    camera.transform.SetParent(floor.transform,false);
    var origin=root.AddComponent<Unity.XR.CoreUtils.XROrigin>();
    origin.Origin=root;
    origin.CameraFloorOffsetObject=floor;
    origin.Camera=camera;
    origin.CameraYOffset=0;
    var room=trial.room=new GameObject("Room").AddComponent<XRInteractionManager>();

    var motor=new GameObject("Move");
    motor.AddComponent<XRBodyTransformer>().xrOrigin=origin;
    var mediator=motor.AddComponent<LocomotionMediator>();
    var provider=motor.AddComponent<TeleportationProvider>();
    provider.mediator=mediator;
    XRRayInteractor Aim(string title,float side, out XRInteractionGroup group)
    {
        var beam=new GameObject(title).AddComponent<XRRayInteractor>();
        beam.interactionManager=room;
        beam.transform.position=new Vector3(side,0,0);
        beam.enableUIInteraction=false;
        beam.maxRaycastDistance=5;
        beam.handedness=side<0 ? InteractorHandedness.Left : InteractorHandedness.Right;
        group=new GameObject(title+" group").AddComponent<XRInteractionGroup>();
        group.interactionManager=room;
        group.startingGroupMembers.Add(beam);
        return beam;
    }
    trial.left=Aim("Left",-3,out trial.lg);
    trial.right=Aim("Right",3,out trial.rg);
    var chooser=trial.chooser=new GameObject("Gallery").AddComponent<FocusInteractableUpdater>();
    chooser.leftInteractionGroup=trial.lg;
    chooser.rightInteractionGroup=trial.rg;
    Mesh Shape(PrimitiveType type)
    {
        var source=GameObject.CreatePrimitive(type);
        var mesh=source.GetComponent<MeshFilter>().sharedMesh;
        UnityEngine.Object.DestroyImmediate(source);
        return mesh;
    }
    var box=Shape(PrimitiveType.Cube);
    chooser.focusMeshes.Add(Shape(PrimitiveType.Sphere));
    chooser.focusMeshes.Add(Shape(PrimitiveType.Capsule));
    chooser.focusMeshes.Add(box);
    XRSimpleInteractable Exhibit(string title,float x)
    {
        var obj=new GameObject(title);
        obj.transform.SetParent(chooser.transform,false);
        obj.transform.position=new Vector3(x,0,2);
        obj.AddComponent<MeshFilter>().sharedMesh=box;
        obj.AddComponent<MeshCollider>().sharedMesh=box;
        var item=obj.AddComponent<XRSimpleInteractable>();
        item.interactionManager=room;
        return item;
    }
    trial.a=Exhibit("Left exhibit",-1.1f);
    trial.b=Exhibit("Right exhibit",1.1f);
    var trigger=new GameObject("Arrival");
    trigger.transform.position=new Vector3(0,0,1.5f);
    trigger.AddComponent<BoxCollider>().size=new Vector3(.35f,.35f,.1f);
    var volume=trial.volume=trigger.AddComponent<TeleportationMultiAnchorVolume>();
    volume.interactionManager=room;
    volume.teleportationProvider=provider;
    volume.destinationEvaluationSettings.Value.enableDestinationEvaluationDelay=false;
    volume.destinationEvaluationSettings.Value.pollForDestinationChange=false;
    volume.anchorTransforms.Add(trial.a.transform);
    volume.anchorTransforms.Add(trial.b.transform);
    trial.b.transform.position+=Vector3.forward*.6f;
    var anchor=trial.b.gameObject;
    var feedback=trial.feedback=anchor.AddComponent<XRInteractableAffordanceStateProvider>();
    feedback.interactableSource=trial.b;
    feedback.ignoreFocusEvents=false;
    feedback.ignoreHoverEvents=false;
    var link=trial.link=anchor.AddComponent<TeleportVolumeAnchorAffordanceStateLink>();
    link.containingTeleportVolume=volume;
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/DiptychTrace.js"), apiUsageFrame = -1,
        gameView = false
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_DIPTYCH_PLAYER" },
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
