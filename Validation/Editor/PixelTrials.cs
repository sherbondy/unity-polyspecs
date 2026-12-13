using System;
using System.Linq;
using System.IO;
using Newtonsoft.Json;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Checks;
using PolySpecs.Editor;
using System.Reflection;

var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/pixels-"+Guid.NewGuid().ToString("N"));
PixelProbe g=null;
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.pixels",includeAudio=false};
    cam.orthographic=true;cam.orthographicSize=.75f;
    var obj=GameObject.CreatePrimitive(PrimitiveType.Quad);
    obj.name="Procedural";
    UnityEngine.Object.DestroyImmediate(obj.GetComponent<Collider>());
    g=obj.AddComponent<PixelProbe>();
    g.surface=new Material(Shader.Find("Unlit/Texture")??Shader.Find("Sprites/Default"));
    obj.GetComponent<MeshRenderer>().sharedMaterial=g.surface;
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    g.Measure();
    var result=new{g.address,g.between,g.amount,g.corner,g.width,g.pixels,g.readable};
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(result));
    File.WriteAllText("Builds/latest-pixels.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    var tex=g?g.image:null;var lut=g?g.lookup:null;var mat=g?g.surface:null;
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    if(tex)UnityEngine.Object.DestroyImmediate(tex);
    if(lut)UnityEngine.Object.DestroyImmediate(lut);
    if(mat)UnityEngine.Object.DestroyImmediate(mat);
}
