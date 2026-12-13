using System;
using System.Linq;
using System.IO;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Comfort;
using PolySpecs.Checks;
using PolySpecs.Editor;

var old=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/comfort-"+Guid.NewGuid().ToString("N"));
var mat=new Material(Shader.Find("Universal Render Pipeline/Unlit"));
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var root=GameObject.CreatePrimitive(PrimitiveType.Quad);
    root.name="Comfort";
    UnityEngine.Object.DestroyImmediate(root.GetComponent<Collider>());
    root.GetComponent<Renderer>().sharedMaterial=mat;
    root.transform.SetParent(cam.transform,false);
    root.transform.localPosition=Vector3.forward*.2f;
    var mask=root.AddComponent<TunnelingVignetteController>();
    var probe=root.AddComponent<ComfortProbe>();
    ComfortProbe.Configure(probe,mask);
    var json=File.ReadAllText("Builds/Tests/comfort-reference.json");
    if(((JArray)JObject.Parse(json)["rows"]).Count!=72)throw new InvalidDataException("Run ComfortChecks first");
    var input=Path.GetFullPath("Builds/comfort-proof.js");
    File.WriteAllText(input,"const comfortData="+json+";\n"+File.ReadAllText("../Validation/Interop/ComfortTrace.js"));
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.comfort",includeAudio=false,extension=input};
    var result=LensBuild.Build(dir,options);
    if(!result.accepted)return new{dir,result.Failed,result.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-comfort.txt",dir);
    return new{dir,result.Failed,result.packageBytes,result.issues};
}finally{
    SceneManager.SetActiveScene(old);
    EditorSceneManager.CloseScene(trial,true);
    UnityEngine.Object.DestroyImmediate(mat);
}
