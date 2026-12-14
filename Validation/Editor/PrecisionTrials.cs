using System;
using System.IO;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Checks;
using PolySpecs.Editor;

var old=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/precision-"+Guid.NewGuid().ToString("N"));
try{
    var cam=new GameObject("Eye").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*1.45f;
    new GameObject("Float test").AddComponent<PrecisionProbe>();
    var json=File.ReadAllText("Builds/Tests/precision-reference.json");
    var trace=Path.GetFullPath("Builds/precision-proof.js");
    File.WriteAllText(trace,"const precisionReference="+json+";\n"+File.ReadAllText("../Validation/Interop/PrecisionTrace.js"));
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.precision",includeAudio=false,extension=trace};
    var result=LensBuild.Build(dir,options);
    if(!result.accepted)return new{dir,result.Failed,result.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-precision.txt",dir);
    return new{dir,result.Failed,result.packageBytes,result.issues};
}finally{
    SceneManager.SetActiveScene(old);EditorSceneManager.CloseScene(trial,true);
}
