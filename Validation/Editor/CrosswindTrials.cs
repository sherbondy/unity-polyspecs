// Run in a saved, disposable URP project in batch Edit Mode.
// Put Crosswind.shader and CrosswindFeature.cs in Assets and CrosswindTrace.js in AgentScripts.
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

string label = "crosswind";
string suffix = Guid.NewGuid().ToString("N");
var dir = Path.GetFullPath("Builds/Filters-" + suffix);
var trace = Path.GetFullPath("AgentScripts/check-" + suffix + ".js");
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var keep = new List<Object>();
var prior = RenderTexture.active;
var tex = new Texture2D(64, 64, TextureFormat.RGBA32, false);
List<ScriptableRendererFeature> features = null;
var feature = ScriptableObject.CreateInstance<CrosswindFeature>();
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
    var mainTarget = Target("Main");
    string Sample()
    {
        RenderTexture.active = mainTarget;
        tex.ReadPixels(new Rect(0, 0, 64, 64), 0, 0);
        tex.Apply();
        var result = new List<byte>();
        foreach (var c in tex.GetPixels32())
        {
            result.Add(c.r);
            result.Add(c.g);
            result.Add(c.b);
        }
        return Convert.ToBase64String(result.ToArray());
    }
    void Square(string name, float x, float y, float w, float h, float z, Color color)
    {
        var surface = GameObject.CreatePrimitive(PrimitiveType.Quad);
        surface.name = name;
        surface.transform.position = new Vector3(x, y, z);
        surface.transform.localScale = new Vector3(w, h, 1);
        surface.layer = 21;
        var mat = new Material(Shader.Find("Universal Render Pipeline/Unlit"));
        mat.color = color;
        surface.GetComponent<Renderer>().sharedMaterial = mat;
        keep.Add(mat);
    }
    var main = Lens("Scope", 21);
    main.tag = "MainCamera";
    main.gameObject.AddComponent<PolySpecs.PolyVolume>();
    main.targetTexture = mainTarget;
    Square("Cape", -.5f, .375f, 1, 1.25f, 0, Color.yellow);
    Square("Shoal", .25f, -.4375f, .75f, 1.125f, -.25f, Color.red);
    Square("Break", .9375f, .375f, .125f, 1.125f, -.5f, Color.green);
    main.Render();
    var renderer = UniversalRenderPipeline.asset.GetRenderer(1);
    features = (List<ScriptableRendererFeature>)typeof(ScriptableRenderer)
        .GetProperty("rendererFeatures", System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic)
        .GetValue(renderer);
    feature.name = "Crosswind";
    feature.Create();
    features.Add(feature);
    var faults = new List<string>();
    void CheckRender(string message, string stack, LogType kind)
    {
        if (kind == LogType.Error || kind == LogType.Exception || kind == LogType.Assert)
            faults.Add(message);
    }
    var images = new List<string>();
    Application.logMessageReceived += CheckRender;
    try
    {
        foreach (float distance in new float[] { 1, 1.5f, 3 })
        {
            feature.interval = distance;
            main.Render();
            images.Add(Sample());
        }
        feature.SetActive(false);
        main.Render();
        images.Add(Sample());
    }
    finally { Application.logMessageReceived -= CheckRender; }
    if (faults.Count != 0) throw new InvalidOperationException(string.Join(" | ", faults.Take(3)));
    if (feature.passes != 2 || feature.draws != 3 || images.Distinct().Count() != images.Count)
        throw new InvalidOperationException("Incomplete Unity filter reference. Passes " + feature.passes + ", draws "
            + feature.draws + ", distinct images " + images.Distinct().Count());
    var reference = JsonConvert.SerializeObject(new { feature.passes, feature.draws, images });
    Object.DestroyImmediate(feature.filter);
    feature.filter = null;
    feature.draws = feature.passes = 0;
    feature.interval = 1;
    feature.SetActive(true);
    File.Copy("AgentScripts/CrosswindTrace.js", trace);
    var options = new BuildOptions { packageId = "dev.polyspecs.tests." + label, extension = trace, includeAudio = false };
    var report = LensBuild.Build(dir, options);
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.issues };
    File.WriteAllText(dir + "/reference.json", reference);
    File.WriteAllText("Builds/latest-" + label + ".txt", dir);
    return new { dir, label, report.methods, report.packageBytes, report.signatureVerified, report.issues };
}
finally
{
    features?.Remove(feature);
    if (feature.filter) Object.DestroyImmediate(feature.filter);
    Object.DestroyImmediate(feature);
    RenderTexture.active = prior;
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene, true);
    Object.DestroyImmediate(tex);
    foreach (var resource in keep) Object.DestroyImmediate(resource);
    if (File.Exists(trace)) File.Delete(trace);
}
