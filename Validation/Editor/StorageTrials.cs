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
var dir=Path.GetFullPath("Builds/Tests/storage-"+Guid.NewGuid().ToString("N"));

try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.storage",includeAudio=false};
    var g=new GameObject("StorageProbe").AddComponent<StorageProbe>();
    g.Measure();
    var result=new{g.written,g.edited,g.empty,g.score,g.capacity,g.hits,g.cleanup,g.canRead,g.deleted};
    g.written=g.edited=g.empty="";
    g.score=g.capacity=g.hits=g.cleanup=0;g.canRead=g.deleted=false;
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues,result};
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(result));
    File.WriteAllText("Builds/latest-storage.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);

}
