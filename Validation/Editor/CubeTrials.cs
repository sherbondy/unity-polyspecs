// Copy CubeTrial.cs to Assets and CubeTrace.js to AgentScripts in a disposable URP project.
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

var dir = Path.GetFullPath("Builds/Probe-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var source = new Cubemap(8, TextureFormat.RGBA32, true) { name = "Tagged mips" };
try
{
    var cam = new GameObject("Main").AddComponent<Camera>();
    cam.tag = "MainCamera";
    var marker = new GameObject("Trigger").AddComponent<CubeTrial>();
    for (int face = 0; face < 6; face++)
    for (int level = 0; level < 4; level++)
    {
        var pixels = source.GetPixelData<Color32>(level, (CubemapFace)face);
        for (int i = 0; i < pixels.Length; i++)
            pixels[i] = new Color32((byte)(face * 35 + 3), (byte)(level * 37), (byte)i, 255);
    }
    source.Apply(false);
    ReflectionProbe Add(string label, float x)
    {
        var p = new GameObject(label).AddComponent<ReflectionProbe>();
        p.transform.position = Vector3.right * x;
        p.size = Vector3.one * 4;
        p.mode = ReflectionProbeMode.Custom;
        p.customBakedTexture = source;
        p.importance = 1;
        p.refreshMode = ReflectionProbeRefreshMode.OnAwake;
        return p;
    }
    marker.west = Add("West", 0);
    marker.east = Add("East", 2);
    marker.source = source;
    marker.shell = GameObject.CreatePrimitive(PrimitiveType.Cube).GetComponent<MeshRenderer>();
    var options = new BuildOptions
    {
        packageId = "dev.polyspecs.tests.probebox",
        extension = Path.GetFullPath("AgentScripts/CubeTrace.js"),
        includeAudio = false
    };
    var report = LensBuild.Build(dir, options);
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.issues };
    try { marker.Evaluate(); }
    catch (Exception ex) { return new { dir, marker.checks, error=ex.ToString() }; }
    File.WriteAllText(dir + "/reference.json",
        Newtonsoft.Json.JsonConvert.SerializeObject(new { marker.checks, marker.summary }));
    File.WriteAllText("Builds/latest-probebox.txt", dir);
    return new { dir, report.methods, report.packageBytes, report.signatureVerified, marker.checks, marker.summary };
}
finally
{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene, true);
    Object.DestroyImmediate(source);
}
