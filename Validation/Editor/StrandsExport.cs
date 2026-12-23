using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Strands/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Strands project.");
var lastPath = last.path;
const string source = "Assets/StrandsClient.unity";
string test = File.ReadAllText("Inputs/test.txt").Trim();
string label = test switch {
    "Damping" => "springchain", "FullBodyIK" => "effector", "LookAt" => "neckaim",
    "SimpleMixer" => "pairmix", "TwoBoneIK" => "armreach", "WeightedMaskMixer" => "maskmix",
    _ => throw new InvalidOperationException("Unknown project scene.")
};
var dir = Path.GetFullPath("Builds/" + label + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
try
{
    var scene = EditorSceneManager.OpenScene("Assets/animation-jobs-samples/Scenes/" + test + ".unity",OpenSceneMode.Single);
    var actor = UnityEngine.Object.FindObjectsByType<MonoBehaviour>(FindObjectsSortMode.None)
        .Single(m => m && m.GetType().Name == test);
    var observer = new GameObject("Observer").AddComponent<StrandsTrial>();
    observer.rig = actor.GetComponent<Animator>();
    observer.experiment = test;
    observer.joints = actor.GetComponentsInChildren<Transform>(true);
    if (observer.rig == null || observer.joints.Length < 2 || observer.joints.Length > 512)
        throw new InvalidOperationException("Check Animator hierarchy");
    int bones=observer.joints.Length;
    var names = observer.joints
        .Select(t=>AnimationUtility.CalculateTransformPath(t,observer.rig.transform)).ToArray();
    saved = EditorSceneManager.SaveScene(scene,source);
    if (!saved) throw new InvalidOperationException("Could not create observer scene.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + label,
        extension = Path.GetFullPath("Inputs/StrandsTrace.js"), apiUsageFrame = -1
    });
    if (!report.accepted || !report.signatureVerified)
        return new {dir, report.Failed, first=report.issues.Where(i=>i.severity=="error").Take(4).ToArray()};
    File.WriteAllLines(Path.Combine(dir,"bones.txt"), names);
    var build = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] {source}, locationPathName = dir + "/Strands.app",target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] {"POLYSPECS_STRANDS_PLAYER"},options = UnityEditor.BuildOptions.StrictMode
    });
    if (build.summary.result != UnityEditor.Build.Reporting.BuildResult.Succeeded)
        throw new InvalidOperationException("Failed to build player control.");
    File.WriteAllText("Builds/latest-" + label + ".txt",dir);
    return new {dir, label, bones, report.methods, report.packageBytes,report.accepted,report.signatureVerified,
        issues=report.issues.Select(i=>i.code).ToArray()};
}
finally
{
    if (string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary observer scene.");
}
