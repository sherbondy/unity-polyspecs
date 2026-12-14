using System;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Checks;
using PolySpecs.Editor;

var old=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/primitive-"+Guid.NewGuid().ToString("N"));
try
{
    var cam=new GameObject("Eye").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*55;
    var root=new GameObject("Catalogue");
    var probe=root.AddComponent<PrimitiveProbe>();
    probe.Collect();
    var json=JsonConvert.SerializeObject(new{probe.facts,probe.sizes,probe.names});
    if(Enumerable.Range(0,6).Any(i=>probe.facts[i*6+3]!=1))throw new InvalidOperationException("Check reference hit in an empty project");
    while(root.transform.childCount>0)UnityEngine.Object.DestroyImmediate(root.transform.GetChild(0).gameObject);
    var trace=Path.GetFullPath("Builds/primitive-proof.js");
    File.WriteAllText(trace,"const primitiveData="+json+";\n"+File.ReadAllText("../Validation/Interop/PrimitiveTrace.js"));
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.primitive",includeAudio=false,extension=trace,warningsAsErrors=true};
    var result=LensBuild.Build(dir,options);
    if(!result.accepted)return new{dir,result.Failed,result.issues};
    var doc=JObject.Parse(File.ReadAllText(dir+"/scene.json"));
    if(doc["primitiveTemplates"].Count()!=6)throw new InvalidDataException("A dynamic primitive was stripped");
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-primitive.txt",dir);
    return new{dir,result.Failed,result.packageBytes,result.issues};
}
finally
{
    SceneManager.SetActiveScene(old);
    EditorSceneManager.CloseScene(trial,true);
}
