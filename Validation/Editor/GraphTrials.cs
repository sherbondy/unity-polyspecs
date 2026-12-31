using System;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEditor;
using UnityEditor.SceneManagement;
using PolySpecs;
using PolySpecs.Editor;
using PolySpecs.Checks;
using Object=UnityEngine.Object;

var previous=SceneManager.GetActiveScene();
if(Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Use a clean saved scene in the test project.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Graph-"+Guid.NewGuid().ToString("N"));
try{
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*3;
    var host=new GameObject("Measurement");
    var probe=host.AddComponent<GraphProbe>();
    try{
        probe.Start();
        for(int i=0;i<16;i++)probe.Update();
    }finally{probe.OnDestroy();}
    var json=JsonConvert.SerializeObject(probe.result);
    Object.DestroyImmediate(host);
    var clean=new GameObject("Playback");
    clean.AddComponent<GraphProbe>().singleFrame = true;
    var trace=Path.GetFullPath("Builds/graph-proof.js");
    File.WriteAllText("Builds/graph-reference.json",json);
    File.WriteAllText(trace,"const graphReference="+json+";\n"+File.ReadAllText("Inputs/GraphTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.graph",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-graph.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues,count=GraphProbe.samples.Count};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
