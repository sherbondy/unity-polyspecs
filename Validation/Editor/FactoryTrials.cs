using System;
using System.IO;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Checks;
using PolySpecs.Editor;
using Newtonsoft.Json.Linq;

var old=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/factory-"+Guid.NewGuid().ToString("N"));
try
{
    var cam=new GameObject("Eye").AddComponent<Camera>();cam.tag="MainCamera";
    cam.transform.position=Vector3.back*3;
    var root=new GameObject("Loader");
    var gate=new GameObject("Gate");
    gate.transform.SetParent(root.transform,false);gate.transform.position=Vector3.down*.8f;
    var sensor=gate.AddComponent<BoxCollider2D>();sensor.isTrigger=true;sensor.size=new Vector2(3,.2f);
    var template=new GameObject("Pair");template.transform.SetParent(root.transform,false);
    template.transform.localPosition=Vector3.right*3;
    var a=template.AddComponent<SpawnToken>();a.value=27;
    var b=template.AddComponent<SpawnToken>();b.value=53;a.peer=b;b.peer=a;
    var lab=root.AddComponent<FactoryLab>();lab.source=b;
    var json=File.ReadAllText("Builds/Tests/factory-reference.json");
    var trace=Path.GetFullPath("Builds/factory-proof.js");
    File.WriteAllText(trace,"const factoryReference="+json+";\n"+File.ReadAllText("../Validation/Interop/FactoryTrace.js"));
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.factory",includeAudio=false,extension=trace};
    var result=LensBuild.Build(dir,options);
    if(!result.accepted)return new{dir,result.Failed,result.issues};
    var doc=JObject.Parse(File.ReadAllText(dir+"/scene.json"));
    if(doc["world2D"]==null||File.ReadAllText(dir+"/methods.js").Contains("\"Rigidbody2D\""))
        throw new InvalidDataException("Expected a solver selected solely from the component dependency.");
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-factory.txt",dir);
    return new{dir,result.Failed,result.packageBytes,result.issues};
}
finally
{
    SceneManager.SetActiveScene(old);
    EditorSceneManager.CloseScene(trial,true);
}
