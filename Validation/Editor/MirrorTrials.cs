// Run in a saved, disposable URP project in batch Edit Mode.
// Put MirrorTrial.cs in Assets and MirrorTrace.js in AgentScripts.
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

string label = "mirrorview";
string suffix = Guid.NewGuid().ToString("N");
var dir = Path.GetFullPath("Builds/Mirror-" + suffix);
var trace = Path.GetFullPath("AgentScripts/check-" + suffix + ".js");
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var prior = RenderTexture.active;
var keep = new List<Object>();
var tex = new Texture2D(64, 64, TextureFormat.RGBA32, false, true);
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
        foreach (int x in new[] { 16, 24, 32, 40, 48 })
        {
            var c = pixels[32 * 64 + x];
            result.Add(c.r);
            result.Add(c.g);
            result.Add(c.b);
        }
        return result.ToArray();
    }

    var main = Lens("Main", 0);
    main.tag = "MainCamera";
    var client = new GameObject("Trigger").AddComponent<MirrorTrial>();
    var scope = client.scope = Lens("Scope", 17);
    scope.targetTexture = Target("Main");
    scope.orthographic = false;
    scope.fieldOfView = 30;
    var plate = client.plate = GameObject.CreatePrimitive(PrimitiveType.Cube).GetComponent<MeshRenderer>();
    plate.gameObject.layer = 17;
    plate.gameObject.name = "Mirror";
    plate.transform.localScale = new Vector3(2, 2, .1f);
    var mat = new Material(Shader.Find("Universal Render Pipeline/Lit"));
    keep.Add(mat);
    mat.SetColor("_BaseColor", Color.white);
    mat.SetFloat("_Metallic", 1);
    mat.SetFloat("_Smoothness", 1);
    plate.sharedMaterial = mat;
    plate.reflectionProbeUsage = ReflectionProbeUsage.BlendProbes;
    var cube = client.pixels = new Cubemap(16, TextureFormat.RGBA32, true);
    keep.Add(cube);
    var palette = new[] { Color.red, Color.green, Color.blue, Color.cyan, Color.magenta, Color.yellow };
    for (int face = 0; face < 6; face++)
        cube.SetPixels(Enumerable.Repeat(palette[face], 256).ToArray(), (CubemapFace)face);
    cube.Apply(true);
    var probe = client.box = new GameObject("Volume").AddComponent<ReflectionProbe>();
    probe.gameObject.layer = 17;
    probe.size = Vector3.one * 10;
    probe.mode = ReflectionProbeMode.Custom;
    probe.boxProjection = false;
    probe.blendDistance = 1f;
    probe.intensity = 1f;
    probe.customBakedTexture = cube;
    probe.importance = 2;
    var overlaps = new List<ReflectionProbeBlendInfo>();
    plate.GetClosestReflectionProbes(overlaps);
    if (overlaps.Count < 1 || overlaps[0].probe != probe) throw new Exception("Missing probe");
    var rows = new List<int[]>();
    for (int i = 0; i < 6; i++)
    {
        client.SetPose(i);
        ReflectionProbe.UpdateCachedState();
        scope.Render();
        rows.Add(Sample(scope.targetTexture));
    }
    client.SetPose(0);
    RenderTexture.active = prior;
    var reference = JsonConvert.SerializeObject(rows);
    File.WriteAllText(trace, "const mirrorReference=" + reference + ";\n" + File.ReadAllText("AgentScripts/MirrorTrace.js"));
    var options = new BuildOptions { packageId = "dev.polyspecs.tests." + label, extension = trace, includeAudio = false };
    var report = LensBuild.Build(dir, options);
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.issues };
    File.WriteAllText(dir + "/reference.json", reference);
    File.WriteAllText("Builds/latest-" + label + ".txt", dir);
    return new { dir, label, samples=rows.Select(r => r.Skip(6).Take(3)).ToArray(), report.methods, report.packageBytes, report.signatureVerified };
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
