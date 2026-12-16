using System;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using HappyHarvest;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering.Universal;
using UnityEngine.SceneManagement;

var previous = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || previous.isDirty || string.IsNullOrEmpty(previous.path) ||
    SceneManager.sceneCount != 1 || !Application.dataPath.EndsWith("/.work/TwoD/Harvest/Assets") ||
    EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX || PlayerSettings.GetPreloadedAssets().Length != 0)
    throw new Exception("Use the isolated macOS Harvest validation project.");

string Digest(string path)
{
    using var hash = SHA256.Create();
    return BitConverter.ToString(hash.ComputeHash(File.ReadAllBytes(path))).Replace("-", "").ToLowerInvariant();
}
const string path = "Assets/HappyHarvest/Scenes/House_Interior.unity";
const string source = "Assets/HappyHarvest/Scripts/DayCycleHandler.cs";
const string resources = "Assets/HappyHarvest/Resources";
var id = Guid.NewGuid().ToString("N");
var sceneHash = Digest(path);
var scriptHash = Digest(source);
var file = AssetDatabase.GenerateUniqueAssetPath("Assets/PolySpecsHouseProbe.unity");
var temp = "Assets/HappyHarvest/OutsideResources_" + id;
var root = Path.GetFullPath("Builds/HouseReference-" + id);
var rigPath = previous.path;
var original = EditorSceneManager.OpenScene(path, OpenSceneMode.Additive);
var isolated = default(Scene);
var moved = false;
try
{
    var cycle = original.GetRootGameObjects().SelectMany(g => g.GetComponentsInChildren<DayCycleHandler>(true)).Single();
    if (!cycle.isActiveAndEnabled) throw new Exception("Expected an enabled light controller.");
    var roots = new[] { cycle.transform, cycle.LightsRoot, cycle.DayLight.transform, cycle.NightLight.transform }
        .Select(t => t.root.gameObject).Distinct().ToArray();
    if (roots.Length != 2 || roots.Any(g => g.scene != original) ||
        roots.SelectMany(g => g.GetComponentsInChildren<Component>(true))
            .Any(c => !(c is Transform || c is Light2D || c == cycle)) ||
        EditorUtility.CollectDependencies(roots).OfType<AudioClip>().Any())
        throw new Exception("Review the source hierarchies.");

    isolated = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
    SceneManager.SetActiveScene(isolated);
    foreach (var g in roots)
    {
        g.SetActive(false); // Isolate the public call from Awake and the rest of the game.
        SceneManager.MoveGameObjectToScene(g, isolated);
    }
    var check = new GameObject("House reference").AddComponent<HouseReference>();
    check.cycle = cycle;
    check.sceneHash = sceneHash;
    check.scriptHash = scriptHash;
    new GameObject("Viewer").AddComponent<Camera>().tag = "MainCamera";
    if (!EditorSceneManager.SaveScene(isolated, file)) throw new Exception("Saving the temporary reference failed.");
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(original, true);
    EditorSceneManager.CloseScene(isolated, true);

    // Exclude unrelated auto-packed character and game manager prefabs from this component build.
    var error = AssetDatabase.MoveAsset(resources, temp);
    if (!string.IsNullOrEmpty(error)) throw new Exception(error);
    moved = true;
    var inputs = AssetDatabase.GetAllAssetPaths().Where(p => p.StartsWith("Assets/") &&
        p.Contains("/Resources/") && !AssetDatabase.IsValidFolder(p)).Append(file).ToArray();
    if (AssetDatabase.GetDependencies(inputs).Any(p => AssetDatabase.GetMainAssetTypeAtPath(p) == typeof(AudioClip)))
        throw new Exception("Unexpected clip dependency.");

    // Read back the exact same test scene that the player will load.
    isolated = EditorSceneManager.OpenScene(file, OpenSceneMode.Additive);
    var saved = isolated.GetRootGameObjects().SelectMany(g => g.GetComponentsInChildren<HouseReference>(true)).Single();
    var editor = HouseReference.Check(saved.cycle);
    EditorSceneManager.CloseScene(isolated, true);
    isolated = EditorSceneManager.OpenScene(file, OpenSceneMode.Additive);
    SceneManager.SetActiveScene(isolated);
    var lensPath = Path.GetFullPath("Builds/HouseLens-" + id);
    var settings = new PolySpecs.Editor.BuildOptions {
        packageId = "dev.polyspecs.tests.house", runUnityBuild = true, includeAudio = false,
        apiUsageFrame = 15, extension = Path.GetFullPath("Inputs/HouseTrace.js")
    };
    var lens = PolySpecs.Editor.LensBuild.Build(lensPath, settings);
    if (!lens.accepted || !lens.signatureVerified || !lens.playerPrepared)
        return new { error = "Lens", lens.playerPrepared, details = lens.issues.Where(i => i.severity == "error")
            .Select(i => i.message).Take(6).ToArray() };
    isolated = SceneManager.GetSceneByPath(file);
    previous = SceneManager.GetSceneByPath(rigPath);
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(isolated, true);

    Directory.CreateDirectory(root);
    var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { file }, target = BuildTarget.StandaloneOSX, options = BuildOptions.StrictMode,
        locationPathName = Path.Combine(root, "HouseReference.app")
    });
    if (report.summary.result != UnityEditor.Build.Reporting.BuildResult.Succeeded)
        return new { error = report.summary.result.ToString(), messages = report.steps.SelectMany(s => s.messages)
            .Where(m => m.type == LogType.Error).Select(m => m.content).Take(6).ToArray() };
    File.WriteAllLines(Path.Combine(root, "reference.txt"), new[] {
        Application.unityVersion, sceneHash, scriptHash, editor, Digest("Assets/HouseReference.cs"),
        Digest("AgentScripts/HouseReferenceBuild.cs"), Digest("Inputs/HouseTrace.js"), lens.sha256
    });
    File.WriteAllText("Builds/latest-house-reference.txt", root);
    File.WriteAllText("Builds/latest-house.txt", lensPath);
    return new { root, editor, report.summary.totalSize, report.summary.totalErrors, report.summary.totalWarnings };
}
finally
{
    previous = SceneManager.GetSceneByPath(rigPath);
    if (previous.IsValid() && previous.isLoaded) SceneManager.SetActiveScene(previous);
    if (SceneManager.GetSceneByPath(file).isLoaded) isolated = SceneManager.GetSceneByPath(file);
    if (isolated.IsValid() && isolated.isLoaded) EditorSceneManager.CloseScene(isolated, true);
    if (original.IsValid() && original.isLoaded) EditorSceneManager.CloseScene(original, true);
    if (AssetDatabase.LoadAssetAtPath<SceneAsset>(file)) AssetDatabase.DeleteAsset(file);
    if (moved && !string.IsNullOrEmpty(AssetDatabase.MoveAsset(temp, resources)))
        throw new Exception("Restore the isolated project's Resources folder.");
    if (Digest(path) != sceneHash || Digest(source) != scriptHash)
        throw new Exception("Unexpected change to original inputs.");
}
