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
var dir=Path.GetFullPath("Builds/Tests/collections-"+Guid.NewGuid().ToString("N"));

try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.collections",includeAudio=false};
    var g=new GameObject("CollectionProbe").AddComponent<CollectionProbe>();

    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    typeof(CollectionProbe).GetMethod("Start",BindingFlags.NonPublic|BindingFlags.Instance).Invoke(g,null);
    var result=new{g.result,g.missing,g.found,g.removed,g.unique,g.score,g.query,g.queue,g.sum,g.duplicate,g.contains,g.sameKey,g.empty,g.sorted};
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(result));
    File.WriteAllText("Builds/latest-collections.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);

}
