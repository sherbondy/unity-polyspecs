// Copy SignalsTrial.cs to Assets and SignalsTrace.js to AgentScripts in a disposable URP project.
using System;
using System.IO;
using System.Collections.Generic;
using UnityEditor.Animations;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using BuildOptions = PolySpecs.Editor.BuildOptions;
using Object = UnityEngine.Object;

var previous = SceneManager.GetActiveScene();
if (!Application.isBatchMode || previous.isDirty || previous.rootCount > 0 ||
    SceneManager.sceneCount != 1 || Application.isPlaying ||
    EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed)
    throw new InvalidOperationException("Use a clean, empty batch project.");

var dir = Path.GetFullPath("Builds/Signals-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);

var transient = new List<Object>();
T Keep<T>(T obj) where T : Object
{
    obj.hideFlags = HideFlags.HideAndDontSave;
    transient.Add(obj);
    return obj;
}

try
{
    var controller=Keep(new AnimatorController {name="Control"});
    var machine=Keep(new AnimatorStateMachine {name="Base"});
    var states=new List<ChildAnimatorState>();
    controller.parameters=new[]{
        new AnimatorControllerParameter{name="Hand.Strength",type=AnimatorControllerParameterType.Float,defaultFloat=3f},
        new AnimatorControllerParameter{name="Free",type=AnimatorControllerParameterType.Float,defaultFloat=.25f},
        new AnimatorControllerParameter{name="Count",type=AnimatorControllerParameterType.Int,defaultInt=5}
    };
    foreach(var k in new[]{"Rest","Raise","Drop"}){
        var clip=Keep(new AnimationClip{name=k});
        if(k=="Rest")
            AnimationUtility.SetEditorCurve(clip,EditorCurveBinding.FloatCurve("",typeof(Transform),"m_LocalPosition.z"),AnimationCurve.Linear(0,0,1,1));
        else {
            AnimationUtility.SetEditorCurve(clip,EditorCurveBinding.FloatCurve("",typeof(Animator),"Hand.Strength"),
                k=="Raise"?AnimationCurve.Linear(0,1,1,2):AnimationCurve.Linear(0,-1,1,-2));
            AnimationUtility.SetEditorCurve(clip,EditorCurveBinding.FloatCurve("",typeof(Animator),"Count"),AnimationCurve.Linear(0,22,1,24));
        }
        var state=Keep(new AnimatorState{name=k,motion=clip});
        states.Add(new ChildAnimatorState{state=state});
    }
    machine.states=states.ToArray();
    machine.defaultState=states[0].state;
    controller.layers=new[] {new AnimatorControllerLayer{name="Base",stateMachine=machine,defaultWeight=1}};
    var a=new GameObject("Driver").AddComponent<Animator>();
    a.cullingMode=AnimatorCullingMode.AlwaysAnimate;
    a.runtimeAnimatorController=controller;
    var cam = new GameObject("Main").AddComponent<Camera>();
    cam.tag = "MainCamera";
    var marker = new GameObject("Trigger").AddComponent<SignalsTrial>();
    marker.driver = a;
    marker.layered = new GameObject("Layered").AddComponent<Animator>();
    marker.layered.cullingMode = AnimatorCullingMode.AlwaysAnimate;
    marker.layered.runtimeAnimatorController = controller;
    marker.controller = controller;
    Animator AddDriver(string name, bool custom)
    {
        var asset = Keep(new AnimatorController { name = name });
        asset.parameters = controller.parameters;
        var baseMotion = Keep(new AnimationClip { name = "Still" });
        var offset = Keep(new AnimationClip { name = "Offset" });
        AnimationUtility.SetEditorCurve(baseMotion, EditorCurveBinding.FloatCurve("", typeof(Transform), "m_LocalPosition.z"),
            AnimationCurve.Linear(0, 0, 1, 1));
        AnimationUtility.SetEditorCurve(offset, EditorCurveBinding.FloatCurve("", typeof(Animator), "Hand.Strength"),
            AnimationCurve.Linear(0, -1, 1, -2));
        void Curve(string key, float first, float last)
        {
            AnimationUtility.SetEditorCurve(offset, EditorCurveBinding.FloatCurve("Child", typeof(Transform), key),
                AnimationCurve.Linear(0, first, 1, last));
        }
        Curve("m_LocalPosition.x", 2, 7);
        Curve("m_LocalScale.y", 2, 4);
        Curve("localEulerAnglesRaw.z", 20, 160);
        if (custom) AnimationUtility.SetAdditiveReferencePose(offset, offset, .5f);
        AnimatorControllerLayer MakeLayer(AnimationClip value, bool additive)
        {
            var graph = Keep(new AnimatorStateMachine { name = value.name });
            var part = Keep(new AnimatorState { name = value.name, motion = value });
            graph.states = new[] { new ChildAnimatorState { state = part } };
            graph.defaultState = part;
            return new AnimatorControllerLayer
            {
                name = value.name, stateMachine = graph, defaultWeight = additive ? .6f : 1,
                blendingMode = additive ? AnimatorLayerBlendingMode.Additive : AnimatorLayerBlendingMode.Override
            };
        }
        asset.layers = new[] { MakeLayer(baseMotion, false), MakeLayer(offset, true) };
        var actor = new GameObject(name).AddComponent<Animator>();
        actor.cullingMode = AnimatorCullingMode.AlwaysAnimate;
        var child = new GameObject("Child").transform;
        child.SetParent(actor.transform, false);
        child.localPosition = new Vector3(10, 1, 7);
        child.localScale = new Vector3(3, 6, 7);
        child.localRotation = Quaternion.Euler(0, 0, 10);
        actor.runtimeAnimatorController = asset;
        return actor;
    }
    marker.first = AddDriver("Initial", false);
    marker.custom = AddDriver("Custom", true);
    var options = new BuildOptions
    {
        packageId = "dev.polyspecs.tests.signals",
        extension = Path.GetFullPath("AgentScripts/SignalsTrace.js"),
        includeAudio = false
    };
    var report = LensBuild.Build(dir, options);
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.issues };
    try { marker.Evaluate(); }
    catch (Exception ex) { return new { dir, marker.checks, error=ex.ToString() }; }
    File.WriteAllText(dir + "/reference.json",
        Newtonsoft.Json.JsonConvert.SerializeObject(new { marker.checks, marker.summary }));
    File.WriteAllText("Builds/latest-signals.txt", dir);
    return new { dir, report.methods, report.packageBytes, report.signatureVerified, marker.checks, marker.summary };
}
finally
{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene, true);
    foreach (var item in transient) if (item) Object.DestroyImmediate(item);
}
