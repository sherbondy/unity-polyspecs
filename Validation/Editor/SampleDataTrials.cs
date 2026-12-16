// Copy SampleBufferTrial.cs and QueueTrial.cs to Assets in a clean project,
// plus SampleTrace.js to AgentScripts. Run this in batch Edit Mode.
using System;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using BuildOptions=PolySpecs.Editor.BuildOptions;
using Object=UnityEngine.Object;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||EditorApplication.isCompiling||
    EditorUtility.scriptCompilationFailed||previous.isDirty||SceneManager.sceneCount!=1||
    string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Run in a clean batch project with a saved scene.");

Directory.CreateDirectory("Builds");
string path=Path.GetFullPath("Builds/voices-"+Guid.NewGuid().ToString("N"));
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var seed=AudioClip.Create("Readable",4097,2,44100,false);
string observer=Path.GetFullPath("AgentScripts/QueueObserver-"+Guid.NewGuid().ToString("N")+".js");
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";
    var trial=new GameObject("Client").AddComponent<SampleBufferTrial>();
    var values=new float[2*seed.samples];
    for(int i=0;i<values.Length;i++)values[i]=(i%223-111)/1024f;
    if(!seed.SetData(values,0))throw new InvalidOperationException("Cannot initialize test clip");
    trial.seed=seed;
    trial.Run();
    var queue=new GameObject("Voices").AddComponent<QueueTrial>();
    queue.imported=seed;
    var reference=new {trial.checks,trial.count,samples=trial.samples.Take(trial.count).ToArray()};
    string data=JsonConvert.SerializeObject(reference);
    trial.count=0;
    trial.checks=0;
    trial.complete=false;
    Array.Clear(trial.samples,0,trial.samples.Length);

    var options=new BuildOptions{packageId="dev.polyspecs.tests.voices",includeBuildScenes=false,
        apiUsageFrame=145,extension=observer};
    File.WriteAllText(observer,"var record="+data+";\n"+File.ReadAllText("AgentScripts/SampleTrace.js"));
    var r=LensBuild.Build(path,options);
    if(!r.accepted||!r.signatureVerified)throw new InvalidDataException("Inspect "+Path.Combine(path,"report.json"));
    File.WriteAllText(Path.Combine(path,"reference.json"),data);
    File.WriteAllText("Builds/latest-voices.txt",path);
    return new{reference.checks,reference.count,r.methods,r.signatureVerified,r.packageBytes};
}finally{
    Object.DestroyImmediate(seed);
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    if(File.Exists(observer))File.Delete(observer);
}
