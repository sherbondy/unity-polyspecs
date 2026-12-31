using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    (!Application.dataPath.EndsWith("/.work/Unity67/Opal/Assets", StringComparison.Ordinal) &&
     !Application.dataPath.EndsWith("/.work/Unity67/AtomTrials/Assets", StringComparison.Ordinal)) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Opal project.");
var lastPath = last.path;
const string source = "Assets/OpalClient.unity";
const string client="Opal";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
try
{
    var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
    var camera = new GameObject("Main Camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    camera.transform.position = new Vector3(0, 0, -10);
    var trial = new GameObject("Client").AddComponent<OpalTrial>();
    // A hollow outline, a pair of guides, point markers, a quad and a
    // triangular cap exercise separate, same-index and shared passes.
    var ink = new Material(Shader.Find("Unlit/Color")) { name = "Ink", color = Color.cyan };
    MeshFilter Draw(string name, float x)
    {
        var go = new GameObject(name);
        go.transform.position = new Vector3(x, 0, 0);
        var filter = go.AddComponent<MeshFilter>();
        var render = go.AddComponent<MeshRenderer>();
        render.sharedMaterials = new[] { ink, ink, ink, ink, ink };
        var shape = new Mesh { name = name };
        shape.vertices = new[] { Vector3.zero, new Vector3(-1,1,0), new Vector3(1,1,0),
            new Vector3(1,-1,0), new Vector3(-1,-1,0), new Vector3(0,2,0) };
        shape.subMeshCount = 5;
        shape.SetIndices(new[] { 0, 1, 2, 3, 0 }, MeshTopology.LineStrip, 0, true, 1);
        shape.SetIndices(new[] { 0, 2, 1, 3 }, MeshTopology.Lines, 1, true, 1);
        shape.SetIndices(new[] { 0, 2, 1, 3 }, MeshTopology.Points, 2, true, 1);
        shape.SetIndices(new[] { 0, 1, 2, 3 }, MeshTopology.Quads, 3, true, 1);
        shape.SetIndices(new[] { 0, 4, 1 }, MeshTopology.Triangles, 4, true, 1);
        filter.sharedMesh = shape;
        return filter;
    }
    Draw("Outline", -2);
    trial.source = Draw("Trace", 2);
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/OpalTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_OPAL_PLAYER" },
        options = UnityEditor.BuildOptions.StrictMode
    });
    if (result.summary.result != UnityEditor.Build.Reporting.BuildResult.Succeeded)
        throw new InvalidOperationException("Reference player failed.");
    File.WriteAllText("Builds/latest-" + client.ToLowerInvariant() + ".txt", dir);
    return new { dir, report.methods, report.packageBytes, report.accepted, report.signatureVerified,
        report.objects, report.triangles, report.textures,
        issues = report.issues.Select(i => i.code).Distinct().ToArray() };
}
finally
{
    if (string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
