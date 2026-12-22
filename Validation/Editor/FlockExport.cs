using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Flock/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use an idle private Flock project.");
var previous = last.path;
const string trial = "Assets/FlockTrial.unity";
var dir = Path.GetFullPath("Builds/Flock-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(trial)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
var saved = false;
try
{
    var scene = EditorSceneManager.OpenScene("Assets/Scenes/Obstacles.unity", OpenSceneMode.Single);
    var spawner = UnityEngine.Object.FindFirstObjectByType<Spawner>();
    var manager = UnityEngine.Object.FindFirstObjectByType<BoidManager>();
    if (spawner == null || spawner.spawnCount != 350 || !spawner.prefab || manager == null ||
        !manager.settings || !manager.compute || manager.settings.obstacleMask.value != 1536)
        throw new InvalidOperationException("Check the original scene, prefabs, compute shader and settings.");
    spawner.spawnCount = 48;
    PrefabUtility.RecordPrefabInstancePropertyModifications(spawner);
    new GameObject("Seed").AddComponent<FlockSeed>();
    saved = EditorSceneManager.SaveScene(scene, trial);
    if (!saved) throw new InvalidOperationException("Cannot create temporary scene.");
    var data = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests.flock",
        extension = Path.GetFullPath("Inputs/FlockTrace.js"), apiUsageFrame = -1,
        physics3D = PolySpecs.Editor.PhysicsBackend3D.PhysX
    });
    if (!data.accepted || !data.signatureVerified)
        return new { dir, data.Failed, first = data.issues.Where(i => i.severity == "error").Take(8).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { trial }, locationPathName = dir + "/Flock.app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_FLOCK_PLAYER" },
        options = UnityEditor.BuildOptions.StrictMode
    });
    if (result.summary.result != UnityEditor.Build.Reporting.BuildResult.Succeeded)
        throw new InvalidOperationException("Reference player failed.");
    File.WriteAllText("Builds/latest-flock.txt", dir);
    return new { dir, data.methods, data.packageBytes, data.accepted, data.signatureVerified, data.physX,
        issues = data.issues.Select(i => i.code).Distinct().ToArray() };
}
finally
{
    if (string.IsNullOrEmpty(previous)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(previous);
    if (saved && !AssetDatabase.DeleteAsset(trial)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
