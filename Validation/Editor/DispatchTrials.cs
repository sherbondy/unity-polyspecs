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
var dir=Path.GetFullPath("Builds/Tests/dispatch-"+Guid.NewGuid().ToString("N"));

try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.dispatch",includeAudio=false};
    var g=new GameObject("DispatchProbe").AddComponent<DispatchProbe>();

    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    g.Measure();
    var result=new{g.total,g.callback,g.interfaces,g.counters,g.pairs,g.maybe,g.forwarded};
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(result));
    File.WriteAllText("Builds/latest-dispatch.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);

}
