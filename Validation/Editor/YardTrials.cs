using System;
using System.IO;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||
    Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path)||SceneManager.sceneCount!=1)
    throw new Exception("Use the clean SampleLab project.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
try{
    new GameObject("Viewer").AddComponent<Camera>().tag="MainCamera";
    new GameObject("Client").AddComponent<YardTrial>();
    var dir=Path.GetFullPath("Builds/YardLens-"+Guid.NewGuid().ToString("N"));
    var root=File.ReadAllText("Builds/gantry-inputs.txt").Trim();
    if(Path.GetDirectoryName(root)!=Path.GetFullPath("Builds")||!Path.GetFileName(root).StartsWith("Gantry-",StringComparison.Ordinal))
        throw new InvalidOperationException("Run GantryInputs first.");
    var opts=new PolySpecs.Editor.BuildOptions { apiUsageFrame=-1, packageId="dev.polyspecs.tests.yard",
        assetBundleManifestPath=Path.Combine(root,Path.GetFileName(root)+".manifest"),
        extension=Path.GetFullPath("Inputs/YardTrace.js") };
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified){File.WriteAllText("Builds/yard-failed.json",Newtonsoft.Json.JsonConvert.SerializeObject(report.issues));return new{report.issues};}
    File.WriteAllText("Builds/latest-yard.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
