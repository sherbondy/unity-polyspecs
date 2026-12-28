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
    !Application.dataPath.EndsWith("/.work/Unity67/Canopy/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Canopy project.");
var lastPath = last.path;
const string source = "Assets/CanopyClient.unity";
const string client="Canopy";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
var packer=EditorSettings.spritePackerMode;
try
{
    // The upstream sample uses a V1 atlas. The clean validation project
    // otherwise disables packing and the player's atlas has no sprites.
    EditorSettings.spritePackerMode=SpritePackerMode.AlwaysOnAtlas;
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
    var scene=EditorSceneManager.OpenScene("Assets/Scenes/SampleScene.unity", OpenSceneMode.Single);
    var nodes=scene.GetRootGameObjects().SelectMany(n=>n.GetComponentsInChildren<Transform>(true)).ToArray();
    var missing=nodes.Where(n=>GameObjectUtility.GetMonoBehavioursWithMissingScriptCount(n.gameObject)>0).ToArray();
    if (missing.Length>0)
        throw new InvalidOperationException("Missing scripts: "+string.Join(", ",missing.Take(8).Select(n=>n.name)));
    var test=nodes.Select(t=>t.GetComponent<SpriteControlTest>()).Single(c=>c);
    if(!test.button||test.spritesToChange.Count!=7||test.button.onClick.GetPersistentEventCount()!=1||
        test.button.onClick.GetPersistentMethodName(0)!="OnButtonClick")
        throw new InvalidOperationException("Expected the original seven sprites and button listener.");
    new GameObject("Client").AddComponent<CanopyTrial>().source=test;
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/CanopyTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 4f / 3f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    AddressableAssetSettings.BuildPlayerContent(out AddressablesPlayerBuildResult content);
    if(content==null||!string.IsNullOrEmpty(content.Error))throw new InvalidOperationException("Content build: "+content?.Error);
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_CANOPY_PLAYER" },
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
    EditorSettings.spritePackerMode=packer;
    if (string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
