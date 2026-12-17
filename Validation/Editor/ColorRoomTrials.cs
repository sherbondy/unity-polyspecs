// Run in a saved, disposable URP project in batch Edit Mode.
// Put ColorRoomTrial.cs in Assets and ColorRoomTrace.js in AgentScripts.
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

string label = UniversalRenderPipeline.asset.colorGradingMode == ColorGradingMode.HighDynamicRange ?
    "colorhdr" : QualitySettings.activeColorSpace == ColorSpace.Linear ? "colorlinear" : "colorgamma";
string suffix = Guid.NewGuid().ToString("N");
var dir = Path.GetFullPath("Builds/Room-" + suffix);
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
    var client = new GameObject("Trigger").AddComponent<ColorRoomTrial>();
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
    var zone = new GameObject("Gallery");
    zone.AddComponent<BoxCollider>().size = Vector3.one * 2;
    var local = zone.AddComponent<Volume>();
    local.isGlobal = false;
    local.blendDistance = 2;
    client.region = local;
    var style = local.sharedProfile = ScriptableObject.CreateInstance<VolumeProfile>();
    keep.Add(style);
    style.Add<ColorAdjustments>();
    style.Add<WhiteBalance>();
    style.Add<Vignette>();
    style.Add<Tonemapping>();
    style.Add<ChannelMixer>();
    style.Add<SplitToning>();
    style.Add<ShadowsMidtonesHighlights>();
    style.Add<LiftGammaGain>();
    var curves = style.Add<ColorCurves>();
    curves.master.value.AddKey(.4f, .58f);
    curves.blue.value.AddKey(.6f, .46f);
    curves.hueVsHue.value.AddKey(.16f, .53f);
    curves.hueVsHue.value.AddKey(.76f, .43f);
    curves.hueVsSat.value.AddKey(.22f, .20f);
    curves.hueVsSat.value.AddKey(.68f, .63f);
    curves.satVsSat.value.AddKey(.48f, .46f);
    curves.lumVsSat.value.AddKey(.46f, .54f);
    var lookup = style.Add<ColorLookup>();
    int n = UniversalRenderPipeline.asset.colorGradingLutSize;
    var lut = new Texture2D(n * n, n, TextureFormat.RGBA32, false, true)
    {
        name = "Sepia",
        wrapMode = TextureWrapMode.Clamp,
        filterMode = FilterMode.Bilinear
    };
    var samples = new Color[n * n * n];
    float stride = 1f / (n - 1);
    for (int g = 0; g < n; g++)
        for (int b = 0; b < n; b++)
            for (int r = 0; r < n; r++)
            {
                float light = (.52f * r + .27f * g + .21f * b) * stride;
                samples[(g * n + b) * n + r] =
                    new Color(.83f * light + .09f, .75f * light + .06f, .44f * light + .18f);
            }
    lut.SetPixels(samples);
    lut.Apply(false);
    keep.Add(lut);
    lookup.texture.value = lut;
    keep.AddRange(style.components);

    int[] chips = {
        0x101825, 0x333F50, 0x586A7F, 0x99A9B7, 0xCED8E1, 0xFBF8EF,
        0x391342, 0x70335E, 0xBC4369, 0xF67169, 0xFF998A, 0xFFE4CE,
        0x4C1A17, 0xAB4624, 0xDF7831, 0xFFB941, 0xFFE563, 0xFCFAC5,
        0x051E44, 0x114F90, 0x307CCB, 0x1DA4A3, 0x62DAB9, 0xBCF7E0
    };
    var points = new List<int[]>();
    for (int i = 0; i < chips.Length; i++)
    {
        var box = GameObject.CreatePrimitive(PrimitiveType.Cube);
        box.name = "Tile " + i;
        box.layer = 21;
        box.transform.position = new Vector3(i % 6 * .5f - 1.25f, i / 6 * .5f - .75f, 0);
        box.transform.localScale = new Vector3(.4375f, .4375f, .15f);
        int hex = chips[i];
        var mat = new Material(Shader.Find("Universal Render Pipeline/Unlit"));
        mat.color = new Color32((byte)(hex >> 16), (byte)(hex >> 8), (byte)hex, 255);
        box.GetComponent<MeshRenderer>().sharedMaterial = mat;
        keep.Add(mat);
        foreach (int x in new[] { 3, 8, 12 })
            points.Add(new[] { i % 6 * 16 + x, i / 6 * 16 + x });
    }
    var rgb = new List<int[]>();
    var exposure = new List<float>();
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
        for (int i = 0; i < ColorRoomTrial.Stages; i++)
        {
            client.Apply(i);
            Physics.SyncTransforms();
            view.Render();
            exposure.Add(VolumeManager.instance.stack.GetComponent<ColorAdjustments>().postExposure.value);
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
        points, exposure, rgb
    });
    File.WriteAllText(trace, "const roomReference=" + reference + ";\n" + File.ReadAllText("AgentScripts/ColorRoomTrace.js"));
    var options = new BuildOptions { packageId = "dev.polyspecs.tests." + label, extension = trace, includeAudio = false };
    var report = LensBuild.Build(dir, options);
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.issues };
    File.WriteAllText(dir + "/reference.json", reference);
    File.WriteAllText("Builds/latest-" + label + ".txt", dir);
    return new { dir, label, exposure, report.methods, report.packageBytes, report.signatureVerified, report.issues };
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
