using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using Newtonsoft.Json;
using PolySpecs.Measurements;
using PolySpecs.Editor;
using Object=UnityEngine.Object;

var previous=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||
    Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Use a clean saved scene in SampleLab.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Sketch-"+Guid.NewGuid().ToString("N"));
var before=RenderTexture.active;
var savedSelection=UnityEditor.Selection.objects;
var mat=new Material(Shader.Find("Universal Render Pipeline/Unlit"));
try{
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.orthographic=true;cam.orthographicSize=1;cam.aspect=2;
    cam.transform.position=Vector3.back*6;
    cam.clearFlags=CameraClearFlags.SolidColor;cam.backgroundColor=Color.black;
    cam.gameObject.AddComponent<PolySpecs.PolyScreen>().aspectRatio=2;
    var wall=GameObject.CreatePrimitive(PrimitiveType.Cube);
    wall.name="Occluder";
    Object.DestroyImmediate(wall.GetComponent<BoxCollider>());
    wall.transform.localScale=new Vector3(.45f,1,.1f);
    mat.SetColor("_BaseColor",Color.red);wall.GetComponent<Renderer>().sharedMaterial=mat;
    var probe=new GameObject("Probe").AddComponent<SketchProbe>();
    probe.sample=wall.GetComponent<MeshFilter>().sharedMesh;
    UnityEditor.Selection.activeGameObject=probe.gameObject;
    probe.Measure();
    var json=JsonConvert.SerializeObject(probe.results);
    var count=probe.results.Count;
    probe.results=null;probe.phase=0;
    var trace=Path.GetFullPath("Builds/sketch-proof.js");
    File.WriteAllText(trace,"const sketchReference="+json+";\n"+File.ReadAllText("Inputs/SketchTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.sketch",includeAudio=false,drawGizmos=true,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-sketch.txt",dir);
    return new{dir,report.accepted,report.packageBytes,report.methods,report.issues,count};
}finally{
    UnityEditor.Selection.objects=savedSelection;
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    Object.DestroyImmediate(mat);
    RenderTexture.active=before;
}
