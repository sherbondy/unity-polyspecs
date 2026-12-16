using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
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
    throw new Exception("Launch the two loopback listeners first.");
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var builds = new List<object>();
try
{
    new GameObject("HTTP Camera").AddComponent<Camera>().tag = "MainCamera";
    var trial = new GameObject("Service").AddComponent<HttpTrial>();
    foreach (bool extended in new[] { false, true })
    {
        var id = extended ? "http-adapter" : "http-direct";
        var dir = Path.GetFullPath("Builds/Http-" + Guid.NewGuid().ToString("N"));
        trial.extended = extended;
        trial.origin = "http://127.0.0.1:" + ports[extended ? 1 : 0];
        var options = new PolySpecs.Editor.BuildOptions { apiUsageFrame=-1,
            packageId = "dev.polyspecs.tests." + id.Replace("-", ""),
            extension = Path.GetFullPath("Inputs/HttpTrace.js"),
            allowInsecureWeb = true, webOrigins = trial.origin,
            webAdapterOrigins = extended ? trial.origin : ""
        };
        var report = LensBuild.Build(dir, options);
        if (!report.accepted || !report.signatureVerified) return new {dir,report.Failed,report.issues};
        File.WriteAllText("Builds/latest-" + id + ".txt", dir);
        builds.Add(new {dir, id, report.packageBytes, report.methods, issues=report.issues.Select(i=>i.code).ToArray()});
    }
    return builds;
}
finally
{
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene, true);
}
