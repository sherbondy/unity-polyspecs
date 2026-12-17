// Run in a saved, disposable URP project in batch Edit Mode.
// Put RenderListTrial.cs and RenderListFeature.cs in Assets and RenderListTrace.js in AgentScripts.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.SceneManagement;
using Newtonsoft.Json;
using PolySpecs.Editor;
using BuildOptions = PolySpecs.Editor.BuildOptions;
using Object = UnityEngine.Object;

var previous = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || previous.isDirty || previous.rootCount > 0 ||
    SceneManager.sceneCount != 1 || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed)
    throw new InvalidOperationException("Use a clean, empty batch project.");

string label = "renderlist";
string suffix = Guid.NewGuid().ToString("N");
var dir = Path.GetFullPath("Builds/Lists-" + suffix);
var trace = Path.GetFullPath("AgentScripts/check-" + suffix + ".js");
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var keep = new List<Object>();
var prior = RenderTexture.active;
var tex = new Texture2D(64, 64, TextureFormat.RGBA32, false);
List<ScriptableRendererFeature> features = null;
var feature = ScriptableObject.CreateInstance<RenderListFeature>();
try
{
    RenderTexture Target(string name)
    {
        var target = new RenderTexture(64, 64, name == "Main" ? 24 : 0, RenderTextureFormat.ARGB32) { name = name };
        keep.Add(target);
        return target;
    }
    Camera Lens(string name, int layer)
    {
        var camera = new GameObject(name).AddComponent<Camera>();
        camera.enabled = true;
        camera.transform.position = Vector3.back * 3;
        camera.clearFlags = CameraClearFlags.SolidColor;
        camera.backgroundColor = Color.blue;
        camera.orthographic = true;
        camera.orthographicSize = 1;
        camera.aspect = 1;
        camera.allowMSAA = false;
        camera.allowHDR = false;
        camera.cullingMask = 1 << layer;
        var data = camera.GetUniversalAdditionalCameraData();
        data.SetRenderer(1);
        data.renderShadows = false;
        data.renderPostProcessing = false;
        data.antialiasing = AntialiasingMode.None;
        return camera;
    }
    int[] Sample(RenderTexture dst)
    {
        RenderTexture.active = dst;
        tex.ReadPixels(new Rect(0, 0, 64, 64), 0, 0);
        tex.Apply();
        var pixels = tex.GetPixels32();
        var result = new List<int>();
        foreach (int x in new[] { 2, 8, 16, 24, 32, 40, 48, 56, 62 })
        {
            var c = pixels[32 * 64 + x];
            result.Add(c.r);
            result.Add(c.g);
            result.Add(c.b);
        }
        return result.ToArray();
    }
    Material Paint(Color color)
    {
        var mat = new Material(Shader.Find("Universal Render Pipeline/Unlit"));
        mat.enableInstancing = true;
        mat.color = color;
        keep.Add(mat);
        return mat;
    }
    var main = Lens("Scope", 21);
    main.cullingMask = (1 << 20) | (1 << 21) | (1 << 22);
    main.tag = "MainCamera";
    main.gameObject.AddComponent<PolySpecs.PolyVolume>();
    main.targetTexture = Target("Main");
    var client = main.gameObject.AddComponent<RenderListTrial>();
    void Patch(int layer, float x, float width, Color color)
    {
        var box = GameObject.CreatePrimitive(PrimitiveType.Cube);
        box.name = "Patch" + layer;
        box.transform.position = new Vector3(x, 0, 0);
        box.transform.localScale = new Vector3(width, .5f, .1f);
        box.layer = layer;
        box.GetComponent<MeshRenderer>().sharedMaterial = Paint(color);
    }
    Patch(20, -.40f, .65f, Color.white);
    Patch(21, 0, 1.78f, Color.green);
    Patch(22, .625f, .5f, Color.cyan);
    client.shader = Shader.Find("Universal Render Pipeline/Unlit");
    client.red = Paint(Color.red);
    main.Render();
    var renderer = UniversalRenderPipeline.asset.GetRenderer(1);
    features = (List<ScriptableRendererFeature>)typeof(ScriptableRenderer)
        .GetProperty("rendererFeatures", System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic)
        .GetValue(renderer);
    feature.name = "Print";
    feature.Create();
    features.Add(feature);
    var faults = new List<string>();
    void CheckRender(string message, string stack, LogType kind)
    {
        if (kind == LogType.Error || kind == LogType.Exception || kind == LogType.Assert)
            faults.Add(message);
    }
    Application.logMessageReceived += CheckRender;
    var samples = new List<int[]>();
    try
    {
        for (int i = 0; i < 2; ++i)
        {
            client.phase = i;
            main.Render();
            samples.Add(Sample(main.targetTexture));
        }
    }
    finally { Application.logMessageReceived -= CheckRender; }
    if (faults.Count != 0) throw new InvalidOperationException(string.Join(" | ", faults.Take(3)));
    if (client.passes != 2 || client.checks != 10)
        throw new InvalidOperationException("Incomplete Unity renderer list.");
    var reference = JsonConvert.SerializeObject(new { samples, client.checks });
    client.passes = client.checks = client.phase = 0;
    File.WriteAllText(trace, "const listPixels=" + reference + ";\n" + File.ReadAllText("AgentScripts/RenderListTrace.js"));
    var options = new BuildOptions { packageId = "dev.polyspecs.tests." + label, extension = trace, includeAudio = false };
    var report = LensBuild.Build(dir, options);
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.issues };
    File.WriteAllText(dir + "/reference.json", reference);
    File.WriteAllText("Builds/latest-" + label + ".txt", dir);
    return new { dir, label, reference, report.methods, report.packageBytes, report.signatureVerified, report.issues };
}
finally
{
    features?.Remove(feature);
    Object.DestroyImmediate(feature);
    RenderTexture.active = prior;
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene, true);
    foreach (var item in keep) Object.DestroyImmediate(item);
    Object.DestroyImmediate(tex);
    if (File.Exists(trace)) File.Delete(trace);
}
