using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Roadster/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Roadster project.");
var lastPath = last.path;
const string source = "Assets/RoadsterClient.unity";
const string client="Roadster";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
try
{
    var scene=EditorSceneManager.OpenScene("Assets/Samples/Cinemachine/6.7.0/3D Samples/Brain Update Modes.unity",OpenSceneMode.Single);
    var trial = new GameObject("Client").AddComponent<RoadsterTrial>();
    var roots=scene.GetRootGameObjects();
    trial.blue=roots.Single(x=>x.name=="Blue Car").GetComponent<Rigidbody>();
    trial.red=roots.Single(x=>x.name=="Red Car").GetComponent<Rigidbody>();
    trial.wheels=trial.blue.GetComponentsInChildren<WheelCollider>();
    trial.late=GameObject.Find("Late Update Brain").transform;
    trial.physics=GameObject.Find("Fixed Update Brain").transform;
    trial.adaptive=GameObject.Find("Smart Update Brain").transform;
    if(!trial.blue||!trial.red||trial.wheels.Length!=4||!trial.late||!trial.physics||!trial.adaptive)
        throw new InvalidOperationException("The update mode sample changed.");
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/RoadsterTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f,
        managedPackages = new[] { "com.unity.cinemachine", "com.unity.splines" }
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_ROADSTER_PLAYER" },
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
