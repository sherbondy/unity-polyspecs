using System;
using System.IO;
using System.Linq;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;

var active = SceneManager.GetActiveScene();
if (Path.GetFileName(Path.GetDirectoryName(Application.dataPath)) != "SampleLab" || Application.isPlaying ||
    active.isDirty || string.IsNullOrEmpty(active.path) || SceneManager.sceneCount != 1)
    throw new InvalidOperationException("Use a clean, saved scene in a private SampleLab project.");
var ports = File.ReadAllText("Inputs/http-ports.txt").Trim().Split(' ').Select(int.Parse).ToArray();
if (ports.Length != 2 || ports.Any(port => port < 1024 || port > 65535))
    throw new Exception("Launch the loopback lab first.");
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
try
{
    new GameObject("HTTP Camera").AddComponent<Camera>().tag = "MainCamera";
    var trial = new GameObject("Client").AddComponent<ProtocolTrial>();
    string id = "protocol";
    var dir = Path.GetFullPath("Builds/Http-" + Guid.NewGuid().ToString("N"));
    trial.origin = "http://127.0.0.1:" + ports[1];
    var options = new PolySpecs.Editor.BuildOptions {
        apiUsageFrame = -1,
        packageId = "dev.polyspecs.tests." + id,
        extension = Path.GetFullPath("Inputs/ProtocolTrace.js"),
        allowInsecureWeb = true, webOrigins = trial.origin, webAdapterOrigins = trial.origin
    };
    var report = LensBuild.Build(dir, options);
    if (!report.accepted || !report.signatureVerified) return new {dir,report.Failed,report.issues};
    File.WriteAllText("Builds/latest-" + id + ".txt", dir);
    return new {dir, id, report.packageBytes, report.methods, issues=report.issues.Select(i=>i.code).ToArray()};
}
finally
{
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene, true);
}
