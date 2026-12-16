// Copy SpectrumTrial.cs to Assets, and SpectrumTrace.js to AgentScripts.
// Run this in batch Edit Mode.
using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using BuildOptions=PolySpecs.Editor.BuildOptions;
using Object=UnityEngine.Object;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||EditorApplication.isCompiling||
    EditorUtility.scriptCompilationFailed||previous.isDirty||SceneManager.sceneCount!=1||
    string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Run in a clean batch project with a saved scene.");

Directory.CreateDirectory("Builds");
string path=Path.GetFullPath("Builds/meter-"+Guid.NewGuid().ToString("N"));
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";
    new GameObject("Client").AddComponent<SpectrumTrial>();
    var options=new BuildOptions{packageId="dev.polyspecs.tests.meter",includeBuildScenes=false,
        apiUsageFrame=145,extension=Path.GetFullPath("AgentScripts/SpectrumTrace.js")};
    var r=LensBuild.Build(path,options);
    if(!r.accepted||!r.signatureVerified)throw new InvalidDataException("Inspect "+Path.Combine(path,"report.json"));
    File.WriteAllText("Builds/latest-meter.txt",path);
    return new{r.methods,r.signatureVerified,r.packageBytes};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
