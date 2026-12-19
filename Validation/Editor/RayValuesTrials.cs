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
    var trial=go.AddComponent<RayValuesTrial>();
    RayValuesTrial.Author(trial);
    using(var fields=new UnityEditor.SerializedObject(trial)){
        if(fields.FindProperty("offset")==null||fields.FindProperty("offset2")==null||
            fields.FindProperty("spatial")!=null||fields.FindProperty("planar")!=null||
            fields.FindProperty("line")!=null||fields.FindProperty("line2")!=null)
            throw new Exception("Check ray serialization on this Unity version.");
    }
    var dir=Path.GetFullPath("Builds/RayValues-"+Guid.NewGuid().ToString("N"));
    var opts=new PolySpecs.Editor.BuildOptions { apiUsageFrame=-1,packageId="dev.polyspecs.tests.rayvalues",
        extension=Path.GetFullPath("AgentScripts/RayValuesTrace.js") };
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified){File.WriteAllText("Builds/rayvalues-failed.json",Newtonsoft.Json.JsonConvert.SerializeObject(report.issues));return new{report.issues};}
    File.WriteAllText("Builds/latest-rayvalues.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
