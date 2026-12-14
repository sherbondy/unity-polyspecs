using System;
using System.IO;
using System.Linq;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using Newtonsoft.Json;

var active = SceneManager.GetActiveScene();
if (Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab" || Application.isPlaying ||
    active.isDirty || string.IsNullOrEmpty(active.path) || SceneManager.sceneCount!=1)
    throw new InvalidOperationException("Use a clean, saved scene in a private SampleLab project.");

var dir = Path.GetFullPath("Builds/Transform-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
try
{
    var camera = new GameObject("Camera").AddComponent<Camera>();
    camera.tag = "MainCamera";
    var probe = new GameObject("Arm").AddComponent<TransformTrial>();
    probe.a = new GameObject("Root").transform;
    probe.b = new GameObject("Part").transform;
    probe.c = new GameObject("Independent").transform;
    probe.b.SetParent(probe.a, false);
    void Reset()
    {
        probe.a.SetPositionAndRotation(new Vector3(-1, 4, 3), Quaternion.Euler(15, 40, -12));
        probe.a.localScale = new Vector3(1.11f, .75f, 1.42f);
        probe.b.SetLocalPositionAndRotation(new Vector3(1, -2, 1), Quaternion.Euler(-52, 17, 31));
        probe.b.localScale = new Vector3(.8f, 1.3f, .9f);
        probe.c.SetPositionAndRotation(new Vector3(.5f, 7, .24f), Quaternion.Euler(-4, -17, 2));
        probe.c.localScale = Vector3.one;
    }
    Reset();
    probe.Probe();
    var result = probe.observed.Take(probe.count).ToArray();
    Reset();
    var trace = Path.GetFullPath("Builds/TransformTrace.js");
    var json = JsonConvert.SerializeObject(result);
    File.WriteAllText(trace, "const transformReference="+json+";\n" + File.ReadAllText("Inputs/TransformTrace.js"));
    var report = LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        packageId="dev.polyspecs.tests.transformjobs", extension=trace
    });
    if (!report.accepted || !report.signatureVerified)
        return new {dir, report.Failed, report.issues};
    File.WriteAllText(dir + "/reference.json", json);
    File.WriteAllText("Builds/latest-transform.txt", dir);
    return new {dir, report.packageBytes, report.methods, report.accepted, report.issues, count=result.Length, start=result.Take(10)};
}
finally
{
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene, true);
}
