using System;
using System.IO;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Checks;
using PolySpecs.Editor;

var old=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/touches-"+Guid.NewGuid().ToString("N"));
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";
    cam.transform.position=Vector3.back*2;
    cam.aspect=2;
    new GameObject("Touch").AddComponent<TouchProbe>();
    var json=File.ReadAllText("Builds/Tests/touch-reference.json");
    if(((JArray)JObject.Parse(json)["frames"]).Count!=29)throw new InvalidDataException("Run TouchChecks first");
    var input=Path.GetFullPath("Builds/touch-proof.js");
    File.WriteAllText(input,"const touchData="+json+";\n"+File.ReadAllText("../Validation/Interop/TouchTrace.js"));
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.touches",includeAudio=false,extension=input};
    var result=LensBuild.Build(dir,options);
    if(!result.accepted)return new{dir,result.Failed,result.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-touches.txt",dir);
    return new{dir,result.Failed,result.packageBytes,result.issues};
}finally{
    SceneManager.SetActiveScene(old);
    EditorSceneManager.CloseScene(trial,true);
}
