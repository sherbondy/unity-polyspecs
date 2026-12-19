using System;
using System.IO;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="Playground"||
    Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path)||SceneManager.sceneCount!=1)
    throw new Exception("Use the clean Playground project.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
try{
    new GameObject("Viewer").AddComponent<Camera>().tag="MainCamera";
    var go=new GameObject("Client");
    var trial=go.AddComponent<CompositeBindingsTrial>();
    var dir=Path.GetFullPath("Builds/CompositeBindings-"+Guid.NewGuid().ToString("N"));
    var opts=new PolySpecs.Editor.BuildOptions { apiUsageFrame=-1,packageId="dev.polyspecs.tests.compositebindings",
        extension=Path.GetFullPath("AgentScripts/CompositeBindingsTrace.js") };
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified){File.WriteAllText("Builds/compositebindings-failed.json",Newtonsoft.Json.JsonConvert.SerializeObject(report.issues));return new{report.issues};}
    File.WriteAllText("Builds/latest-compositebindings.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
