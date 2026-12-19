// Generates a standalone simulator check and Unity's reference particle
// counts. The three solid quads give vertex color and alpha a visual oracle.
using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using PolySpecs.Checks;
using Newtonsoft.Json;
using PS=UnityEngine.ParticleSystem;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/Particles-"+Guid.NewGuid().ToString("N"));
var mat=new Material(Shader.Find("Universal Render Pipeline/Unlit")){color=Color.white};
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;cam.fieldOfView=40;cam.aspect=1.5f;
    PS Source(string name,Vector3 pos,Color tint,float size,int count){
        var ps=new GameObject(name).AddComponent<PS>();
        ps.transform.position=pos;
        ps.Stop(true,ParticleSystemStopBehavior.StopEmittingAndClear);
        ps.useAutoRandomSeed=false;ps.randomSeed=937;
        var m=ps.main;m.loop=false;m.duration=1;m.startLifetime=10;m.startSpeed=0;m.playOnAwake=true;
        m.maxParticles=64;m.startSize=size;m.startColor=tint;m.startRotation=0;m.gravityModifier=0;
        var shape=ps.shape;shape.enabled=false;
        var e=ps.emission;e.rateOverTime=0;e.SetBursts(new[]{new PS.Burst(0,(short)count)});
        var renderer=ps.GetComponent<ParticleSystemRenderer>();
        renderer.sharedMaterial=mat;
        return ps;
    }
    Source("Coral",new Vector3(-.31f,.2f,0),new Color(1,.06f,.03f,1),.21f,1);
    Source("Mint",new Vector3(0,.2f,0),new Color(.06f,1,.35f,1),.21f,1);
    Source("Azure",new Vector3(.31f,.2f,0),new Color(.05f,.16f,1,1),.21f,1);
    var pulse=Source("Pulse",new Vector3(0,-.23f,0),Color.white,.045f,10);
    var main=pulse.main;main.startLifetime=.7f;main.duration=.5f;main.startSpeed=.32f;
    main.stopAction=ParticleSystemStopAction.Callback;
    var shape=pulse.shape;shape.enabled=true;shape.shapeType=ParticleSystemShapeType.Circle;
    shape.radius=.085f;shape.radiusThickness=.4f;
    var color=pulse.colorOverLifetime;color.enabled=true;
    var ramp=new Gradient();
    ramp.SetKeys(new[]{new GradientColorKey(Color.yellow,0),new GradientColorKey(Color.red,1)},
        new[]{new GradientAlphaKey(1,0),new GradientAlphaKey(.25f,1)});
    color.color=new PS.MinMaxGradient(ramp);
    var receiver=pulse.gameObject.AddComponent<ParticleProbe>();receiver.source=pulse;
    var stream=Source("Current",new Vector3(0,-.25f,0),Color.white,.025f,0);
    var sm=stream.main;sm.startLifetime=1.5f;sm.duration=.5f;sm.loop=true;sm.startSpeed=.15f;
    sm.startColor=new PS.MinMaxGradient(Color.cyan,new Color(.65f,.5f,1));
    var ss=stream.shape;ss.enabled=true;ss.shapeType=ParticleSystemShapeType.Circle;ss.radius=.14f;
    var emission=stream.emission;emission.rateOverTime=20;emission.SetBursts(new PS.Burst[0]);
    var probe=new PS.Particle[64];var details=new List<object>();
    void Read(int step){
        var active=pulse.GetParticles(probe);
        var head=active>0?probe[0]:default;
        var streamCount=stream.GetParticles(probe);
        details.Add(new {frame=step,pulse=active,stream=streamCount,
            remaining=head.remainingLifetime,alpha=active>0?(int)head.GetCurrentColor(pulse).a:0,
            streamAges=probe.Take(streamCount).Select(a=>a.remainingLifetime).ToArray()});
    }
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.particles",includeAudio=false};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted)return new{dir,report.issues};
    var rows=new List<object>();
    for(int i=0;i<120;i++){
        pulse.Simulate(1f/60,false,i==0,false);stream.Simulate(1f/60,false,i==0,false);
        Read(i+1);
        rows.Add(new{frame=i+1,pulse=pulse.particleCount,stream=stream.particleCount});
    }
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(rows));
    File.WriteAllText("Builds/latest-particles.txt",dir);
    File.WriteAllText(dir+"/particle-age.json",JsonConvert.SerializeObject(details));
    return new{dir,report.accepted,report.methods,report.packageBytes,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    UnityEngine.Object.DestroyImmediate(mat);
}
