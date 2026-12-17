// Run in a saved, disposable URP project in batch Edit Mode.
// Put RenderRequestTrial.cs in Assets and RenderRequestTrace.js in AgentScripts.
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

// Use the URP template with the mobile renderer added at index 1 in the PC pipeline.
var previous = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || previous.isDirty || previous.rootCount > 0 ||
    SceneManager.sceneCount != 1 || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed)
    throw new InvalidOperationException("Use a clean, empty batch project.");

string label = "renderrequests";
string suffix = Guid.NewGuid().ToString("N");
var dir = Path.GetFullPath("Builds/Requests-" + suffix);
var trace = Path.GetFullPath("AgentScripts/check-" + suffix + ".js");
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var keep = new List<Object>();
var prior = RenderTexture.active;
var tex = new Texture2D(64, 64, TextureFormat.RGBA32, false);
try
{
    RenderTexture Target(string name)
    {
        var target = new RenderTexture(64, 64, 24, RenderTextureFormat.ARGB32) { name = name };
        keep.Add(target);
        return target;
    }
    Camera Lens(string name, int layer)
    {
        var camera = new GameObject(name).AddComponent<Camera>();
        camera.enabled = false;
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
        data.renderShadows = false;
        data.renderPostProcessing = false;
        data.antialiasing = AntialiasingMode.None;
        return camera;
    }
    void Tile(string name, int layer, float x, Color color)
    {
        var box = GameObject.CreatePrimitive(PrimitiveType.Cube);
        box.name = name;
        box.layer = layer;
        box.transform.position = new Vector3(x, 0, 0);
        box.transform.localScale = new Vector3(.5f, .5f, .15f);
        var mat = new Material(Shader.Find("Universal Render Pipeline/Unlit"));
        mat.color = color;
        box.GetComponent<MeshRenderer>().sharedMaterial = mat;
        keep.Add(mat);
    }
    int[] Sample(RenderTexture dst)
    {
        RenderTexture.active = dst;
        tex.ReadPixels(new Rect(0, 0, 64, 64), 0, 0);
        tex.Apply();
        var pixels = tex.GetPixels32();
        var result = new List<int>();
        foreach (int x in new[] { 5, 16, 25, 39, 48, 58 })
        {
            var c = pixels[32 * 64 + x];
            result.Add(c.r);
            result.Add(c.g);
            result.Add(c.b);
        }
        return result.ToArray();
    }
    var client = new GameObject("Trigger").AddComponent<RenderRequestTrial>();
    var main = client.view = Lens("Main", 21);
    main.tag = "MainCamera";
    main.gameObject.AddComponent<PolySpecs.PolyVolume>();
    main.targetTexture = Target("Prior");
    var layer = client.layer = Lens("Labels", 22);
    layer.enabled = true;
    layer.GetUniversalAdditionalCameraData().renderType = CameraRenderType.Overlay;
    main.GetUniversalAdditionalCameraData().cameraStack.Add(layer);
    client.reflection = Lens("Reflected", 23);
    client.reflection.targetTexture = client.mirror = Target("Mirror");
    client.single = Target("Single");
    client.stack = Target("Stack");
    Tile("Main tile", 21, -.5f, Color.red);
    Tile("Label", 22, .5f, Color.green);
    Tile("Reflection", 23, 0, Color.white);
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
        client.Evaluate();
    }
    finally { Application.logMessageReceived -= CheckRender; }
    if (faults.Count != 0) throw new InvalidOperationException(faults[0]);
    var reference = JsonConvert.SerializeObject(new
    {
        single = Sample(client.single),
        stack = Sample(client.stack),
        mirror = Sample(client.mirror)
    });
    client.trace = "";
    int checks = client.checks;
    client.checks = 0;
    File.WriteAllText(trace, "const requestPixels=" + reference + ";\n" + File.ReadAllText("AgentScripts/RenderRequestTrace.js"));
    var options = new BuildOptions { packageId = "dev.polyspecs.tests." + label, extension = trace, includeAudio = false };
    var report = LensBuild.Build(dir, options);
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.issues };
    File.WriteAllText(dir + "/reference.json", reference);
    File.WriteAllText("Builds/latest-" + label + ".txt", dir);
    return new { dir, label, reference, checks, report.methods, report.packageBytes, report.signatureVerified, report.issues };
}
finally
{
    RenderTexture.active = prior;
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene, true);
    foreach (var item in keep) Object.DestroyImmediate(item);
    Object.DestroyImmediate(tex);
    if (File.Exists(trace)) File.Delete(trace);
}
