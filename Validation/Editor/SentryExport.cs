using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Sentry/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use an idle private Sentry project.");
var previous = last.path;
const string trial = "Assets/SentryTrial.unity";
var dir = Path.GetFullPath("Builds/Sentry-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(trial)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
var inputScript = AssetDatabase.LoadAssetAtPath<MonoScript>("Assets/Scripts/InputAbstraction.cs");
if (!inputScript || MonoImporter.GetExecutionOrder(inputScript) != -200)
    throw new InvalidOperationException("Stage the input priority before exporting either build.");
var saved = false;
try
{
    var scene = EditorSceneManager.OpenScene("Assets/Scenes/VR.unity", OpenSceneMode.Single);
    var game = UnityEngine.Object.FindAnyObjectByType<GameManager>();
    var surface = UnityEngine.Object.FindAnyObjectByType<UnityEngine.AI.NavMeshSurface>();
    if (!game || !game.playerPrefab || !game.startGameTrigger || !game.inputAbstraction ||
        !game.waveManager || !game.playerSpawn || !surface || !surface.navMeshData || !Camera.main)
        throw new InvalidOperationException("Check the original VR scene, surface and player prefab.");
    new GameObject("Observer").AddComponent<SentryTrial>();
    saved = EditorSceneManager.SaveScene(scene, trial);
    if (!saved) throw new InvalidOperationException("Cannot create temporary scene.");
    var data = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests.sentry",
        extension = Path.GetFullPath("Inputs/SentryTrace.js"), apiUsageFrame = -1,
        physics3D = PolySpecs.Editor.PhysicsBackend3D.PhysX
    });
    if (!data.accepted || !data.signatureVerified)
        return new { dir, data.Failed, first = data.issues.Where(i => i.severity == "error").Take(8).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { trial }, locationPathName = dir + "/Sentry.app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_SENTRY_PLAYER" },
        options = UnityEditor.BuildOptions.StrictMode
    });
    if (result.summary.result != UnityEditor.Build.Reporting.BuildResult.Succeeded)
        throw new InvalidOperationException("Reference player failed.");
    File.WriteAllText("Builds/latest-sentry.txt", dir);
    return new { dir, data.methods, data.packageBytes, data.accepted, data.signatureVerified, data.physX,
        issues = data.issues.Select(i => i.code).Distinct().ToArray() };
}
finally
{
    if (string.IsNullOrEmpty(previous)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(previous);
    if (saved && !AssetDatabase.DeleteAsset(trial)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
