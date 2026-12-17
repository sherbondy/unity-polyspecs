// Copy ResidentCopyTrial.cs and ResidentCopyPlayer.cs to Assets.
using System;
using System.IO;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEditor;
using UnityEditor.SceneManagement;

var prev = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || prev.isDirty || prev.rootCount != 0 ||
    SceneManager.sceneCount != 1 || EditorUtility.scriptCompilationFailed ||
    EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, empty macOS batch project.");

string folder = Path.GetFullPath("Builds/ResidentPlayer-" + Guid.NewGuid().ToString("N"));
string asset = AssetDatabase.GenerateUniqueAssetPath("Assets/ResidentPlayer.unity");
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
try
{
    SceneManager.SetActiveScene(scene);
    new GameObject("Reference").AddComponent<ResidentCopyPlayer>();
    new GameObject("Main").AddComponent<Camera>();
    if (!EditorSceneManager.SaveScene(scene, asset)) throw new IOException("Player scene");
    SceneManager.SetActiveScene(prev);
    EditorSceneManager.CloseScene(scene, true);
    var build = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { asset }, target = BuildTarget.StandaloneOSX, locationPathName = folder + "/Check.app",
        options = BuildOptions.StrictMode
    });
    if (build.summary.result != UnityEditor.Build.Reporting.BuildResult.Succeeded)
        throw new Exception("Player build " + build.summary.result);
    File.WriteAllText("Builds/latest-residentplayer.txt", folder);
    return new { folder, build.summary.totalSize, build.summary.totalErrors };
}
finally
{
    if (scene.isLoaded) EditorSceneManager.CloseScene(scene, true);
    if (File.Exists(asset)) AssetDatabase.DeleteAsset(asset);
}
