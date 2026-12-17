// Copy ActorTrial, ActorStamp, FourActor and StageStamp to Assets.
// Place ActorTrace.js in AgentScripts. This builds the exact controller
// used to capture the reference by evaluating Unity's Animator.Update.
// Run this in batch Edit Mode.
using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using BuildOptions = PolySpecs.Editor.BuildOptions;
using Object = UnityEngine.Object;

var previous = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling ||
    EditorUtility.scriptCompilationFailed || previous.isDirty || SceneManager.sceneCount != 1 ||
    string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Run in a clean batch project with a saved scene.");

Directory.CreateDirectory("Builds");
string dest = Path.GetFullPath("Builds/actors-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
string path = "Assets/Actors" + Guid.NewGuid().ToString("N");
AssetDatabase.CreateFolder("Assets", Path.GetFileName(path));
try
{
    var cam = new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag = "MainCamera";
    var first = new GameObject("First").AddComponent<Animator>();
    var second = new GameObject("Second").AddComponent<Animator>();
    var ctl = UnityEditor.Animations.AnimatorController.CreateAnimatorControllerAtPath(path + "/Actors.controller");
    var layer = ctl.layers[0];
    layer.iKPass = true;
    ctl.layers = new[] { layer };
    var root = layer.stateMachine;
    root.AddStateMachineBehaviour<ActorStamp>().number = 5;
    var idle = root.AddState("Idle");
    var sub = root.AddStateMachine("Run");
    sub.AddStateMachineBehaviour<ActorStamp>().number = 4;
    var sprint = sub.AddState("Sprint");
    root.defaultState = idle;
    sub.defaultState = sprint;
    idle.AddStateMachineBehaviour<ActorStamp>().number = 1;
    idle.AddStateMachineBehaviour<StageStamp>();
    sprint.AddStateMachineBehaviour<ActorStamp>().number = 2;
    sub.AddStateMachineBehaviour<FourActor>();
    idle.AddStateMachineBehaviour<FourActor>();
    var clip = new AnimationClip { name = "Shift", frameRate = 30 };
    AnimationUtility.SetEditorCurve(clip, EditorCurveBinding.FloatCurve("Marker", typeof(Transform), "m_LocalPosition.x"), AnimationCurve.Linear(0, 0, 1, 2));
    AssetDatabase.CreateAsset(clip, path + "/Shift.anim");
    idle.motion = sprint.motion = clip;
    foreach (var a in new[] { first, second })
    {
        var marker = new GameObject("Marker");
        marker.transform.SetParent(a.transform, false);
        a.cullingMode = AnimatorCullingMode.AlwaysAnimate;
        a.applyRootMotion = false;
        a.runtimeAnimatorController = ctl;
    }
    ctl.AddParameter("Go", AnimatorControllerParameterType.Trigger);
    var jump = idle.AddTransition(sub);
    jump.hasExitTime = false;
    jump.hasFixedDuration = true;
    jump.duration = .12f;
    jump.AddCondition(UnityEditor.Animations.AnimatorConditionMode.If, 0, "Go");
    ctl.AddParameter("Rest", AnimatorControllerParameterType.Trigger);
    var rest = sprint.AddExitTransition();
    rest.hasExitTime = false;
    rest.hasFixedDuration = true;
    rest.duration = .07f;
    rest.AddCondition(UnityEditor.Animations.AnimatorConditionMode.If, 0, "Rest");
    root.AddStateMachineTransition(sub, idle);
    EditorUtility.SetDirty(ctl);
    var client = new GameObject("Client").AddComponent<ActorTrial>();
    client.first = first;
    client.second = second;
    var options = new BuildOptions
    {
        packageId = "dev.polyspecs.tests.actors",
        includeBuildScenes = false,
        apiUsageFrame = 75,
        extension = Path.GetFullPath("AgentScripts/ActorTrace.js")
    };
    var r = LensBuild.Build(dest, options);
    if (!r.accepted || !r.signatureVerified)
        throw new InvalidDataException("Inspect " + Path.Combine(dest, "report.json"));
    File.WriteAllText("Builds/latest-actors.txt", dest);
    return new
    {
        r.methods,
        r.signatureVerified,
        r.packageBytes
    };
}
finally
{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene, true);
    AssetDatabase.DeleteAsset(path);
}
