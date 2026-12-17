// Run in a saved, disposable URP project in batch Edit Mode.
// Put CubeCaptureTrial.cs in Assets and CubeCaptureTrace.js in AgentScripts.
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

string label = "cubecapture";
string suffix = Guid.NewGuid().ToString("N");
var dir = Path.GetFullPath("Builds/CaptureCube-" + suffix);
var trace = Path.GetFullPath("AgentScripts/check-" + suffix + ".js");
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var prior = RenderTexture.active;
var keep = new List<Object>();
var tex = new Texture2D(64, 64, TextureFormat.RGBA32, false, true);
try
{
    var main = new GameObject("Main").AddComponent<Camera>();
    main.tag = "MainCamera";
    main.cullingMask = 1;
    var client = new GameObject("Trigger").AddComponent<CubeCaptureTrial>();
    var camera = client.capture = new GameObject("Capture").AddComponent<Camera>();
    camera.enabled = false;
    camera.clearFlags = CameraClearFlags.SolidColor;
    camera.backgroundColor = Color.black;
    camera.cullingMask = 1 << 17;
    camera.nearClipPlane = .1f;
    camera.farClipPlane = 6;
    camera.transform.eulerAngles = new Vector3(10, 35, 20);
    var palette = new[] { Color.red, Color.green, Color.blue, Color.cyan, Color.magenta, Color.white, Color.yellow, Color.gray };
    var mats = palette.Select(col =>
    {
        var mat = new Material(Shader.Find("Universal Render Pipeline/Unlit")) { color = col };
        keep.Add(mat);
        return mat;
    }).ToArray();
    var axes = new[] { Vector3.right, Vector3.left, Vector3.up, Vector3.down, Vector3.forward, Vector3.back };
    for (int i = 0; i < axes.Length; i++)
    {
        var z = axes[i];
        var up = Mathf.Abs(z.y) > .5f ? Vector3.forward : Vector3.up;
        var right = Vector3.Cross(up, z);
        for (int j = 0; j < 3; j++)
        {
            var tile = GameObject.CreatePrimitive(PrimitiveType.Cube);
            tile.layer = 17;
            tile.transform.position = z * 2 + (j == 1 ? right : j == 2 ? up : Vector3.zero);
            tile.transform.localScale = Vector3.one * .43f;
            tile.GetComponent<MeshRenderer>().sharedMaterial = mats[j == 0 ? i : j == 1 ? 6 : 7];
        }
    }
    var rows = new Dictionary<string, int[]>();
    void Collect(string id)
    {
        tex.ReadPixels(new Rect(0, 0, 64, 64), 0, 0);
        var result = new List<int>();
        foreach (var p in new[] { new Vector2Int(32, 32), new Vector2Int(16, 32), new Vector2Int(48, 32),
            new Vector2Int(32, 16), new Vector2Int(32, 48) })
        {
            Color32 c = tex.GetPixel(p.x, p.y);
            result.Add(c.r);
            result.Add(c.g);
            result.Add(c.b);
        }
        rows.Add(id, result.ToArray());
    }
    for (int i = 0; i < 2; i++)
    {
        if (i == 0) client.Draw();
        else client.ReplaceFace();
        if (i == 0) keep.Add(client.faces);
        for (int face = 0; face < 6; face++)
        {
            Graphics.SetRenderTarget(client.faces, 0, (CubemapFace)face);
            Collect((i == 0 ? "base" : "mask") + face);
        }
        RenderTexture.active = prior;
    }
    client.Read();
    keep.Add(client.copied);
    keep.Add(client.sample);
    RenderTexture.active = client.copied;
    Collect("copy");
    RenderTexture.active = prior;
    int checks = client.checks;
    if (checks != 9) throw new InvalidOperationException("Incomplete Unity reference");
    client.faces = null;
    client.copied = null;
    client.sample = null;
    client.stage = client.checks = 0;
    var reference = JsonConvert.SerializeObject(rows);
    File.WriteAllText(trace, "const cubeReference=" + reference + ";\n" + File.ReadAllText("AgentScripts/CubeCaptureTrace.js"));
    var options = new BuildOptions { packageId = "dev.polyspecs.tests." + label, extension = trace, includeAudio = false };
    var report = LensBuild.Build(dir, options);
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.issues };
    File.WriteAllText(dir + "/reference.json", reference);
    File.WriteAllText("Builds/latest-" + label + ".txt", dir);
    return new { dir, label, checks, report.methods, report.packageBytes, report.signatureVerified };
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
