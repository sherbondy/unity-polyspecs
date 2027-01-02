using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.AR.Inputs;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Readers;
using UnityEngine.XR.Interaction.Toolkit.Filtering;

using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    (!Application.dataPath.EndsWith("/.work/Unity67/Lodestar/Assets", StringComparison.Ordinal) &&
     !Application.dataPath.EndsWith("/.work/Unity67/Surveyor/Assets", StringComparison.Ordinal)) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Lodestar project.");
var lastPath = last.path;
const string source = "Assets/LodestarClient.unity";
const string client="Lodestar";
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
    var trial = new GameObject("Client").AddComponent<LodestarTrial>();
    XRInputValueReader<T> Value<T>(string channel) where T : struct
    {
        var reader = new XRInputValueReader<T>(channel, XRInputValueReader.InputSourceMode.InputAction);
        reader.inputAction = new InputAction(channel, InputActionType.Value, "<TouchscreenGestureInputController>/" + channel);
        return reader;
    }
    var rig = new GameObject("Screen interaction");
    rig.transform.position = camera.transform.position;
    trial.loader = rig.AddComponent<TouchscreenGestureInputLoader>();
    trial.loader.tapDuration = .35f;
    var manager = new GameObject("Interactions").AddComponent<XRInteractionManager>();
    var point = new GameObject("Pointer");
    point.transform.SetParent(rig.transform, false);
    var pointer = trial.pointer = point.AddComponent<ScreenSpaceRayPoseDriver>();
    pointer.controllerCamera = camera;
    pointer.tapStartPositionInput = Value<Vector2>("tapStartPosition");
    pointer.dragStartPositionInput = Value<Vector2>("dragStartPosition");
    pointer.dragCurrentPositionInput = Value<Vector2>("dragCurrentPosition");
    pointer.screenTouchCountInput = Value<int>("fingerCount");
    var select = trial.select = rig.AddComponent<ScreenSpaceSelectInput>();
    select.tapStartPositionInput = Value<Vector2>("tapStartPosition");
    select.dragCurrentPositionInput = Value<Vector2>("dragCurrentPosition");
    select.pinchGapDeltaInput = Value<float>("pinchGapDelta");
    select.twistDeltaRotationInput = Value<float>("twistDeltaRotation");
    var rotate = trial.rotate = rig.AddComponent<ScreenSpaceRotateInput>();
    rotate.twistDeltaRotationInput = Value<float>("twistDeltaRotation");
    rotate.dragDeltaInput = Value<Vector2>("dragDelta");
    rotate.screenTouchCountInput = Value<int>("fingerCount");
    var scale = trial.scale = rig.AddComponent<ScreenSpacePinchScaleInput>();
    scale.pinchGapDeltaInput = Value<float>("pinchGapDelta");
    scale.twistDeltaRotationInput = Value<float>("twistDeltaRotation");
    var filter = trial.hover = rig.AddComponent<TouchscreenHoverFilter>();
    filter.screenTouchCountInput = Value<int>("fingerCount");
    var ray = trial.ray = rig.AddComponent<XRRayInteractor>();
    rotate.rayInteractor = ray;
    ray.interactionManager = manager;
    ray.rayOriginTransform = point.transform;
    ray.attachTransform = point.transform;
    ray.enableUIInteraction = false;
    ray.enableARRaycasting = false;
    ray.startingHoverFilters.Add(filter);
    ray.selectInput.inputSourceMode = XRInputButtonReader.InputSourceMode.ObjectReference;
    ray.selectInput.SetObjectReference(select);
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    // @RecordClock@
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
