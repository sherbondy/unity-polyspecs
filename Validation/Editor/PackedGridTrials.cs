// Copy PackedGridTrial.cs to Assets and PackedGridTrace.js to AgentScripts in a disposable URP project.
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

var dir = Path.GetFullPath("Builds/PackedGrid-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
Mesh original = null, unrendered = null;

try
{
    var cam = new GameObject("Main").AddComponent<Camera>();
    cam.tag = "MainCamera";
    var marker = new GameObject("Trigger").AddComponent<PackedGridTrial>();

    Mesh Grid(bool split)
    {
        var item = new Mesh { name = split ? "Independent" : "Editable" };
        var points = new Vector3[1024];
        var uv = new Vector2[1024];
        var tri = new System.Collections.Generic.List<int>();
        var extra = new System.Collections.Generic.List<Vector4>();
        var tint = new Color[1024];
        for (int i = 0; i < 1024; i++)
        {
            int x = i % 32, y = i / 32;
            float h = Mathf.Sin(x * .1738f) * .0538f + Mathf.Cos(y * .3169f) * .0376f;
            points[i] = new Vector3(x / 31f - .5f, y / 31f - .5f, h);
            uv[i] = new Vector2(x / 23f - 1, y / 27f);
            tint[i] = new Color(x / 31f, .375f, y / 31f, 1);
            extra.Add(new Vector4(-h, x, 1.125f * y, split ? 1 : -1));
            if (x < 31 && y < 31) tri.AddRange(new[] {i,i+32,i+1,i+1,i+32,i+33});
        }
        item.vertices = points;
        item.uv = uv;
        item.colors = tint;
        item.SetUVs(7, extra);
        item.subMeshCount = split ? 2 : 1;
        if (!split) item.SetTriangles(tri, 0);
        else
        {
            item.SetTriangles(tri.GetRange(0, 2883), 0);
            item.SetTriangles(tri.GetRange(2883, 2883), 1);
        }
        item.RecalculateNormals();
        item.RecalculateTangents();
        return item;
    }
    MeshFilter Panel(string name, float x)
    {
        var panel = GameObject.CreatePrimitive(PrimitiveType.Quad);
        panel.name = name;
        Object.DestroyImmediate(panel.GetComponent<MeshCollider>());
        panel.transform.position = new Vector3(x, 0, 2);
        var filter = panel.GetComponent<MeshFilter>();
        filter.sharedMesh = original;
        panel.AddComponent<MeshCollider>().sharedMesh = original;
        return filter;
    }
    original = Grid(false);
    marker.independent = unrendered = Grid(true);
    marker.first = Panel("West", -.55f);
    marker.second = Panel("East", .55f);
    marker.expected = PackedGridTrial.Scan(original);
    marker.other = PackedGridTrial.Scan(unrendered);
    var options = new BuildOptions
    {
        packageId = "dev.polyspecs.tests.packedgrid",
        extension = Path.GetFullPath("AgentScripts/PackedGridTrace.js"),
        includeAudio = false
    };
    var report = LensBuild.Build(dir, options);
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.issues };
    Physics.SyncTransforms();
    try { marker.Evaluate(); }
    catch (Exception ex) { return new { dir, marker.checks, error=ex.ToString() }; }
    File.WriteAllText(dir + "/reference.json",
        Newtonsoft.Json.JsonConvert.SerializeObject(new { marker.checks, marker.summary }));
    File.WriteAllText("Builds/latest-packedgrid.txt", dir);
    return new { dir, report.methods, report.packageBytes, report.signatureVerified, marker.checks, marker.summary };
}
finally
{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene, true);
    if (original) Object.DestroyImmediate(original);
    if (unrendered) Object.DestroyImmediate(unrendered);
}
