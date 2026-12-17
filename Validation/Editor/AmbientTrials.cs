// Copy AmbientTrial.cs to Assets, and AmbientTrace.js to AgentScripts.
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
string path = Path.GetFullPath("Builds/ambient-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
Material lit = null;
try
{
    var cam = new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag = "MainCamera";
    var sun = new GameObject("Sun").AddComponent<Light>();
    sun.type = LightType.Directional;
    sun.intensity = 1;
    RenderSettings.sun = sun;
    var receiver = GameObject.CreatePrimitive(PrimitiveType.Cube);
    receiver.name = "Receiver";
    receiver.transform.position = Vector3.forward * 2;
    lit = new Material(Shader.Find("Universal Render Pipeline/Lit") ?? Shader.Find("Standard"));
    receiver.GetComponent<MeshRenderer>().sharedMaterial = lit;
    new GameObject("Client").AddComponent<AmbientTrial>();
    var options = new BuildOptions
    {
        packageId = "dev.polyspecs.tests.ambient",
        includeBuildScenes = false,
        apiUsageFrame = 75,
        extension = Path.GetFullPath("AgentScripts/AmbientTrace.js")
    };
    var r = LensBuild.Build(path, options);
    if (!r.accepted || !r.signatureVerified)
        throw new InvalidDataException("Inspect " + Path.Combine(path, "report.json"));
    File.WriteAllText("Builds/latest-ambient.txt", path);
    return new
    {
        r.methods,
        r.signatureVerified,
        r.packageBytes
    };
}
finally
{
    if (lit)
        Object.DestroyImmediate(lit);
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene, true);
}
