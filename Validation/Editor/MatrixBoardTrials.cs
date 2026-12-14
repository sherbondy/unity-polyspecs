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
var dir=Path.GetFullPath("Builds/MatrixBoard-"+Guid.NewGuid().ToString("N"));
var before=RenderTexture.active;
try{
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";
    var probe=new GameObject("Probe").AddComponent<MatrixBoardProbe>();
    probe.Measure();
    var json=JsonConvert.SerializeObject(probe.results);
    var count=probe.results.Count;
    probe.results=null;probe.phase=0;
    var trace=Path.GetFullPath("Builds/matrixboard-proof.js");
    File.WriteAllText(trace,"const matrixboardReference="+json+";\n"+File.ReadAllText("Inputs/MatrixBoardTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.matrixboard",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-matrixboard.txt",dir);
    return new{dir,report.accepted,report.packageBytes,report.methods,report.issues,count};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    RenderTexture.active=before;
}
