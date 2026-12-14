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
var dir=Path.GetFullPath("Builds/Tests/spawn-"+Guid.NewGuid().ToString("N"));
try
{
    var cam=new GameObject("Eye").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*3;
    new GameObject("Factory").AddComponent<SpawnProbe>();
    var path="Builds/Tests/spawn-reference.json";
    var json=File.ReadAllText(path);
    var trace=Path.GetFullPath("Builds/spawn-proof.js");
    File.WriteAllText(trace,"const spawnData="+json+";\n"+File.ReadAllText("../Validation/Interop/SpawnTrace.js"));
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.spawn",includeAudio=false,extension=trace};
    var result=LensBuild.Build(dir,options);
    if(!result.accepted)return new{dir,result.Failed,result.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-spawn.txt",dir);
    return new{dir,result.Failed,result.packageBytes,result.issues};
}
finally
{
    SceneManager.SetActiveScene(old);
    EditorSceneManager.CloseScene(trial,true);
}
