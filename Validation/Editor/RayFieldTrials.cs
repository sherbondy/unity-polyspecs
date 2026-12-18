// Copy RayFieldTrial.cs to Assets and RayFieldTrace.js to AgentScripts in a disposable URP project.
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

var dir = Path.GetFullPath("Builds/RayField-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);

bool sync=Physics.autoSyncTransforms;
try
{
    var cam = new GameObject("Main").AddComponent<Camera>();
    cam.tag = "MainCamera";
    var marker = new GameObject("Trigger").AddComponent<RayFieldTrial>();

    for(int i=0;i<256;i++)
    {
        var node = new GameObject("Slab "+i);
        node.transform.position = new Vector3(i%16*2, i/16*2, 0);
        var col = node.AddComponent<BoxCollider>();
        if(i==0)marker.moving=col;
    }
    var body = new GameObject("Compound");
    body.transform.position = new Vector3(4, 4, -5);
    marker.compound = body.AddComponent<Rigidbody>();
    marker.compound.useGravity = false;
    body.AddComponent<BoxCollider>().size = Vector3.one * .5f;
    var child = new GameObject("Wing");
    child.transform.SetParent(body.transform, false);
    child.transform.localPosition = new Vector3(2, 0, 0);
    child.AddComponent<SphereCollider>().radius = .25f;
    Physics.SyncTransforms();

    var options = new BuildOptions
    {
        packageId = "dev.polyspecs.tests.rayfield",
        extension = Path.GetFullPath("AgentScripts/RayFieldTrace.js"),
        includeAudio = false
    };
    var report = LensBuild.Build(dir, options);
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.issues };
    try { marker.Evaluate(); }
    catch (Exception ex) { return new { dir, marker.checks, error=ex.ToString() }; }
    File.WriteAllText(dir + "/reference.json",
        Newtonsoft.Json.JsonConvert.SerializeObject(new { marker.checks, marker.summary }));
    File.WriteAllText("Builds/latest-rayfield.txt", dir);
    return new { dir, report.methods, report.packageBytes, report.signatureVerified, marker.checks, marker.summary };
}
finally
{
    Physics.autoSyncTransforms=sync;
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene, true);

}
