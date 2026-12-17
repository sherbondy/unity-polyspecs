// Copy SceneCopiesTrial.cs to Assets and SceneCopiesTrace.js to AgentScripts in a disposable URP project.
using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using BuildOptions = PolySpecs.Editor.BuildOptions;
using Object = UnityEngine.Object;

var previous = SceneManager.GetActiveScene();
if (!Application.isBatchMode || previous.isDirty || previous.rootCount > 0 ||
    SceneManager.sceneCount != 1 || Application.isPlaying ||
    EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed)
    throw new InvalidOperationException("Use a clean, empty batch project.");

var dir = Path.GetFullPath("Builds/SceneCopies-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
string created = null;
try
{
    var cam = new GameObject("Main").AddComponent<Camera>();
    cam.tag = "MainCamera";
    var marker = new GameObject("Trigger").AddComponent<SceneCopiesTrial>();
    var root = AssetDatabase.GUIDToAssetPath(AssetDatabase.CreateFolder("Assets", "Travel" + Guid.NewGuid().ToString("N")));
    if (!root.StartsWith("Assets/Travel")) throw new IOException("Temporary folder");
    created = root;
    marker.assetPath = root + "/Cove.unity";
    marker.directory = root.Substring(7);
    if (!EditorSceneManager.SaveScene(scene, root + "/Jetty.unity")) throw new IOException("Jetty");
    var part = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
    try
    {
        SceneManager.SetActiveScene(part);
        var eye = new GameObject("Second").AddComponent<Camera>();
        eye.tag = "MainCamera";
        var box = GameObject.CreatePrimitive(PrimitiveType.Cube).AddComponent<SceneCopiesTrial>();
        box.cargo = true;
        box.view = eye;
        box.mast = new GameObject("Mast").transform;
        box.mast.SetParent(box.transform, false);
        if (!EditorSceneManager.SaveScene(part, marker.assetPath)) throw new IOException("Cove");
    }
    finally
    {
        SceneManager.SetActiveScene(scene);
        EditorSceneManager.CloseScene(part, true);
    }
    if (!EditorSceneManager.SaveScene(scene, root + "/Jetty.unity")) throw new IOException("Jetty");
    var options = new BuildOptions
    {
        packageId = "dev.polyspecs.tests.scenecopies",
        extension = Path.GetFullPath("AgentScripts/SceneCopiesTrace.js"),
        includeAudio = false,
        additionalScenes = new[] { marker.assetPath }
    };
    var report = LensBuild.Build(dir, options);
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.issues };
    File.WriteAllText("Builds/latest-scenecopies.txt", dir);
    return new { dir, report.methods, report.packageBytes, report.signatureVerified };
}
finally
{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene, true);
    if (created != null) AssetDatabase.DeleteAsset(created);
}
