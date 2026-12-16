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
VolumeTrial client=null;
try{
    new GameObject("Viewer").AddComponent<Camera>().tag="MainCamera";
    client=new GameObject("Client").AddComponent<VolumeTrial>();
    client.shader=UnityEditor.AssetDatabase.LoadAssetAtPath<ComputeShader>("Assets/CanvasLab/Signals.compute");
    client.Populate();
    var dir=Path.GetFullPath("Builds/Http-"+Guid.NewGuid().ToString("N"));
    var opts=new PolySpecs.Editor.BuildOptions { apiUsageFrame=-1,packageId="dev.polyspecs.tests.texelvolumes",
        extension=Path.GetFullPath("Inputs/TexelVolumesTrace.js") };
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified){File.WriteAllText("Builds/texelvolumes-failed.json",Newtonsoft.Json.JsonConvert.SerializeObject(report.issues));return new{report.issues};}
    File.WriteAllText("Builds/latest-texelvolumes.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.issues};
}finally{
    if(client){
        UnityEngine.Object.DestroyImmediate(client.source);
        UnityEngine.Object.DestroyImmediate(client.hidden);
        UnityEngine.Object.DestroyImmediate(client.tiles);
    }
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
