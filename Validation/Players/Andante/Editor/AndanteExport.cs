using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using TMPro;
using UnityEngine.Timeline;
using UnityEngine.Playables;
using UnityEngine.Animations;
using global::Timeline.Samples;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Andante/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Andante project.");
var lastPath = last.path;
const string source = "Assets/AndanteClient.unity";
const string client="Andante";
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
    var trial = new GameObject("Client").AddComponent<AndanteTrial>();
    var timeline = ScriptableObject.CreateInstance<TimelineAsset>();
    AssetDatabase.CreateAsset(timeline, "Assets/Andante.playable");
    var director = trial.director = new GameObject("Score").AddComponent<PlayableDirector>();
    director.playOnAwake = false;
    director.timeUpdateMode = DirectorUpdateMode.Manual;
    director.extrapolationMode = DirectorWrapMode.Hold;
    director.playableAsset = timeline;
    var moving = trial.moving = GameObject.CreatePrimitive(PrimitiveType.Cube).transform;
    moving.position = new Vector3(1,1,1);
    var first = new GameObject("Origin").transform;
    first.position = new Vector3(-3,-1,0);
    first.rotation = Quaternion.Euler(0,15,0);
    var lastPoint = new GameObject("Terminus").transform;
    lastPoint.position = new Vector3(3,3,2);
    lastPoint.rotation = Quaternion.Euler(0,75,0);
    var motion = timeline.CreateTrack<TweenTrack>(null, "Move");
    director.SetGenericBinding(motion,moving);
    var flight = motion.CreateClip<TweenClip>();
    flight.start = .5;
    flight.duration = 2;
    var tween = (TweenClip)flight.asset;
    tween.startLocation = new ExposedReference<Transform> {exposedName = new PropertyName("Start")};
    tween.endLocation = new ExposedReference<Transform> {exposedName = new PropertyName("Finish")};
    director.SetReferenceValue(tween.startLocation.exposedName,first);
    director.SetReferenceValue(tween.endLocation.exposedName,lastPoint);
    tween.curve = AnimationCurve.EaseInOut(0,0,1,1);
    var canvas = new GameObject("Chapters",typeof(RectTransform)).AddComponent<Canvas>();
    canvas.renderMode = RenderMode.ScreenSpaceOverlay;
    var panel = new GameObject("Caption",typeof(RectTransform));
    panel.transform.SetParent(canvas.transform,false);
    var label = panel.AddComponent<TextMeshProUGUI>();
    if (!TMP_Settings.defaultFontAsset) throw new Exception("Import TMP Essential Resources.");
    label.font = TMP_Settings.defaultFontAsset;
    label.text = "Ready";
    label.rectTransform.sizeDelta = new Vector2(360,80);
    label.color = Color.white;
    label.fontSize = 22;
    trial.caption = label;
    var text = timeline.CreateTrack<TextTrack>(null,"Captions");
    director.SetGenericBinding(text,label);
    for(int i=0;i<2;i++)
    {
        var card = text.CreateClip<TextPlayableAsset>();
        card.start = .25 + 1.25*i;
        card.duration = 1.75;
        var sourceCard = (TextPlayableAsset)card.asset;
        sourceCard.template.color = i==0 ? Color.red : Color.blue;
        sourceCard.template.text = i==0 ? "North" : "West";
        sourceCard.template.fontSize = 20 + i*10;
        if(i==0)
        {
            card.blendOutDuration = .5;
            card.CreateCurves("Caption alpha");
            AnimationUtility.SetEditorCurve(card.curves,
                EditorCurveBinding.FloatCurve("", typeof(TextPlayableAsset), "color.a"),
                AnimationCurve.Linear(0,1,1.75f,.125f));
        }
        else card.blendInDuration = .5;
    }
    var speed = timeline.CreateTrack<TimeDilationTrack>(null,"Speed");
    trial.pace = speed;
    var effect = speed.CreateClip<TimeDilationPlayableAsset>();
    effect.start = .25;
    effect.duration = 3;
    effect.CreateCurves("Speed ramp");
    var ramp = AnimationCurve.EaseInOut(0,.25f,3,1.75f);
    AnimationUtility.SetEditorCurve(effect.curves,
        EditorCurveBinding.FloatCurve("", typeof(TimeDilationPlayableAsset), "timeScale"), ramp);
    foreach(var item in AssetDatabase.LoadAllAssetsAtPath("Assets/Andante.playable"))
        EditorUtility.SetDirty(item);
    EditorUtility.SetDirty(timeline);
    AssetDatabase.SaveAssets();
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/AndanteTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_ANDANTE_PLAYER" },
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
    AssetDatabase.DeleteAsset("Assets/Andante.playable");
    if (string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
