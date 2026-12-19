// Run RallyGenerate first. Copy RallyTrial.cs into Assets, refresh and
// compile. Place CockpitTrace.js in AgentScripts. Use default Input System
// dead zones (0.125 and 0.925).
// Run this in batch Edit Mode.
using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using BuildOptions = PolySpecs.Editor.BuildOptions;
using Object = UnityEngine.Object;

var previous = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling ||
    EditorUtility.scriptCompilationFailed || previous.isDirty || SceneManager.sceneCount != 1 ||
    string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Run in a clean batch project with a saved scene.");

Directory.CreateDirectory("Builds");
string path = Path.GetFullPath("Builds/cockpit-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
try
{
    var cam = new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag = "MainCamera";

    cam.transform.position = new Vector3(0, 0, -10);
    cam.orthographic = true;
    cam.orthographicSize = 3.6f;
    var canvasObj = new GameObject("Pad", typeof(RectTransform), typeof(Canvas), typeof(UnityEngine.UI.GraphicRaycaster));
    var canvas = canvasObj.GetComponent<Canvas>();
    canvas.renderMode = RenderMode.WorldSpace;
    canvas.worldCamera = cam;
    var rt = (RectTransform)canvas.transform;
    rt.sizeDelta = new Vector2(1280, 720);
    rt.localScale = Vector3.one * .01f;
    // The recorded drive crosses x = -500. A 4:3 batch player would
    // crop that contact outside the viewport on this 1280 by 720 canvas.
    cam.aspect = rt.sizeDelta.x / rt.sizeDelta.y;
    var eventSystem = new GameObject("UI", typeof(UnityEngine.EventSystems.EventSystem), typeof(UnityEngine.InputSystem.UI.InputSystemUIInputModule));
    var client = new GameObject("Client").AddComponent<RallyTrial>();
    // Compare the entire serialization against this installation's writer.
    // Generate the reference from Unity's wrapper with all default priorities.
    var controls = new Rally();
    try { client.unityJson = controls.asset.ToJson(); }
    finally { Object.DestroyImmediate(controls.asset); }
    var paths = new[] { "<Gamepad>/leftStick", "<Gamepad>/buttonSouth", "<Gamepad>/select" };
    for (int i = 0; i < 3; i++)
    {
        var go = new GameObject(new[] { "Steer", "Accelerate", "Reset" }[i], typeof(RectTransform), typeof(UnityEngine.UI.Image));
        var handle = (RectTransform)go.transform;
        handle.SetParent(rt, false);
        handle.sizeDelta = Vector2.one * 116;
        handle.anchoredPosition = new Vector2(i == 0 ? -280 : i == 1 ? 280 : 0, -100);
        if (i == 0)
        {
            var stick = go.AddComponent<UnityEngine.InputSystem.OnScreen.OnScreenStick>();
            stick.controlPath = paths[i];
            stick.movementRange = 150;
            client.stick = stick;
        }
        else
        {
            var button = go.AddComponent<UnityEngine.InputSystem.OnScreen.OnScreenButton>();
            button.controlPath = paths[i];
            if (i == 1)
                client.boost = button;
        }
    }
    Canvas.ForceUpdateCanvases();

    var options = new BuildOptions
    {
        packageId = "dev.polyspecs.tests.cockpit",
        includeBuildScenes = false,
        displayAspect = cam.aspect,
        apiUsageFrame = 75,
        extension = Path.GetFullPath("AgentScripts/CockpitTrace.js")
    };
    var r = LensBuild.Build(path, options);
    if (!r.accepted || !r.signatureVerified)
        throw new InvalidDataException("Inspect " + Path.Combine(path, "report.json"));
    File.WriteAllText("Builds/latest-cockpit.txt", path);
    return new
    {
        r.methods,
        r.signatureVerified,
        r.packageBytes
    };
}
finally
{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene, true);
}
