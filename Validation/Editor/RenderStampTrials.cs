// Run in a saved, disposable URP project in batch Edit Mode.
// Put RenderStampTrial.cs and RenderStampFeature.cs in Assets and RenderStampTrace.js in AgentScripts.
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

string label = "renderstamp";
string suffix = Guid.NewGuid().ToString("N");
var dir = Path.GetFullPath("Builds/Stamps-" + suffix);
var trace = Path.GetFullPath("AgentScripts/check-" + suffix + ".js");
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var keep = new List<Object>();
var prior = RenderTexture.active;
var tex = new Texture2D(64, 64, TextureFormat.RGBA32, false);
List<ScriptableRendererFeature> features = null;
var feature = ScriptableObject.CreateInstance<RenderStampFeature>();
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
    main.tag = "MainCamera";
    main.gameObject.AddComponent<PolySpecs.PolyVolume>();
    main.targetTexture = Target("Main");
    var client = main.gameObject.AddComponent<RenderStampTrial>();
    var box = GameObject.CreatePrimitive(PrimitiveType.Cube);
    box.name = "Source";
    box.transform.position = new Vector3(-.25f, 0, 0);
    box.transform.localScale = new Vector3(.24f, .5f, .1f);
    box.layer = 25;
    client.source = box.GetComponent<MeshRenderer>();
    client.box = box.GetComponent<MeshFilter>().sharedMesh;
    client.red = Paint(Color.red);
    client.cyan = Paint(Color.cyan);
    client.green = Paint(Color.green);
    client.yellow = Paint(Color.yellow);
    client.source.sharedMaterial = client.cyan;
    client.separate = Target("Side");
    client.tint = Target("Copy");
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
    try
    {
        main.Render();
    }
    finally { Application.logMessageReceived -= CheckRender; }
    if (faults.Count != 0) throw new InvalidOperationException(string.Join(" | ", faults.Take(3)));
    if (client.raster != 1 || client.extra != 1 || client.unsafeDraw != 1 ||
        Shader.GetGlobalFloat("_ProofStamp") != 7.25f)
        throw new InvalidOperationException("Incomplete Unity draw reference.");
    var reference = JsonConvert.SerializeObject(new
    {
        client.shadowInputs,
        primary = Sample(main.targetTexture),
        extra = Sample(client.tint),
        side = Sample(client.separate)
    });
    client.OnDisable();
    client.raster = client.extra = client.unsafeDraw = client.shadowInputs = 0;
    File.WriteAllText(trace, "const stampPixels=" + reference + ";\n" + File.ReadAllText("AgentScripts/RenderStampTrace.js"));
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
