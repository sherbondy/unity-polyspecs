// Run in a saved, disposable URP project in batch Edit Mode.
// Put LensOpticsTrial.cs in Assets and LensOpticsTrace.js in AgentScripts.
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

string label = "lensoptics";
string suffix = Guid.NewGuid().ToString("N");
var dir = Path.GetFullPath("Builds/LensOptics-" + suffix);
var trace = Path.GetFullPath("AgentScripts/check-" + suffix + ".js");
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var keep = new List<Object>();
var prior = RenderTexture.active;
var target = new RenderTexture(96, 64, 24, RenderTextureFormat.ARGB32) { name = "Proof" };
var tex = new Texture2D(96, 64, TextureFormat.RGBA32, false);
try
{
    var view = new GameObject("Scope").AddComponent<Camera>();
    view.tag = "MainCamera";
    view.transform.position = Vector3.back * 3;
    view.clearFlags = CameraClearFlags.SolidColor;
    view.backgroundColor = Color.blue;
    view.orthographic = true;
    view.orthographicSize = 1;
    view.aspect = 1.5f;
    view.allowMSAA = false;
    view.allowHDR = false;
    view.targetTexture = target;
    view.cullingMask = 1 << 21;
    view.gameObject.AddComponent<PolySpecs.PolyVolume>();
    var cam = view.GetUniversalAdditionalCameraData();
    cam.volumeLayerMask = 1;
    cam.antialiasing = AntialiasingMode.None;
    cam.dithering = false;
    cam.renderShadows = false;
    var client = new GameObject("Trigger").AddComponent<LensOpticsTrial>();
    client.view = view;
    cam.volumeTrigger = client.transform;
    var basic = new GameObject("Baseline").AddComponent<Volume>();
    basic.priority = -5;
    basic.sharedProfile = ScriptableObject.CreateInstance<VolumeProfile>();
    keep.Add(basic.sharedProfile);
    basic.sharedProfile.Add<Tonemapping>().mode.Override(TonemappingMode.None);
    basic.sharedProfile.Add<Bloom>().intensity.Override(0);
    basic.sharedProfile.Add<Vignette>().intensity.Override(0);
    keep.AddRange(basic.sharedProfile.components);
    var pattern = new Texture2D(96, 64, TextureFormat.RGBA32, false)
    {
        name = "Gradient",
        filterMode = FilterMode.Bilinear,
        wrapMode = TextureWrapMode.Clamp
    };
    keep.Add(pattern);
    var points = new List<int[]>();
    for (int j = 0; j < 64; j++)
        for (int i = 0; i < 96; i++)
        {
            float u = (i + .5f) / 96, v = (j + .5f) / 64;
            pattern.SetPixel(i, j, new Color(.06f + .88f * u, .08f + .84f * v,
                .5f + .28f * Mathf.Cos(11 * u + 3 * v) + .15f * Mathf.Sin(8 * v), 1));
        }
    pattern.Apply();
    for (int row = 0; row < 8; row++)
        for (int col = 0; col < 12; col++) points.Add(new[] { col * 8 + 4, row * 8 + 4 });
    var plane = GameObject.CreatePrimitive(PrimitiveType.Quad);
    plane.name = "Sample";
    plane.transform.localScale = new Vector3(3, 2, 1);
    plane.layer = 21;
    var mat = new Material(Shader.Find("Universal Render Pipeline/Unlit")) { mainTexture = pattern };
    plane.GetComponent<MeshRenderer>().sharedMaterial = mat;
    keep.Add(mat);
    client.settings = basic.sharedProfile;
    keep.Add(client.settings.Add<PaniniProjection>());
    keep.Add(client.settings.Add<ChromaticAberration>());
    keep.Add(client.settings.Add<LensDistortion>());
    var rgb = new List<int[]>();
    var faults = new List<string>();
    void CheckRender(string message, string stack, LogType kind)
    {
        if (kind == LogType.Error || kind == LogType.Exception || kind == LogType.Assert)
            faults.Add(message);
    }
    Application.logMessageReceived += CheckRender;
    try
    {
        view.Render();
        for (int i = 0; i < LensOpticsTrial.Stages; i++)
        {
            client.Apply(i);
            Physics.SyncTransforms();
            view.Render();
            RenderTexture.active = target;
            tex.ReadPixels(new Rect(0, 0, 96, 64), 0, 0);
            tex.Apply();
            var pixels = tex.GetPixels32();
            var result = new List<int>();
            foreach (var point in points)
            {
                var c = pixels[point[1] * 96 + point[0]];
                result.Add(c.r);
                result.Add(c.g);
                result.Add(c.b);
            }
            rgb.Add(result.ToArray());
        }
    }
    finally { Application.logMessageReceived -= CheckRender; }

    if (faults.Count != 0)
        throw new InvalidOperationException(faults[0]);
    client.Apply(0);
    var pipeline = UniversalRenderPipeline.asset;
    var reference = JsonConvert.SerializeObject(new
    {
        colorSpace = QualitySettings.activeColorSpace.ToString(),
        grading = pipeline.colorGradingMode.ToString(),
        size = pipeline.colorGradingLutSize,
        points, rgb
    });
    File.WriteAllText(trace, "const roomReference=" + reference + ";\n" + File.ReadAllText("AgentScripts/LensOpticsTrace.js"));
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
    RenderTexture.active = prior;
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene, true);
    foreach (var item in keep) Object.DestroyImmediate(item);
    Object.DestroyImmediate(target);
    Object.DestroyImmediate(tex);
    if (File.Exists(trace)) File.Delete(trace);
}
