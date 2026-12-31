using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    (!Application.dataPath.EndsWith("/.work/Unity67/Flint/Assets", StringComparison.Ordinal) &&
     !Application.dataPath.EndsWith("/.work/Unity67/MineralTrials/Assets", StringComparison.Ordinal)) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Flint project.");
var lastPath = last.path;
const string source = "Assets/FlintClient.unity";
const string client="Flint";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
const string root = "Assets/FlintRig";
if (Directory.Exists(root) || File.Exists(root + ".meta")) throw new InvalidOperationException("Expected an unused rig path.");
bool ownsRig = false;
bool saved = false;
try
{
    var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
    var camera = new GameObject("Main Camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    camera.transform.position = new Vector3(0, 0, -10);
    var trial = new GameObject("Client").AddComponent<FlintTrial>();
    AssetDatabase.CreateFolder("Assets", "FlintRig");
    ownsRig = AssetDatabase.IsValidFolder(root);
    if (!ownsRig) throw new InvalidOperationException("Rig folder");
    AssetDatabase.CreateFolder(root, "Legacy");
    var modern = new GameObject("Modern");
    var classic = new GameObject("Classic");
    new GameObject("Arm").transform.SetParent(modern.transform, false);
    new GameObject("Arm").transform.SetParent(classic.transform, false);
    var controller = UnityEditor.Animations.AnimatorController.CreateAnimatorControllerAtPath(root + "/Motion.controller");
    var machine = controller.layers[0].stateMachine;
    AnimationClip Motion(string title, bool legacy, float end)
    {
        var motion = new AnimationClip { name = title, legacy = legacy, frameRate = 60 };
        AnimationUtility.SetEditorCurve(motion, EditorCurveBinding.FloatCurve("Arm", typeof(Transform), "m_LocalPosition.y"),
            AnimationCurve.Linear(0, 0, 1, end));
        AssetDatabase.CreateAsset(motion, root + "/" + (legacy ? "Legacy/" : "") + title + ".anim");
        return motion;
    }
    var rest = machine.AddState("Rest");
    rest.motion = Motion("Rest", false, 0f);
    machine.defaultState = rest;
    var active = machine.AddState("Catch");
    active.motion = Motion("Catch", false, 1f);
    trial.animator = modern.AddComponent<Animator>();
    trial.animator.cullingMode = AnimatorCullingMode.AlwaysAnimate;
    trial.animator.runtimeAnimatorController = controller;
    var pickup = Motion("Catch", true, 1f);
    trial.legacy = classic.AddComponent<Animation>();
    trial.legacy.playAutomatically = false;
    trial.legacy.cullingType = AnimationCullingType.AlwaysAnimate;
    trial.legacy.AddClip(pickup, "Catch");
    trial.legacy.clip = pickup;
    AssetDatabase.SaveAssets();
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/FlintTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_FLINT_PLAYER" },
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
    if (ownsRig && !AssetDatabase.DeleteAsset(root)) throw new InvalidOperationException("Could not remove the temporary rig.");
}
