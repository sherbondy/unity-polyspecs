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

var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/bindings-"+Guid.NewGuid().ToString("N"));

try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.bindings",includeAudio=false};
    // Run BindingChecks in Play Mode before exporting the matching scene.
    var reference=Path.GetFullPath("Builds/Tests/bindings-reference.json");
    if(!File.Exists(reference))throw new InvalidOperationException("Run BindingChecks first.");
    new GameObject("Listening").AddComponent<BindingProbe>();
    var report=LensBuild.Build(dir,opts);
    if(!report.Failed)File.Copy(reference,dir+"/reference.json");
    File.WriteAllText("Builds/latest-bindings.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);

}
