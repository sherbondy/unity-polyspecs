using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using Newtonsoft.Json.Linq;
using PolySpecs.Measurements;
using PolySpecs.Editor;

var previous=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||
    Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Use a clean saved scene in SampleLab.");
var reference=JArray.Parse(File.ReadAllText("Builds/controls-proof.json"));
if(reference.Count!=46||reference.Any(row=>row["values"].Count()!=59))
    throw new InvalidOperationException("Run ControlChecks in Play Mode first.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Controls-"+Guid.NewGuid().ToString("N"));
try{
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";
    ControlRig.Create(new GameObject("Rig"));
    // The comparison data is just numeric hand inputs and Unity observations.
    var trace=Path.GetFullPath("Builds/control-trace.js");
    File.WriteAllText(trace,"const controlsReference="+reference.ToString(Newtonsoft.Json.Formatting.None)+";\n"+
        File.ReadAllText("Inputs/ControlsTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.controls",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText("Builds/latest-controls.txt",dir);
    return new{dir,report.accepted,report.packageBytes,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
