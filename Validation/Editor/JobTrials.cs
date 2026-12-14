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
var dir=Path.GetFullPath("Builds/Tests/jobs-"+Guid.NewGuid().ToString("N"));
var mat=new Material(Shader.Find("Universal Render Pipeline/Particles/Unlit"));
try{
    var camera=new GameObject("Eye").AddComponent<Camera>();
    camera.tag="MainCamera";camera.transform.position=Vector3.back*1.6f;
    var go=new GameObject("Work");
    var ps=go.AddComponent<ParticleSystem>();
    ps.Stop(true,ParticleSystemStopBehavior.StopEmittingAndClear);
    var main=ps.main;main.playOnAwake=false;main.maxParticles=16;main.startSpeed=0;
    main.cullingMode=ParticleSystemCullingMode.AlwaysSimulate;
    var emission=ps.emission;emission.enabled=false;
    var shape=ps.shape;shape.enabled=false;
    go.GetComponent<ParticleSystemRenderer>().sharedMaterial=mat;
    go.AddComponent<JobProbe>();
    go.AddComponent<ParticleJobProbe>().source=ps;
    var json=File.ReadAllText("Builds/Tests/jobs-reference.json");
    var trace=Path.GetFullPath("Builds/jobs-proof.js");
    File.WriteAllText(trace,"const jobsReference="+json+";\n"+File.ReadAllText("../Validation/Interop/JobTrace.js"));
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.jobs",includeAudio=false,extension=trace};
    var result=LensBuild.Build(dir,options);
    if(!result.accepted)return new{dir,result.Failed,result.issues};
    var doc=JObject.Parse(File.ReadAllText(dir+"/scene.json"));
    if(doc["jobs"]==null||doc["particleJobs"]==null)throw new InvalidDataException("Missing job runner");
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-jobs.txt",dir);
    return new{dir,result.Failed,result.packageBytes,result.issues};
}finally{
    SceneManager.SetActiveScene(old);
    EditorSceneManager.CloseScene(trial,true);
    UnityEngine.Object.DestroyImmediate(mat);
}
