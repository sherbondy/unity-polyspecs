using System;
using System.Linq;
using System.IO;
using Newtonsoft.Json;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Checks;
using PolySpecs.Editor;
using System.Reflection;
using UnityEngine.InputSystem;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/inputs-"+Guid.NewGuid().ToString("N"));
var asset=ScriptableObject.CreateInstance<InputActionAsset>();
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.inputs",includeAudio=false};
    opts.bluetoothGamepad=true;
    var probe=new GameObject("Input pipeline").AddComponent<InputProbe>();
    probe.trace=true;probe.controls=asset;
    asset.AddActionMap(InputProbe.Profile());
    opts.extension=Path.GetFullPath("../Validation/Interop/InputTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    File.Copy("Builds/Tests/input-reference.json",dir+"/reference.json");
    File.WriteAllText("Builds/latest-inputs.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    UnityEngine.Object.DestroyImmediate(asset);
}
