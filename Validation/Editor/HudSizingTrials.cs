// Copy HudSizingTrial.cs to Assets and HudSizingTrace.js to AgentScripts in a disposable URP project.
using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.SceneManagement;
using UnityEngine.UI;
using UnityEngine.EventSystems;
using PolySpecs.Editor;
using BuildOptions = PolySpecs.Editor.BuildOptions;
using Object = UnityEngine.Object;

var previous = SceneManager.GetActiveScene();
if (!Application.isBatchMode || previous.isDirty || previous.rootCount > 0 ||
    SceneManager.sceneCount != 1 || Application.isPlaying ||
    EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed)
    throw new InvalidOperationException("Use a clean, empty batch project.");

var dir = Path.GetFullPath("Builds/HudSizing-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);

try
{
    var cam = new GameObject("Main").AddComponent<Camera>();
    cam.tag = "MainCamera";
    var marker = new GameObject("Trigger").AddComponent<HudSizingTrial>();
    marker.title = cam;
    marker.secondary = new GameObject("Second").AddComponent<Camera>();
    marker.secondary.tag = "MainCamera";
    marker.secondary.enabled = false;
    marker.secondary.transform.position = Vector3.back * 4;
    marker.secondary.backgroundColor = Color.blue;
    marker.secondary.clearFlags = CameraClearFlags.SolidColor;
    marker.display = new GameObject("HUD", typeof(RectTransform), typeof(Canvas)).GetComponent<Canvas>();
    marker.display.renderMode = RenderMode.ScreenSpaceOverlay;
    var scaler = marker.display.gameObject.AddComponent<UnityEngine.UI.CanvasScaler>();
    scaler.scaleFactor = 1.5f;
    scaler.referencePixelsPerUnit = 96;
    marker.display.gameObject.AddComponent<GraphicRaycaster>();
    new GameObject("Events").AddComponent<EventSystem>();
    var item = new GameObject("Target", typeof(RectTransform), typeof(Image), typeof(Button));
    var rect = (RectTransform)item.transform;
    rect.SetParent(marker.display.transform, false);
    rect.anchorMin = new Vector2(.4f, .38f);
    rect.anchorMax = new Vector2(.6f, .62f);
    rect.offsetMin = rect.offsetMax = Vector2.zero;
    marker.control = item.GetComponent<Button>();
    marker.control.targetGraphic = item.GetComponent<Image>();
    marker.control.transition = Selectable.Transition.None;
    marker.control.image.color = Color.red;
    marker.spatial = new GameObject("World", typeof(RectTransform), typeof(Canvas)).GetComponent<Canvas>();
    marker.spatial.renderMode = RenderMode.WorldSpace;
    var spatial = marker.spatial.gameObject.AddComponent<CanvasScaler>();
    spatial.dynamicPixelsPerUnit = 2;
    spatial.referencePixelsPerUnit = 70;
    Canvas.ForceUpdateCanvases();
    var options = new BuildOptions
    {
        packageId = "dev.polyspecs.tests.scalescreen",
        extension = Path.GetFullPath("AgentScripts/HudSizingTrace.js"),
        includeAudio = false,
        gameView = true,
        screenControls = ScreenControls.Driving
    };
    var report = LensBuild.Build(dir, options);
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.issues };
    try { marker.Evaluate(); }
    catch (Exception ex) { return new { dir, marker.checks, error=ex.ToString() }; }
    File.WriteAllText(dir + "/reference.json",
        Newtonsoft.Json.JsonConvert.SerializeObject(new { marker.checks, marker.summary }));
    File.WriteAllText("Builds/latest-scalescreen.txt", dir);
    return new { dir, report.methods, report.packageBytes, report.signatureVerified, marker.checks, marker.summary };
}
finally
{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene, true);

}
