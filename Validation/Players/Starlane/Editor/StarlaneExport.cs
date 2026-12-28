using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEditor.AddressableAssets;
using UnityEditor.AddressableAssets.Build;
using UnityEditor.AddressableAssets.Settings;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Starlane/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Starlane project.");
var lastPath = last.path;
const string source = "Assets/StarlaneClient.unity";
const string client="Starlane";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
try
{
    var settings=AssetDatabase.LoadAssetAtPath<AddressableAssetSettings>("Assets/AddressableAssetsData/AddressableAssetSettings.asset");
    if(!settings)throw new InvalidOperationException("Missing catalog settings.");
    AddressableAssetSettingsDefaultObject.Settings=settings;
    var local=settings.profileSettings.GetProfileId("Default");
    if(string.IsNullOrEmpty(local))throw new InvalidOperationException("Missing default profile.");
    settings.activeProfileId=local;
    settings.BuildRemoteCatalog=false;
    settings.BuildAddressablesWithPlayerBuild=AddressableAssetSettings.PlayerBuildOption.DoNotBuildWithPlayer;
    EditorUtility.SetDirty(settings);
    AssetDatabase.SaveAssets();
    var scene=EditorSceneManager.OpenScene("Assets/SpaceShooter_bootstrap.unity", OpenSceneMode.Single);
    var nodes=scene.GetRootGameObjects().SelectMany(n=>n.GetComponentsInChildren<Transform>(true)).ToArray();
    var missing=nodes.Where(n=>GameObjectUtility.GetMonoBehavioursWithMissingScriptCount(n.gameObject)>0).ToArray();
    if (missing.Length>0)
        throw new InvalidOperationException("Missing scripts: "+string.Join(", ",missing.Take(8).Select(n=>n.name)));
    var loader=nodes.Select(t=>t.GetComponent<SceneLoader>()).Single(c=>c);
    if(loader.nextSceneAddress!="SpaceShooter")throw new InvalidOperationException("Expected original bootstrap.");
    var trial=new GameObject("Client").AddComponent<StarlaneTrial>();
    trial.bootstrap=loader;
    trial.prefabKeys=settings.groups.Where(g=>g).SelectMany(g=>g.entries)
        .Where(e=>e!=null&&e.AssetPath.EndsWith(".prefab",StringComparison.OrdinalIgnoreCase))
        .Select(e=>e.address).Distinct().OrderBy(key=>key,StringComparer.Ordinal).ToArray();
    if(trial.prefabKeys.Length==0)throw new InvalidOperationException("No addressable prefabs.");
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/StarlaneTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 4f / 3f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    AddressableAssetSettings.BuildPlayerContent(out AddressablesPlayerBuildResult content);
    if(content==null||!string.IsNullOrEmpty(content.Error))throw new InvalidOperationException("Content build: "+content?.Error);
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_STARLANE_PLAYER" },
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
