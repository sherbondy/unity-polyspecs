// Copy HighVolumeTrial.cs to Assets and HighVolumeTrace.js to AgentScripts in a disposable HDRP project.
using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.HighDefinition;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using BuildOptions = PolySpecs.Editor.BuildOptions;
using Object = UnityEngine.Object;

var previous = SceneManager.GetActiveScene();
if (!Application.isBatchMode || previous.isDirty || previous.rootCount > 0 ||
    SceneManager.sceneCount != 1 || Application.isPlaying ||
    EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed)
    throw new InvalidOperationException("Use a clean, empty batch project.");

var dir = Path.GetFullPath("Builds/HighVolume-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var profile = ScriptableObject.CreateInstance<VolumeProfile>();
try
{
    var cam = new GameObject("Main").AddComponent<Camera>();
    cam.tag = "MainCamera";
    var marker = new GameObject("Trigger").AddComponent<HighVolumeTrial>();

    marker.room = new GameObject("Sunroom").AddComponent<Volume>();
    marker.room.isGlobal = true;
    marker.room.sharedProfile = profile;
    var bloom = profile.Add<Bloom>(false);
    bloom.intensity.Override(.75f);
    bloom.threshold.Override(2);
    bloom.anamorphic.Override(false);
    var sky = profile.Add<VisualEnvironment>(false);
    sky.skyType.Override(3);
    sky.windSpeed.Override(18);

    var options = new BuildOptions
    {
        packageId = "dev.polyspecs.tests.highvolume",
        extension = Path.GetFullPath("AgentScripts/HighVolumeTrace.js"),
        includeAudio = false
    };
    var report = LensBuild.Build(dir, options);
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.issues };
    try { marker.Evaluate(); }
    catch (Exception ex) { return new { dir, marker.checks, error=ex.ToString() }; }
    File.WriteAllText(dir + "/reference.json",
        Newtonsoft.Json.JsonConvert.SerializeObject(new { marker.checks, marker.summary }));
    File.WriteAllText("Builds/latest-highvolume.txt", dir);
    return new { dir, report.methods, report.packageBytes, report.signatureVerified, marker.checks, marker.summary };
}
finally
{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene, true);
    foreach (var item in profile.components) if (item) Object.DestroyImmediate(item);
    Object.DestroyImmediate(profile);
}
