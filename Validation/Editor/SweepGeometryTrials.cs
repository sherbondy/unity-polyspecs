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
UnityEngine.Object[] resources=null;
try{
    new GameObject("Viewer").AddComponent<Camera>().tag="MainCamera";
    var go=new GameObject("Client");
    resources=RaysTrial.Author(go);
    go.AddComponent<SweepTrial>();
    var dir=Path.GetFullPath("Builds/Http-"+Guid.NewGuid().ToString("N"));
    var opts=new PolySpecs.Editor.BuildOptions { apiUsageFrame=-1,packageId="dev.polyspecs.tests.sweep",
        extension=Path.GetFullPath("Inputs/SweepGeometryTrace.js") };
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified){File.WriteAllText("Builds/sweep-failed.json",Newtonsoft.Json.JsonConvert.SerializeObject(report.issues));return new{report.issues};}
    File.WriteAllText("Builds/latest-sweep.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    if(resources!=null)foreach(var item in resources)UnityEngine.Object.DestroyImmediate(item);
}
