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
var dir=Path.GetFullPath("Builds/Tests/table-"+Guid.NewGuid().ToString("N"));
try{
    var cam=new GameObject("Eye").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*1.6f;
    new GameObject("Tables").AddComponent<TableProbe>();
    GameObject.CreatePrimitive(PrimitiveType.Cube).transform.localScale=Vector3.one*.13f;
    var json=File.ReadAllText("Builds/Tests/table-reference.json");
    var trace=Path.GetFullPath("Builds/table-proof.js");
    File.WriteAllText(trace,"const tableReference="+json+";\n"+File.ReadAllText("../Validation/Interop/TableTrace.js"));
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.table",includeAudio=false,extension=trace};
    var result=LensBuild.Build(dir,options);
    if(!result.accepted)return new{dir,result.Failed,result.issues};
    var doc=JObject.Parse(File.ReadAllText(dir+"/scene.json"));
    if(doc["buffers"]==null||doc["numerics"]==null||doc["tables"]==null||doc["jobs"]==null)
        throw new InvalidDataException("Missing a required table library");
    foreach(string library in new[]{"numericHashes","numericText","affine","mathRandom"})
        if(doc[library]!=null)throw new InvalidDataException("Unused library "+library);
    if(result.meshes!=1||result.triangles!=12)throw new InvalidDataException("Test marker uses one shared cube");
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-table.txt",dir);
    return new{dir,result.Failed,result.packageBytes,result.issues};
}finally{
    SceneManager.SetActiveScene(old);EditorSceneManager.CloseScene(trial,true);
}
