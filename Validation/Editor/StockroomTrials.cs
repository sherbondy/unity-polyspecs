using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;

var active = SceneManager.GetActiveScene();
if (Path.GetFileName(Path.GetDirectoryName(Application.dataPath)) != "Catalog" || !Application.isBatchMode ||
    Application.isPlaying || active.isDirty || string.IsNullOrEmpty(active.path) || SceneManager.sceneCount != 1)
    throw new InvalidOperationException("Use a clean scene in the private Catalog project.");

string dir = Path.GetFullPath("Builds/Stockroom-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
try
{
    new GameObject("Camera").AddComponent<Camera>().tag = "MainCamera";
    new GameObject("Stockroom").AddComponent<StockroomTrial>();
    var options = new PolySpecs.Editor.BuildOptions {
        apiUsageFrame = -1,
        packageId = "dev.polyspecs.tests.stockroom",
        extension = Path.GetFullPath("Inputs/StockroomTrace.js")
    };
    options.addressableKeys = "red; blue; supply/Unused; red";
    var scoped = LensBuild.Analyze(options);
    if (scoped.Failed || scoped.issues.Any(i => i.code == "PS486" || i.code == "PS199"))
        throw new InvalidOperationException("The explicit list should resolve locally without expanding the catalog. " + scoped.ToJson());
    options.addressableKeys = " ; ";
    var report = LensBuild.Build(dir, options);
    if (!report.accepted || !report.signatureVerified)
        return new {dir,report.Failed,report.issues};
    File.WriteAllText("Builds/latest-stockroom.txt", dir);
    return new {dir, report.packageBytes, report.methods, issues=report.issues.Select(i=>i.code).ToArray()};
}
finally
{
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene, true);
}
