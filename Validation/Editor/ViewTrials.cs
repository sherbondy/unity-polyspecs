// In a disposable URP project, verify a signed export against the same
// profile and layer assertions in the Unity Editor.
using System;
using System.IO;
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

var dir = Path.GetFullPath("Builds/Studio-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var palette = ScriptableObject.CreateInstance<VolumeProfile>();
try
{
    var cam = new GameObject("Main").AddComponent<Camera>();
    cam.tag = "MainCamera";
    cam.orthographic = true;
    var extra = cam.GetUniversalAdditionalCameraData();
    var marker = new GameObject("Trigger").AddComponent<ViewTrial>();
    marker.view = cam;
    extra.volumeLayerMask = 1;
    extra.volumeTrigger = marker.transform;
    extra.renderPostProcessing = true;
    extra.renderShadows = false;
    extra.requiresColorTexture = false;
    extra.requiresDepthTexture = true;
    var zone = new GameObject("Zone");
    zone.AddComponent<BoxCollider>().size = 2 * Vector3.one;
    var volume = zone.AddComponent<Volume>();
    volume.isGlobal = false;
    volume.blendDistance = 2;
    volume.weight = .5f;
    palette.Add<ColorAdjustments>().postExposure.Override(2);
    palette.Add<Vignette>().intensity.Override(.4f);
    volume.sharedProfile = palette;
    marker.region = volume;
    marker.palette = palette;

    var options = new BuildOptions
    {
        packageId = "dev.polyspecs.tests.viewstudio",
        extension = Path.GetFullPath("AgentScripts/ViewTrace.js"),
        includeAudio = false
    };
    var report = LensBuild.Build(dir, options);
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.issues };
    var target = RenderTexture.GetTemporary(32, 32);
    try
    {
        cam.targetTexture = target;
        cam.Render();
    }
    finally
    {
        cam.targetTexture = null;
        RenderTexture.ReleaseTemporary(target);
    }
    marker.Evaluate();
    if (marker.checks != 66 || marker.summary != "View PASS")
        throw new InvalidOperationException("Incomplete Unity view reference");
    File.WriteAllText(dir + "/reference.json",
        Newtonsoft.Json.JsonConvert.SerializeObject(new { marker.checks, marker.summary }));
    File.WriteAllText("Builds/latest-viewstudio.txt", dir);
    return new { dir, report.methods, report.packageBytes, report.signatureVerified, marker.checks, marker.summary };
}
finally
{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene, true);
    foreach (var item in palette.components) Object.DestroyImmediate(item);
    Object.DestroyImmediate(palette);
}
