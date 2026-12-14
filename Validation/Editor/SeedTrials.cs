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
var dir=Path.GetFullPath("Builds/Tests/seed-"+Guid.NewGuid().ToString("N"));
try{
    var cam=new GameObject("Eye").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*1.45f;
    new GameObject("Seed field").AddComponent<SeedProbe>();
    var json=File.ReadAllText("Builds/Tests/seed-reference.json");
    var trace=Path.GetFullPath("Builds/seed-proof.js");
    File.WriteAllText(trace,"const seedReference="+json+";\n"+File.ReadAllText("../Validation/Interop/SeedTrace.js"));
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.seed",includeAudio=false,extension=trace};
    var result=LensBuild.Build(dir,options);
    if(!result.accepted)return new{dir,result.Failed,result.issues};
    var doc=JObject.Parse(File.ReadAllText(dir+"/scene.json"));
    if(doc["buffers"]==null||doc["numerics"]==null||doc["rotations"]==null||doc["numericHashes"]==null||doc["numericText"]==null||
        doc["affine"]==null||doc["mathRandom"]==null||doc["jobs"]==null)
        throw new InvalidDataException("Missing a required numeric library");
    if(result.meshes!=1||result.triangles!=12)throw new InvalidDataException("The seeded field uses one shared cube");
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-seed.txt",dir);
    return new{dir,result.Failed,result.packageBytes,result.issues};
}finally{
    SceneManager.SetActiveScene(old);EditorSceneManager.CloseScene(trial,true);
}
