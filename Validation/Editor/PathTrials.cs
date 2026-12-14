using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Reflection;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEditor.SceneManagement;
using PolySpecs.Lab;
using PolySpecs.Editor;
using Courtyard.VFX;

// Use tools/path-lab.py in a disposable SampleLab. The upstream scripts,
// generated program and any sample-specific assets stay in that project.
var old=SceneManager.GetActiveScene();
var task=File.Exists("Builds/path-task.txt")?File.ReadAllText("Builds/path-task.txt").Trim():"analyze";
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||Application.isPlaying||old.isDirty)
    throw new InvalidOperationException("Use a clean private SampleLab scene.");
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/PathTrial-"+Guid.NewGuid().ToString("N"));
try{
    var camera=new GameObject("Eye").AddComponent<Camera>();
    camera.tag="MainCamera";camera.transform.position=Vector3.back*2;
    var runner=new GameObject("Path").AddComponent<PathSequence>();
    var source=new GameObject("Path driver");
    source.SetActive(false);
    var target=GameObject.CreatePrimitive(PrimitiveType.Sphere);
    target.name="Follower";target.transform.position=new Vector3(-.55f,-.1f,0);
    target.transform.localScale=Vector3.one*.065f;
    var driver=source.AddComponent<VfxFollowPath>();
    var emitter=new GameObject("Path particles").AddComponent<ParticleSystem>();
    emitter.transform.position=target.transform.position;
    emitter.Stop(true,ParticleSystemStopBehavior.StopEmittingAndClear);
    var main=emitter.main;main.playOnAwake=false;main.maxParticles=12;main.startSpeed=0;
    main.simulationSpace=ParticleSystemSimulationSpace.World;
    main.cullingMode=ParticleSystemCullingMode.AlwaysSimulate;
    var emission=emitter.emission;emission.enabled=false;
    var shape=emitter.shape;shape.enabled=false;
    var material=UnityEditor.AssetDatabase.GetBuiltinExtraResource<Material>("Default-ParticleSystem.mat");
    if(material)emitter.GetComponent<ParticleSystemRenderer>().sharedMaterial=material;
    runner.emitter=emitter;
    runner.controller=driver;runner.follower=target.transform;
    void Assign(string name,object value)=>typeof(VfxFollowPath).GetField(name,BindingFlags.NonPublic|BindingFlags.Instance).SetValue(driver,value);
    Assign("m_Emitters",new List<VfxFollowPath.PathEmitter>{new VfxFollowPath.PathEmitter{System=emitter,NoiseMultiplier=0}});
    Assign("m_Waypoints",new List<Vector3>{new Vector3(-.27f,.28f,.07f),new Vector3(.11f,-.25f,0),new Vector3(.35f,.22f,.02f)});
    Assign("m_Destinations",new List<Vector3>{new Vector3(.57f,0,0)});
    Assign("m_Followers",new List<VfxFollowPath.PathFollower>{
        new VfxFollowPath.PathFollower{Target=target.transform,Duration=2f,NoiseMultiplier=0f}});
    if(task=="scene"){
        if(string.IsNullOrEmpty(old.path)||SceneManager.sceneCount!=2)
            throw new InvalidOperationException("Path scene recording requires a saved starting scene.");
        runner.gameObject.AddComponent<PathRecording>().subject=runner;
        var scene="Assets/PathLab/Record-"+Guid.NewGuid().ToString("N")+".unity";
        if(!EditorSceneManager.SaveScene(trial,scene))throw new IOException("Cannot create recording scene.");
        File.WriteAllText("Builds/latest-path-scene.txt",scene);
        File.WriteAllText("Builds/latest-path-return.txt",old.path);
        return new{scene};
    }
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.lab.path",includeAudio=false};
    if(task=="build"){
        var state=File.ReadAllText("Builds/path-reference.json");
        options.extension=Path.GetFullPath("Inputs/Path-proof.js");
        File.WriteAllText(options.extension,"const pathReference="+state+";\n"+File.ReadAllText("Inputs/PathTrace.js"));
        var build=LensBuild.Build(dir,options);
        if(!build.accepted||!build.signatureVerified)return new{dir,build.Failed,build.issues};
        File.WriteAllText(dir+"/reference.json",state);
        File.WriteAllText("Builds/latest-path.txt",dir);
        return new{dir,build.methods,build.packageBytes,build.issues};
    }
    var result=LensBuild.Analyze(options);
    return new{result.Failed,result.methods,issues=result.issues.GroupBy(i=>i.message).Select(g=>new{g.First().code,message=g.Key}).Take(33).ToArray()};
}finally{
    SceneManager.SetActiveScene(old);EditorSceneManager.CloseScene(trial,true);
}
