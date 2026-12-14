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
var dir=Path.GetFullPath("Builds/Tests/numeric-"+Guid.NewGuid().ToString("N"));
try{
    var cam=new GameObject("Eye").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*1.6f;
    new GameObject("Geometry").AddComponent<NumericProbe>();
    var json=File.ReadAllText("Builds/Tests/numeric-reference.json");
    var trace=Path.GetFullPath("Builds/numeric-proof.js");
    File.WriteAllText(trace,"const numericReference="+json+";\n"+File.ReadAllText("../Validation/Interop/NumericTrace.js"));
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.numeric",includeAudio=false,extension=trace};
    var result=LensBuild.Build(dir,options);
    if(!result.accepted)return new{dir,result.Failed,result.issues};
    var doc=JObject.Parse(File.ReadAllText(dir+"/scene.json"));
    if(doc["buffers"]==null||doc["numerics"]==null||doc["rotations"]==null||doc["values"]==null)
        throw new InvalidDataException("Missing a required numeric library");
    if(result.meshes!=1||result.triangles!=12)throw new InvalidDataException("The ring uses one shared cube");
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-numeric.txt",dir);
    return new{dir,result.Failed,result.packageBytes,result.issues};
}finally{
    SceneManager.SetActiveScene(old);EditorSceneManager.CloseScene(trial,true);
}
