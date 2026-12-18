// Copy ChannelsTrial.cs to Assets and ChannelsTrace.js to AgentScripts in a disposable URP project.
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

var dir = Path.GetFullPath("Builds/Channels-" + Guid.NewGuid().ToString("N"));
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
    var camera = new GameObject("Main").AddComponent<Camera>();
    camera.tag = "MainCamera";
    camera.transform.position = new Vector3(0, 0, -5);
    var marker = new GameObject("Trigger").AddComponent<ChannelsTrial>();
    var surface = GameObject.CreatePrimitive(PrimitiveType.Cube);
    surface.name = "Surface";
    surface.transform.SetParent(marker.transform, false);
    marker.surface = surface.GetComponent<MeshRenderer>();
    var material = Keep(new Material(Shader.Find("Universal Render Pipeline/Lit")) { name = "Probe" });
    material.SetFloat("_Metallic", .36f);
    marker.surface.sharedMaterial = material;
    var panel = new GameObject("Panel",typeof(RectTransform),typeof(Canvas)).GetComponent<RectTransform>();
    panel.SetParent(marker.transform, false);
    panel.GetComponent<Canvas>().renderMode = RenderMode.WorldSpace;
    panel.sizeDelta = new Vector2(400,200);
    panel.localScale = Vector3.one * .01f;
    var child = new GameObject("Card",typeof(RectTransform)).GetComponent<RectTransform>();
    child.SetParent(panel,false);
    child.anchorMin = new Vector2(.15f,.2f);
    child.anchorMax = new Vector2(.65f,.75f);
    child.anchoredPosition = new Vector2(-10,15);
    child.sizeDelta = new Vector2(40,20);
    marker.child = child;
    marker.group = child.gameObject.AddComponent<CanvasGroup>();
    var sparks = new GameObject("Sparks").AddComponent<ParticleSystem>();
    sparks.transform.SetParent(marker.transform,false);
    sparks.Stop(true,ParticleSystemStopBehavior.StopEmittingAndClear);
    var main = sparks.main;
    main.playOnAwake = false;
    main.startSize = new ParticleSystem.MinMaxCurve(.03f,.1f);
    main.startSpeed = 1;
    main.startColor = Color.white;
    marker.emitter = sparks;
    var clip = Keep(new AnimationClip { name = "Move", frameRate = 60 });
    void Column<T>(string path, string name, float start, float end, bool step=false)
    {
        var curve = AnimationCurve.Linear(0,start,1,end);
        if(step)curve = new AnimationCurve(new Keyframe(0,start,0,float.PositiveInfinity),
            new Keyframe(.5f,end,float.PositiveInfinity,0), new Keyframe(1,end));
        var binding = EditorCurveBinding.FloatCurve(path,typeof(T),name);
        AnimationUtility.SetEditorCurve(clip,binding,curve);
    }
    Column<ChannelsTrial>("","state.rate",1,7);
    Column<ChannelsTrial>("","samples.Array.data[1]",4,1);
    Column<ChannelsTrial>("","stateEnabled",0,1,true);
    Column<ChannelsTrial>("","counter",7,9,true);
    Column<MeshRenderer>("Surface","material._BaseColor.r",.3f,.9f);
    Column<MeshRenderer>("Surface","material._Metallic",.1f,.9f);
    Column<MeshRenderer>("Surface","material._BaseMap_ST.x",1,3);
    Column<MeshRenderer>("Surface","material._BaseMap_ST.y",.5f,.5f);
    Column<MeshRenderer>("Surface","material._BaseMap_ST.z",.2f,-.2f);
    Column<MeshRenderer>("Surface","material._OtherVector.w",1,-1);
    Column<MeshRenderer>("Surface","material._OtherColor.a",.3f,.8f);
    const string card = "Panel/Card";
    Column<RectTransform>(card,"m_AnchorMin.y",.2f,.35f);
    Column<RectTransform>(card,"m_AnchorMax.x",.65f,.85f);
    Column<RectTransform>(card,"m_AnchoredPosition.x",-10,24);
    Column<RectTransform>(card,"m_SizeDelta.y",20,-12);
    Column<RectTransform>(card,"m_Pivot.x",.25f,.75f);
    Column<RectTransform>(card,"localEulerAnglesRaw.z",15,65);
    Column<CanvasGroup>(card,"m_Alpha",.12f,.92f);
    Column<ParticleSystem>("Sparks","EmissionModule.rateOverTime.scalar",3,20);
    Column<ParticleSystem>("Sparks","InitialModule.startSize.minScalar",.03f,.11f);
    Column<ParticleSystem>("Sparks","InitialModule.startSize.scalar",.1f,.7f);
    Column<ParticleSystem>("Sparks","InitialModule.startSpeed.scalar",1,0);
    Column<ParticleSystem>("Sparks","InitialModule.startColor.maxColor.a",.5f,.9f);
    Column<ParticleSystem>("Sparks","InitialModule.startColor.maxColor.g",.2f,.8f);

    var machine = Keep(new AnimatorStateMachine {name="Base"});
    var state = Keep(new AnimatorState {name="Move", motion=clip});
    machine.states = new[] { new ChildAnimatorState {state=state} };
    machine.defaultState = state;
    var controller = Keep(new AnimatorController {name="Probe"});
    controller.layers = new[] { new AnimatorControllerLayer
        { name="Base", defaultWeight=1, stateMachine=machine } };
    marker.driver = marker.gameObject.AddComponent<Animator>();
    marker.driver.cullingMode = AnimatorCullingMode.AlwaysAnimate;
    marker.driver.runtimeAnimatorController = controller;
    var options = new BuildOptions
    {
        packageId = "dev.polyspecs.tests.channels",
        extension = Path.GetFullPath("AgentScripts/ChannelsTrace.js"),
        includeAudio = false
    };
    var report = LensBuild.Build(dir, options);
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.issues };
    try { marker.Evaluate(); }
    catch (Exception ex) { return new { dir, marker.checks, error=ex.ToString() }; }
    File.WriteAllText(dir + "/reference.json",
        Newtonsoft.Json.JsonConvert.SerializeObject(new { marker.checks, marker.summary }));
    File.WriteAllText("Builds/latest-channels.txt", dir);
    return new { dir, report.methods, report.packageBytes, report.signatureVerified, marker.checks, marker.summary };
}
finally
{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene, true);
    foreach (var item in transient) if (item) Object.DestroyImmediate(item);
}
