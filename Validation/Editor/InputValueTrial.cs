using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using System;
using System.IO;
using UnityEngine.InputSystem;
using Newtonsoft.Json;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||SceneManager.sceneCount!=1||PlayToLens.Enabled)
    throw new InvalidOperationException("Use a clean offline batch project");
var dir=Path.GetFullPath("Builds/Parameters-"+Guid.NewGuid().ToString("N"));
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
Keyboard keyboard=null;
try{
    SceneManager.SetActiveScene(scene);
    var camera=new GameObject("Camera").AddComponent<Camera>();camera.tag="MainCamera";
    var g=new GameObject("Parameter test");
    var demo=g.AddComponent<InputValueProbe>();
    if(Keyboard.current==null)keyboard=InputSystem.AddDevice<Keyboard>();
    demo.Inspect();
    if(!demo.finished||demo.checks<=40)throw new InvalidOperationException("Incomplete survey");
    var snapshot=new{unity=Application.unityVersion,demo.values,demo.checks};
    demo.values=null;demo.checks=0;demo.finished=false;
    var options=new PolySpecs.Editor.BuildOptions{
        includeAudio=false,recordFrameIntervals=true,apiUsageFrame=129,packageId="dev.polyspecs.tests.parameters",
        extension=Path.GetFullPath("Inputs/InputValueTrace.js")
    };
    var report=LensBuild.Build(dir,options);
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(snapshot));
    if(report.accepted&&report.signatureVerified)File.WriteAllText("Builds/latest-parameters.txt",dir);
    return new{dir,snapshot,report.methods,report.packageBytes,report.Failed,report.accepted,report.signatureVerified,report.issues};
}finally{
    if(keyboard!=null)InputSystem.RemoveDevice(keyboard);
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
