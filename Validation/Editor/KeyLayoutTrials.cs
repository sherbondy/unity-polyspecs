using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using System;
using System.IO;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||SceneManager.sceneCount!=1)
    throw new InvalidOperationException("Use a clean batch project");
var dir=Path.GetFullPath("Builds/KeyLayout-"+Guid.NewGuid().ToString("N"));
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
try{
    SceneManager.SetActiveScene(scene);
    var camera=new GameObject("Camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    new GameObject("Key survey",typeof(KeyLayoutProbe));
    var options=new PolySpecs.Editor.BuildOptions{
        recordFrameIntervals=true,apiUsageFrame=132,packageId="dev.polyspecs.tests.keylayout",includeAudio=false,
        extension=Path.GetFullPath("Inputs/KeyLayoutTrace.js")
    };
    var report=LensBuild.Build(dir,options);
    if(report.accepted&&report.signatureVerified)File.WriteAllText("Builds/latest-keylayout.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.Failed,report.accepted,report.signatureVerified,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
