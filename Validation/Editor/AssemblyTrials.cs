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
    var test=new GameObject("Assembly").AddComponent<MonoClients.AssemblyTrial>();
    UnityEditor.Events.UnityEventTools.AddPersistentListener(test.onMessage,test.Receive);
    UnityEditor.Events.UnityEventTools.AddPersistentListener(test.onMessage,test.Other);
    test.onMessage.SetPersistentListenerState(1,UnityEngine.Events.UnityEventCallState.Off);
    var dir=Path.GetFullPath("Builds/Http-"+Guid.NewGuid().ToString("N"));
    var opts=new PolySpecs.Editor.BuildOptions { packageId="dev.polyspecs.tests.assembly",
        extension=Path.GetFullPath("Inputs/AssemblyTrace.js") };
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{report.issues};
    File.WriteAllText("Builds/latest-assembly.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
