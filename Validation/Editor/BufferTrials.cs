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
var dir=Path.GetFullPath("Builds/Tests/buffers-"+Guid.NewGuid().ToString("N"));
var mat=new Material(Shader.Find("Universal Render Pipeline/Unlit"));
var lineMat=new Material(Shader.Find("Universal Render Pipeline/Unlit"));
try
{
    var cam=new GameObject("Eye").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*1.5f;
    var root=new GameObject("Buffers");
    var probe=root.AddComponent<BufferProbe>();
    probe.filter=root.AddComponent<MeshFilter>();
    mat.color=new Color(.055f,.85f,.62f);
    root.AddComponent<MeshRenderer>().sharedMaterial=mat;
    var outline=new GameObject("Outline");
    outline.transform.SetParent(root.transform,false);
    outline.transform.localPosition=Vector3.back*.002f;
    probe.path=outline.AddComponent<LineRenderer>();
    probe.path.useWorldSpace=false;
    probe.path.widthMultiplier=.012f;
    lineMat.color=new Color(1,.75f,.065f);
    probe.path.sharedMaterial=lineMat;

    var json=File.ReadAllText("Builds/Tests/buffers-reference.json");
    var trace=Path.GetFullPath("Builds/buffers-proof.js");
    File.WriteAllText(trace,"const bufferFacts="+json+";\n"+File.ReadAllText("../Validation/Interop/BufferTrace.js"));
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.buffers",includeAudio=false,extension=trace};
    var result=LensBuild.Build(dir,options);
    if(!result.accepted)return new{dir,result.Failed,result.issues};
    var doc=JObject.Parse(File.ReadAllText(dir+"/scene.json"));
    if(doc["buffers"]==null||doc["mutableMeshes"]==null)throw new InvalidDataException("Missing selected features");
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-buffers.txt",dir);
    return new{dir,result.Failed,result.packageBytes,result.issues};
}
finally
{
    SceneManager.SetActiveScene(old);
    EditorSceneManager.CloseScene(trial,true);
    UnityEngine.Object.DestroyImmediate(mat);
    UnityEngine.Object.DestroyImmediate(lineMat);
}
