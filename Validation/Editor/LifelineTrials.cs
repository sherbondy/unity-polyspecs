using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;

var active = SceneManager.GetActiveScene();
if (Path.GetFileName(Path.GetDirectoryName(Application.dataPath)) != "Levels" || !Application.isBatchMode ||
    Application.isPlaying || active.isDirty || string.IsNullOrEmpty(active.path) || SceneManager.sceneCount != 1)
    throw new InvalidOperationException("Use a clean scene in the private Levels project.");

string dir = Path.GetFullPath("Builds/Lifeline-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
try
{
    new GameObject("Camera").AddComponent<Camera>().tag = "MainCamera";
    new GameObject("Lifeline").AddComponent<LifelineTrial>();
    var options = new PolySpecs.Editor.BuildOptions {
        apiUsageFrame = -1,
        packageId = "dev.polyspecs.tests.lifeline",
        extension = Path.GetFullPath("Inputs/LifelineTrace.js")
    };
    var report = LensBuild.Build(dir, options);
    if (!report.accepted || !report.signatureVerified)
        return new {dir,report.Failed,report.issues};
    File.WriteAllText("Builds/latest-lifeline.txt", dir);
    return new {dir, report.packageBytes, report.methods, issues=report.issues.Select(i=>i.code).ToArray()};
}
finally
{
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene, true);
}
