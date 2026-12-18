// Copy CapacityTrial.cs to Assets and CapacityTrace.js to AgentScripts in a disposable URP project.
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

var dir = Path.GetFullPath("Builds/Capacity-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
string created = null;
try
{
    var root = AssetDatabase.GUIDToAssetPath(AssetDatabase.CreateFolder("Assets", "Travel" + Guid.NewGuid().ToString("N")));
    if (!root.StartsWith("Assets/Travel")) throw new IOException("Temporary folder");
    created = root;
    void Grid(string name, int rows)
    {
        var cam = new GameObject("Main").AddComponent<Camera>();
        cam.tag = "MainCamera";
        cam.transform.position = new Vector3(0, 0, -5);
        var grid = GameObject.CreatePrimitive(PrimitiveType.Cube);
        grid.name = name;
        grid.AddComponent<CapacityTrial>().level = true;
        for (int i = 0; i < rows; i++)
        {
            var row = new GameObject("Row").transform;
            row.SetParent(grid.transform, false);
            row.localPosition = new Vector3(i, 0, 0);
            for (int k = 0; k < 127; k++)
            {
                var point = new GameObject("Point").transform;
                point.SetParent(row, false);
                point.localPosition = new Vector3(0, 0, k);
            }
        }
        if (!EditorSceneManager.SaveScene(SceneManager.GetActiveScene(), root + "/" + name + ".unity"))
            throw new IOException(name);
    }
    new GameObject("Trigger").AddComponent<CapacityTrial>();
    Grid("Station",32);
    void Create(string name,int n)
    {
        var part = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
        try { SceneManager.SetActiveScene(part); Grid(name,n); }
        finally { SceneManager.SetActiveScene(scene); EditorSceneManager.CloseScene(part,true); }
    }
    Create("Ridge",160);
    Create("Basin",95);
    var options = new BuildOptions
    {
        packageId = "dev.polyspecs.tests.capacity",
        extension = Path.GetFullPath("AgentScripts/CapacityTrace.js"),
        includeAudio = false,
        additionalScenes = new[] { root + "/Ridge.unity", root + "/Basin.unity" }
    };
    var report = LensBuild.Build(dir, options);
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.issues };
    File.WriteAllText("Builds/latest-capacity.txt", dir);
    return new { dir, report.objects, report.methods, report.packageBytes, report.signatureVerified };
}
finally
{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene, true);
    if (created != null) AssetDatabase.DeleteAsset(created);
}
