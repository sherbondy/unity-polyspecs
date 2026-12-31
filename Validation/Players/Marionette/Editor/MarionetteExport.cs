using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    (!Application.dataPath.EndsWith("/.work/Unity67/Marionette/Assets", StringComparison.Ordinal) &&
     !Application.dataPath.EndsWith("/.work/Unity67/AtomTrials/Assets", StringComparison.Ordinal)) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Marionette project.");
var lastPath = last.path;
const string source = "Assets/MarionetteClient.unity";
const string client="Marionette";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
try
{
    var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
    var camera = new GameObject("Main Camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    camera.transform.position = new Vector3(0, 0, -10);
    var trial = new GameObject("Client").AddComponent<MarionetteTrial>();
    const string directory = "Assets/MarionetteDrive";
    if (!AssetDatabase.IsValidFolder(directory)) AssetDatabase.CreateFolder("Assets", "MarionetteDrive");
    AnimationClip Clip(string label, string axis, float start, float end)
    {
        string dst = directory + "/" + label + ".anim";
        var clip = AssetDatabase.LoadAssetAtPath<AnimationClip>(dst);
        if (!clip)
        {
            if (File.Exists(dst)) throw new InvalidOperationException("Clip name in use");
            clip = new AnimationClip { name = label, frameRate = 32 };
            AnimationUtility.SetEditorCurve(clip, EditorCurveBinding.FloatCurve("Hook", typeof(Transform),
                "m_LocalPosition." + axis), AnimationCurve.Linear(0, start, 2, end));
            AssetDatabase.CreateAsset(clip, dst);
        }
        return clip;
    }
    var forward = Clip("Out", "x", -2, 2);
    var reverse = Clip("Back", "x", 2, -2);
    trial.brake = Clip("Hold", "x", 0, .25f);
    trial.hoist = Clip("Lift", "y", 0, 2);
    const string machinePath = directory + "/Drive.controller";
    var machine = AssetDatabase.LoadAssetAtPath<UnityEditor.Animations.AnimatorController>(machinePath);
    if (!machine)
    {
        if (File.Exists(machinePath)) throw new InvalidOperationException("Controller name in use");
        machine = UnityEditor.Animations.AnimatorController.CreateAnimatorControllerAtPath(machinePath);
        var layer = machine.layers[0].stateMachine;
        machine.AddParameter("Raised", AnimatorControllerParameterType.Bool);
        machine.AddParameter("Move", AnimatorControllerParameterType.Trigger);
        var send = layer.AddState("Out");
        var receive = layer.AddState("Back");
        layer.defaultState = send;
        send.motion = forward; receive.motion = reverse;
        var go = send.AddTransition(receive);
        go.hasExitTime = false; go.hasFixedDuration = true; go.duration = .25f;
        go.AddCondition(UnityEditor.Animations.AnimatorConditionMode.If, 0, "Raised");
        go.AddCondition(UnityEditor.Animations.AnimatorConditionMode.If, 0, "Move");
        var back = receive.AddTransition(send);
        back.hasExitTime = false; back.hasFixedDuration = true; back.duration = .125f;
        back.AddCondition(UnityEditor.Animations.AnimatorConditionMode.IfNot, 0, "Raised");
    }
    trial.controller = machine;
    trial.carriage = new GameObject("Carriage").AddComponent<Animator>();
    trial.hook = new GameObject("Hook").transform;
    trial.hook.SetParent(trial.carriage.transform, false);
    trial.carriage.cullingMode = AnimatorCullingMode.AlwaysAnimate;
    trial.carriage.applyRootMotion = false;
    AssetDatabase.SaveAssets();
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/MarionetteTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_MARIONETTE_PLAYER" },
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
