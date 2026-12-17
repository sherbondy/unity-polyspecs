// Copy SpriteGridTrial.cs to Assets and SpriteGridTrace.js to AgentScripts in a disposable URP project.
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

var dir = Path.GetFullPath("Builds/SpriteGrid-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);

try
{
    var cam = new GameObject("Main").AddComponent<Camera>();
    cam.tag = "MainCamera";
    var marker = new GameObject("Trigger").AddComponent<SpriteGridTrial>();
    var low = new GameObject("Low").AddComponent<Camera>();
    low.enabled = false;
    low.orthographic = true;
    low.clearFlags = CameraClearFlags.SolidColor;
    var grid = low.gameObject.AddComponent<PixelPerfectCamera>();
    grid.refResolutionX = 128;
    grid.refResolutionY = 72;
    grid.assetsPPU = 24;
    marker.pixelCamera = low;
    var stars = new GameObject("Stars").AddComponent<ParticleSystem>();
    stars.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
    var main = stars.main;
    main.startLifetime = float.PositiveInfinity;
    main.playOnAwake = false;
    var emission = stars.emission;
    emission.enabled = false;
    marker.stars = stars;
    var options = new BuildOptions
    {
        packageId = "dev.polyspecs.tests.spritegrid",
        extension = Path.GetFullPath("AgentScripts/SpriteGridTrace.js"),
        includeAudio = false
    };
    var report = LensBuild.Build(dir, options);
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.issues };
    try { marker.Evaluate(); }
    catch (Exception ex) { return new { dir, marker.checks, error=ex.ToString() }; }
    File.WriteAllText(dir + "/reference.json",
        Newtonsoft.Json.JsonConvert.SerializeObject(new { marker.checks, marker.summary }));
    File.WriteAllText("Builds/latest-spritegrid.txt", dir);
    return new { dir, report.methods, report.packageBytes, report.signatureVerified, marker.checks, marker.summary };
}
finally
{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene, true);

}
