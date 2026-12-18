// Copy HandPadTrial.cs to Assets and HandPadTrace.js to AgentScripts in a disposable URP project.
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

var dir = Path.GetFullPath("Builds/HandPad-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);

try
{
    var cam = new GameObject("Main").AddComponent<Camera>();
    cam.tag = "MainCamera";
    new GameObject("Trigger").AddComponent<HandPadTrial>();

    var options = new BuildOptions
    {
        packageId = "dev.polyspecs.tests.handpad",
        extension = Path.GetFullPath("AgentScripts/HandPadTrace.js"),
        gameView = true, displayAspect = 1.5f, includeAudio = false
    };
    var report = LensBuild.Build(dir, options);
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.issues };
    File.WriteAllText("Builds/latest-handpad.txt", dir);
    return new { dir, report.methods, report.packageBytes, report.signatureVerified, report.objects };
}
finally
{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene, true);
}
