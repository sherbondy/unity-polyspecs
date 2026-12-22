using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Courier/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Courier project.");
var lastPath = last.path;
const string source = "Assets/CourierClient.unity";
var ports = File.ReadAllText("Inputs/http-ports.txt").Trim().Split(' ').Select(int.Parse).ToArray();
if (ports.Length != 2 || ports.Distinct().Count() != 2 || ports.Any(n => n < 1024 || n > 65535))
    throw new InvalidOperationException("Launch both loopback listeners first.");
var dir = Path.GetFullPath("Builds/Courier-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
var original = PlayerSettings.insecureHttpOption;
bool saved = false;
try
{
    var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
    new GameObject("Main Camera").AddComponent<Camera>().tag = "MainCamera";
    var trial = new GameObject("Client").AddComponent<HttpClientTrial>();
    trial.direct = "http://127.0.0.1:" + ports[0];
    trial.origin = "http://127.0.0.1:" + ports[1];
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests.httpclient",
        allowInsecureWeb = true, webOrigins = trial.direct + "\n" + trial.origin, webAdapterOrigins = trial.origin,
        extension = Path.GetFullPath("Inputs/HttpClientTrace.js"), apiUsageFrame = -1
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    // The disposable development player talks only to the two loopback ports.
    PlayerSettings.insecureHttpOption = InsecureHttpOption.DevelopmentOnly;
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/Courier.app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_COURIER_PLAYER" },
        options = UnityEditor.BuildOptions.Development | UnityEditor.BuildOptions.StrictMode
    });
    if (result.summary.result != UnityEditor.Build.Reporting.BuildResult.Succeeded)
        throw new InvalidOperationException("Reference player failed.");
    File.WriteAllText("Builds/latest-httpclient.txt", dir);
    return new { dir, report.methods, report.packageBytes, report.accepted, report.signatureVerified,
        issues = report.issues.Select(i => i.code).ToArray() };
}
finally
{
    PlayerSettings.insecureHttpOption = original;
    if (string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
