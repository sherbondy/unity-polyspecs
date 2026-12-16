using System;
using System.IO;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||
    Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path)||SceneManager.sceneCount!=1)
    throw new Exception("Use the clean SampleLab project.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
try{
    new GameObject("Viewer").AddComponent<Camera>().tag="MainCamera";
    new GameObject("Client").AddComponent<PhasesTrial>();
    var dir=Path.GetFullPath("Builds/Http-"+Guid.NewGuid().ToString("N"));
    Directory.CreateDirectory(dir+"-input");
    var observer=Path.GetFullPath(Path.Combine(dir+"-input","FrameSample.js"));
    var clock=Newtonsoft.Json.JsonConvert.DeserializeObject<double[]>(File.ReadAllText("Builds/phases.clock"));
    if(clock==null||clock.Length!=2||!(clock[0]>=clock[1]&&clock[1]>=0&&clock[0]<clock[1]+.021))
        throw new Exception("Missing Unity start time");
    File.WriteAllText(observer,"const polyStartTimes="+Newtonsoft.Json.JsonConvert.SerializeObject(clock)+";\n"+
        File.ReadAllText("Inputs/PhasesTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions { apiUsageFrame=-1,packageId="dev.polyspecs.tests.phases",
        extension=observer };
    PolySpecs.Editor.BuildReport report;
    try{report=LensBuild.Build(dir,opts);}
    finally{File.Delete(observer);Directory.Delete(dir+"-input");}
    if(!report.accepted||!report.signatureVerified){File.WriteAllText("Builds/phases-failed.json",Newtonsoft.Json.JsonConvert.SerializeObject(report.issues));return new{report.issues};}
    File.WriteAllText("Builds/latest-phases.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
