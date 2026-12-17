// Run in a saved, disposable URP project in batch Edit Mode.
// Put VertexStreamTrial.cs and PaintCards.compute in Assets and VertexStreamTrace.js in AgentScripts.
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

string label = "vertexroom";
string suffix = Guid.NewGuid().ToString("N");
var dir = Path.GetFullPath("Builds/Streams-" + suffix);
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
        var mat = new Material(Shader.Find("Universal Render Pipeline/Particles/Unlit"));
        mat.enableInstancing = false;
        mat.color = color;
        keep.Add(mat);
        return mat;
    }
    var main = Lens("Scope", 21);
    main.cullingMask = (1 << 20) | (1 << 21) | (1 << 22);
    main.tag = "MainCamera";
    main.gameObject.AddComponent<PolySpecs.PolyVolume>();
    main.targetTexture = Target("Main");
    var client = main.gameObject.AddComponent<VertexStreamTrial>();
    var source = new Mesh { name = "Shared card" };
    keep.Add(source);
    source.vertices = new[] { new Vector3(-.22f, -.3f), new Vector3(-.22f, .3f), new Vector3(.22f, .3f), new Vector3(.22f, -.3f) };
    source.colors = Enumerable.Repeat(Color.red, 4).ToArray();
    source.triangles = new[] { 0, 1, 2, 0, 2, 3 };
    var paint = new Mesh { name = "Green paint" };
    keep.Add(paint);
    paint.SetVertexBufferParams(4, new VertexAttributeDescriptor(VertexAttribute.Color, VertexAttributeFormat.UNorm8, 4));
    paint.SetVertexBufferData(Enumerable.Repeat(new Color32(0, 255, 0, 255), 4).ToArray(), 0, 0, 4);
    var paper = Paint(Color.white);
    MeshRenderer Card(string name, float x, Mesh mesh)
    {
        var go = new GameObject(name) { layer = 21 };
        go.transform.position = new Vector3(x, 0, 0);
        go.AddComponent<MeshFilter>().sharedMesh = mesh;
        var r = go.AddComponent<MeshRenderer>();
        r.sharedMaterial = paper;
        return r;
    }
    client.painted = Card("First", -.635f, source);
    client.painted.additionalVertexStreams = paint;
    client.baseFilter = client.painted.GetComponent<MeshFilter>();
    client.plain = Card("Second", 0, source);
    client.dynamicPanel = Card("Third", .635f, null);
    client.output = client.dynamicPanel.GetComponent<MeshFilter>();
    client.shader = AssetDatabase.LoadAssetAtPath<ComputeShader>("Assets/PaintCards.compute");
    if (!client.shader) throw new InvalidOperationException("Install PaintCards.compute");
    var faults = new List<string>();
    void CheckRender(string message, string stack, LogType kind)
    {
        if (kind == LogType.Error || kind == LogType.Exception || kind == LogType.Assert)
            faults.Add(message);
    }
    Application.logMessageReceived += CheckRender;
    var samples = new List<int[]>();
    var marks = new List<int>();
    try
    {
        client.Initialize();
        for (int i = 0; i < 4; ++i)
        {
            client.Apply(i);
            marks.Add(client.checks);
            main.Render();
            samples.Add(Sample(main.targetTexture));
        }
    }
    finally { Application.logMessageReceived -= CheckRender; }
    if (faults.Count != 0) throw new InvalidOperationException(string.Join(" | ", faults.Take(3)));
    if (client.checks != 31) throw new InvalidOperationException("Incomplete vertex checks " + client.checks);
    var reference = JsonConvert.SerializeObject(new { samples, marks });
    client.Restore();
    File.WriteAllText(trace, "const cardPixels=" + reference + ";\n" + File.ReadAllText("AgentScripts/VertexStreamTrace.js"));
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
    RenderTexture.active = prior;
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene, true);
    foreach (var item in keep) Object.DestroyImmediate(item);
    Object.DestroyImmediate(tex);
    if (File.Exists(trace)) File.Delete(trace);
}
