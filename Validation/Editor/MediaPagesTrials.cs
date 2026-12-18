// Copy MediaPagesTrial.cs to Assets and MediaPagesTrace.js to AgentScripts in a disposable URP project.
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

var dir = Path.GetFullPath("Builds/MediaPages-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
Mesh grid = null;
Texture2D texture = null;
Material material = null;
AudioClip theme = null;

try
{
    var cam = new GameObject("Main").AddComponent<Camera>();
    cam.tag = "MainCamera";
    cam.gameObject.AddComponent<AudioListener>();
    var marker = new GameObject("MediaPages").AddComponent<MediaPagesTrial>();
    marker.source = marker.gameObject.AddComponent<AudioSource>();
    marker.source.playOnAwake = false;
    marker.source.spatialBlend = 0;
    marker.source.volume = .025f;
    var audio = new float[44100];
    for (int i = 0; i < audio.Length; i++)
        audio[i] = .125f * Mathf.Sin(2 * Mathf.PI * i / 100f) * Mathf.Sin(Mathf.PI * i / audio.Length);
    theme = AudioClip.Create("chime", audio.Length, 1, 44100, false);
    if (!theme.SetData(audio, 0)) throw new InvalidOperationException("Missing source");
    marker.source.clip = theme;
    var panel = new GameObject("Grid");
    panel.transform.position = new Vector3(0, 0, 2);
    marker.panel = panel.AddComponent<MeshFilter>();
    var draw = panel.AddComponent<MeshRenderer>();
    grid = new Mesh { name = "Chart" };
    var points = new Vector3[1089];
    var uv = new Vector2[1089];
    var indices = new System.Collections.Generic.List<int>();
    for (int i = 0; i < points.Length; i++)
    {
        int x = i % 33, y = i / 33;
        uv[i] = new Vector2(x / 32f, y / 32f);
        points[i] = new Vector3(uv[i].x - .5f, uv[i].y - .5f, 0);
        if (x < 32 && y < 32) indices.AddRange(new[] { i, i+33, i+1, i+1, i+33, i+34 });
    }
    grid.vertices = points;
    grid.uv = uv;
    grid.SetTriangles(indices, 0);
    grid.RecalculateNormals();
    marker.panel.sharedMesh = grid;
    material = new Material(Shader.Find("Universal Render Pipeline/Unlit"));
    texture = new Texture2D(1024, 1024, TextureFormat.RGBA32, false);
    var pixels = new Color32[1024 * 1024];
    var random = new System.Random(133);
    for (int i = 0; i < pixels.Length; i++)
    {
        bool center = Mathf.Abs(i % 1024 - 512) < 240 && Mathf.Abs(i / 1024 - 512) < 240;
        pixels[i] = center ? new Color32(255, 220, 0, 255) :
            new Color32((byte)random.Next(100), (byte)random.Next(180), (byte)random.Next(256), 255);
    }
    texture.SetPixels32(pixels);
    texture.Apply(false, true);
    material.SetTexture("_BaseMap", texture);
    draw.sharedMaterial = material;
    var options = new BuildOptions
    {
        packageId = "dev.polyspecs.tests.mediapages",
        extension = Path.GetFullPath("AgentScripts/MediaPagesTrace.js"),
        contentBaseUrl = "http://127.0.0.1:19867/media/",
        textureLimit = 1024, fitTextures = false, allowInsecureWeb = true
    };
    var report = LensBuild.Build(dir, options);
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.issues };
    try { marker.Evaluate(); }
    catch (Exception ex) { return new { dir, marker.checks, error=ex.ToString() }; }
    File.WriteAllText(dir + "/reference.json",
        Newtonsoft.Json.JsonConvert.SerializeObject(new { marker.checks, marker.summary }));
    File.WriteAllText("Builds/latest-mediapages.txt", dir);
    return new { dir, report.methods, report.packageBytes, report.signatureVerified,
        report.contentFiles, report.contentBytes, marker.checks, marker.summary };
}
finally
{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene, true);
    if (grid) Object.DestroyImmediate(grid);
    if (texture) Object.DestroyImmediate(texture);
    if (material) Object.DestroyImmediate(material);
    if (theme) Object.DestroyImmediate(theme);
}
