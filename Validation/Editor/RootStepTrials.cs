// Copy RootStepTrial.cs to Assets and RootStepTrace.js to AgentScripts in a disposable URP project.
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

var dir = Path.GetFullPath("Builds/RootStep-" + Guid.NewGuid().ToString("N"));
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
    var cam = new GameObject("Main").AddComponent<Camera>();
    cam.tag = "MainCamera";
    cam.transform.position = new Vector3(0, 1, -6);
    var actors = new List<Animator>();
    var signals = new List<RootStepTrial>();
    foreach (string prefix in new[] { "Root", "Motion" })
    {
        var clip = Keep(new AnimationClip { name = prefix + "Turn", frameRate = 60 });
        void Bind(string key, float a, float b)
        {
            var binding = EditorCurveBinding.FloatCurve("", typeof(Animator), prefix + key);
            AnimationUtility.SetEditorCurve(clip, binding, AnimationCurve.Linear(0, a, 1, b));
        }
        Bind("T.x", 0, 0);
        Bind("T.y", 0, 0);
        Bind("T.z", 0, 2);
        Bind("Q.x", 0, 0);
        Bind("Q.y", 0, prefix == "Root" ? .70710678f : -.70710678f);
        Bind("Q.z", 0, 0);
        Bind("Q.w", 1, .70710678f);
        var settings = AnimationUtility.GetAnimationClipSettings(clip);
        settings.loopTime = true;
        settings.loopBlendPositionY = true;
        AnimationUtility.SetAnimationClipSettings(clip, settings);
        var controller = Keep(new AnimatorController { name = prefix + "Loop" });
        var state = Keep(new AnimatorState { name = "Turn", motion = clip });
        var machine = Keep(new AnimatorStateMachine { name = "Preview" });
        machine.states = new[] { new ChildAnimatorState { state = state } };
        machine.defaultState = state;
        controller.layers = new[] { new AnimatorControllerLayer { name = "Base", stateMachine = machine, defaultWeight = 1 } };
        var parent = new GameObject(prefix + " stage").transform;
        parent.SetPositionAndRotation(new Vector3(prefix == "Root" ? -3 : 3, 0, 0), Quaternion.Euler(0, 30, 0));
        foreach (bool automatic in new[] { true, false })
        {
            var actor = GameObject.CreatePrimitive(PrimitiveType.Cube);
            actor.name = prefix + (automatic ? " Auto" : " Signal");
            actor.transform.SetParent(parent, false);
            actor.transform.localPosition = automatic ? Vector3.zero : Vector3.up;
            actor.transform.localScale = Vector3.one * .75f;
            var animator = actor.AddComponent<Animator>();
            animator.cullingMode = AnimatorCullingMode.AlwaysAnimate;
            animator.applyRootMotion = true;
            if (!automatic)
            {
                var signal = actor.AddComponent<RootStepTrial>();
                signal.source = animator;
                signals.Add(signal);
            }
            animator.runtimeAnimatorController = controller;
            actors.Add(animator);
        }
    }

    var options = new BuildOptions
    {
        packageId = "dev.polyspecs.tests.rootstep",
        extension = Path.GetFullPath("AgentScripts/RootStepTrace.js"),
        includeAudio = false
    };
    var report = LensBuild.Build(dir, options);
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.issues };
    foreach (var actor in actors)
    {
        actor.Rebind();
        actor.Update(0);
    }
    var samples = new List<float[]>();
    for (int frame = 1; frame <= 150; frame++)
    {
        float dt = 1f / (frame <= 30 ? 30 : frame <= 90 ? 60 : 50);
        foreach (var driver in actors) driver.Update(dt);
        var row = new List<float>();
        foreach (var driver in actors)
        {
            Vector3 p = driver.transform.position;
            Quaternion q = driver.transform.rotation;
            Vector3 delta = driver.deltaPosition;
            Quaternion rotation = driver.deltaRotation;
            row.AddRange(new[] { p.x, p.y, p.z, q.x, q.y, q.z, q.w,
                delta.x, delta.y, delta.z, rotation.x, rotation.y, rotation.z, rotation.w });
        }
        foreach (var signal in signals) row.AddRange(new[] { signal.count, signal.distance });
        samples.Add(row.ToArray());
    }
    var counts = signals.Select(c => c.count).ToArray();
    File.WriteAllText(dir + "/reference.json", Newtonsoft.Json.JsonConvert.SerializeObject(new { samples, counts }));
    File.WriteAllText("Builds/latest-rootstep.txt", dir);
    return new { dir, report.objects, report.methods, report.packageBytes, report.signatureVerified, counts,
        last = samples.Last().Take(3), warnings = report.issues.Select(i=>i.code).Distinct() };
}
finally
{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene, true);
    foreach (var item in transient) if (item) Object.DestroyImmediate(item);
}
