using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Animations;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Cadence/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Chorus project.");
var lastPath = last.path;
const string source = "Assets/ChorusClient.unity";
const string client="Chorus";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
var assets="Assets/"+client+"-"+Guid.NewGuid().ToString("N");
if (string.IsNullOrEmpty(AssetDatabase.CreateFolder("Assets", Path.GetFileName(assets))))
    throw new InvalidOperationException("Cannot create trial folder.");
bool saved = false;
try
{
    var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
    new GameObject("Main Camera").AddComponent<Camera>().tag = "MainCamera";
    var trial = new GameObject("Client").AddComponent<ChorusTrial>();
    AnimationClip Clip(string key, float from, float to, bool old)
    {
        var clip = new AnimationClip { legacy=old, frameRate=60, name=key };
        AnimationUtility.SetEditorCurve(clip, EditorCurveBinding.FloatCurve("Marker", typeof(Transform),
            "m_LocalPosition.x"), AnimationCurve.Linear(0, from, 1, to));
        AssetDatabase.CreateAsset(clip, assets + "/" + key + ".anim");
        return clip;
    }
    trial.low = Clip("Low", 1, 5, false);
    trial.high = Clip("High", 8, 12, false);
    var oldClip = Clip("Chime", 0, 6, true);
    foreach (var clip in new[] {trial.low, oldClip})
    {
        var cue = new AnimationEvent {
            time = clip.legacy ? .35f : .2f, functionName = "Hear", floatParameter=2.5f, intParameter=-17,
            stringParameter="pulse", objectReferenceParameter=trial.high
        };
        AnimationUtility.SetAnimationEvents(clip, new[] { cue });
    }
    var ctl = AnimatorController.CreateAnimatorControllerAtPath(assets + "/Player.controller");
    ctl.AddParameter(new AnimatorControllerParameter { name="Speed", type=AnimatorControllerParameterType.Float, defaultFloat=1.75f });
    ctl.AddParameter(new AnimatorControllerParameter { name="Index", type=AnimatorControllerParameterType.Int, defaultInt=-9 });
    ctl.AddParameter(new AnimatorControllerParameter { name="Live", type=AnimatorControllerParameterType.Bool, defaultBool=true });
    ctl.AddParameter("Action", AnimatorControllerParameterType.Trigger);
    var layer=ctl.layers[0].stateMachine;
    var beat=layer.AddState("Beat");
    beat.motion=trial.low;
    var rise=layer.AddState("Rise");
    rise.motion=trial.high;
    layer.defaultState=beat;
    EditorUtility.SetDirty(ctl);
    AssetDatabase.SaveAssets();
    trial.machine=ctl;
    Transform Tip(GameObject go)
    {
        var t=new GameObject("Marker").transform;
        t.SetParent(go.transform, false);
        t.localPosition=new Vector3(-1,0,0);
        return t;
    }
    trial.actor=new GameObject("Controller").AddComponent<Animator>();
    Tip(trial.actor.gameObject);
    trial.actor.cullingMode=AnimatorCullingMode.AlwaysAnimate;
    trial.actor.runtimeAnimatorController=ctl;
    trial.actor.gameObject.AddComponent<ChorusCue>().trial=trial;
    trial.legacy=new GameObject("Legacy").AddComponent<Animation>();
    Tip(trial.legacy.gameObject);
    trial.legacy.cullingType=AnimationCullingType.AlwaysAnimate;
    trial.legacy.playAutomatically=false;
    trial.legacy.AddClip(oldClip,"Chime");
    trial.legacy.clip=oldClip;
    trial.legacy.gameObject.AddComponent<ChorusCue>().trial=trial;
    trial.rigs=new Animator[5];
    trial.tips=new Transform[5];
    for(int i=0;i<5;i++)
    {
        var rig=new GameObject("Rig "+i);
        var receiver=rig.AddComponent<ChorusCue>();
        receiver.graph=i+1;
        receiver.trial=trial;
        trial.tips[i]=Tip(rig);
        trial.rigs[i]=rig.AddComponent<Animator>();
        trial.rigs[i].cullingMode=AnimatorCullingMode.AlwaysAnimate;
    }
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/ChorusTrace.js"), apiUsageFrame = -1
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_CHORUS_PLAYER" },
        options = UnityEditor.BuildOptions.StrictMode
    });
    if (result.summary.result != UnityEditor.Build.Reporting.BuildResult.Succeeded)
        throw new InvalidOperationException("Reference player failed.");
    File.WriteAllText("Builds/latest-" + client.ToLowerInvariant() + ".txt", dir);
    return new { dir, report.methods, report.packageBytes, report.accepted, report.signatureVerified,
        issues = report.issues.Select(i => i.code).ToArray() };
}
finally
{
    if (string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if(!AssetDatabase.DeleteAsset(assets)) throw new InvalidOperationException("Cannot clean trial assets.");
    if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
