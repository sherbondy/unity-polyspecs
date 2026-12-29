using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Playables;
using UnityEngine.Timeline;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Montage/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Montage project.");
var lastPath = last.path;
const string source = "Assets/MontageClient.unity";
const string client="Montage";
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
    var trial = new GameObject("Client").AddComponent<MontageTrial>();
    var timeline = ScriptableObject.CreateInstance<TimelineAsset>();
    AssetDatabase.CreateAsset(timeline, "Assets/Montage.playable");
    var director = trial.director = new GameObject("Director").AddComponent<PlayableDirector>();
    director.playOnAwake = false;
    director.timeUpdateMode = DirectorUpdateMode.Manual;
    director.extrapolationMode = DirectorWrapMode.Hold;
    director.playableAsset = timeline;
    var moving = trial.moving = GameObject.CreatePrimitive(PrimitiveType.Cube).transform;
    var actor = moving.gameObject.AddComponent<Animator>();
    actor.cullingMode = AnimatorCullingMode.AlwaysAnimate;
    actor.applyRootMotion = false;
    var track = timeline.CreateTrack<AnimationTrack>(null, "Actor");
    director.SetGenericBinding(track,actor);
    trial.score = track;
    var visible = timeline.CreateTrack<ActivationTrack>(null, "Beacon");
    trial.target = GameObject.CreatePrimitive(PrimitiveType.Sphere);
    trial.target.SetActive(false);
    director.SetGenericBinding(visible,trial.target);
    trial.beacon = visible;
    var signal = visible.CreateDefaultClip();
    signal.start = 1;
    signal.duration = 1;
    for(int i=0;i<2;i++)
    {
        var clip = new AnimationClip { name = "Motion" + i, frameRate = 60 };
        AssetDatabase.AddObjectToAsset(clip,timeline);
        var curve = AnimationCurve.Linear(0, i == 0 ? 1 : 3, 5, i == 0 ? 3 : 1);
        AnimationUtility.SetEditorCurve(clip,
            EditorCurveBinding.FloatCurve("", typeof(Transform), "m_LocalScale.x"),curve);
        var c = track.CreateClip(clip);
        c.start = .5 + i * 3;
        c.duration = 2;
        c.displayName = i == 0 ? "First" : "Last";
        c.easeInDuration = .5;
        c.easeOutDuration = .25;
        c.timeScale = 1.25;
        c.clipIn = .125;
    }
    foreach(var item in AssetDatabase.LoadAllAssetsAtPath("Assets/Montage.playable"))
        EditorUtility.SetDirty(item);
    EditorUtility.SetDirty(timeline);
    AssetDatabase.SaveAssets();
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/MontageTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_MONTAGE_PLAYER" },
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
    AssetDatabase.DeleteAsset("Assets/Montage.playable");
    if (string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
