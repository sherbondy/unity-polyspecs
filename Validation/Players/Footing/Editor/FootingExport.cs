using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEditor.Animations;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Footing/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Footing project.");
var lastPath = last.path;
const string source = "Assets/FootingClient.unity";
const string client="Footing";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
bool createdGraph = false;
try
{
    var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
    var camera = new GameObject("Main Camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    camera.transform.position = new Vector3(0, 0, -10);
    var trial = new GameObject("Client").AddComponent<FootingTrial>();
    const string shared = "Assets/Samples/Cinemachine/6.7.0/Shared Assets/Cameron/";
    const string model = shared+"Model/Cameron_Model.fbx";
    const string output = "Assets/FootingMotion.controller";
    var characterModel = AssetDatabase.LoadAssetAtPath<GameObject>(model);
    if (!characterModel) throw new InvalidOperationException("Stage the original Cinemachine character.");
    if (File.Exists(output)) throw new InvalidOperationException("Controller path in use.");
    var graph = AnimatorController.CreateAnimatorControllerAtPath(output);
    createdGraph = true;
    var machine = graph.layers[0].stateMachine;
    foreach (var name in new[] { "Walk", "Run" }) {
        var path = shared+"Animations/Cameron@"+name+".fbx";
        var move = AssetDatabase.LoadAllAssetsAtPath(path).OfType<AnimationClip>().Single(x=>x.name==name);
        if (!move.isHumanMotion || !move.isLooping) throw new InvalidOperationException("Check the original Humanoid clips.");
        var state = machine.AddState(name);
        state.motion = move;
        if (name=="Walk") { trial.period = move.length; machine.defaultState = state; }
    }
    EditorUtility.SetDirty(graph);
    AssetDatabase.SaveAssets();
    var actor = UnityEngine.Object.Instantiate(characterModel);
    actor.name = "Walker";
    trial.walker = actor.GetComponent<Animator>();
    if (!trial.walker || !trial.walker.avatar || !trial.walker.avatar.isHuman) throw new InvalidOperationException("Check the original Humanoid model.");
    trial.walker.runtimeAnimatorController = graph;
    trial.walker.applyRootMotion = true;
    trial.walker.cullingMode = AnimatorCullingMode.AlwaysAnimate;
    camera.transform.position = new Vector3(1,1,-5);
    camera.clearFlags = CameraClearFlags.SolidColor;
    camera.backgroundColor = new Color(.05f,.06f,.085f,1);
    var key = new GameObject("Key").AddComponent<Light>();
    key.type = LightType.Directional;
    key.transform.rotation = Quaternion.Euler(34,-20,0);
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/FootingTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_FOOTING_PLAYER" },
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
    if (createdGraph && !AssetDatabase.DeleteAsset("Assets/FootingMotion.controller")) throw new InvalidOperationException("Controller could not be retired.");
    if (string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
