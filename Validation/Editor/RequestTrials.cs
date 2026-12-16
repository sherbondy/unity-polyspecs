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

var dir = Path.GetFullPath("Builds/Request-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
try
{
    var camera = new GameObject("Camera").AddComponent<Camera>();
    camera.tag = "MainCamera";
    new GameObject("Catalog").AddComponent<RequestTrial>();
    var options = new PolySpecs.Editor.BuildOptions { apiUsageFrame=-1,
        packageId = "dev.polyspecs.tests.requests", extension=Path.GetFullPath("Inputs/RequestTrace.js")
    };
    foreach(var bad in new[]{"","http://polyspecs.dev","https://polyspecs.dev/path","https://*.polyspecs.dev",
        "https://polyspecs.dev@other.test","https://polyspecs.dev:65536","https://127.1","https://abc..test","https://ex_ample.net","https://x.test/#hash","https://a.test:0","https://polyspecs.dev?query"})
    {
        options.webOrigins = bad;
        var result = LensBuild.Analyze(options);
        if (!result.Failed || !result.issues.Any(i=>i.code=="PS197"))
            return new {bad,result.issues};
    }
    options.webOrigins = "https://polyspecs.dev";
    options.webAdapterOrigins = "https://api.example.org";
    var invalidAdapter = LensBuild.Analyze(options);
    if (!invalidAdapter.Failed || !invalidAdapter.issues.Any(i=>i.code=="PS197"))
        return new {wrongAdapter=true,invalidAdapter.issues};
    options.webAdapterOrigins = "";
    options.webOrigins = "https://PolySpecs.dev/ https://polyspecs.dev:443";
    var report = LensBuild.Build(dir, options);
    if(!report.accepted || !report.signatureVerified)return new {dir, report.Failed,report.issues};
    File.WriteAllText("Builds/latest-request.txt", dir);
    return new {dir, report.packageBytes,report.accepted,report.methods,report.issues};
}
finally
{
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene, true);
}
