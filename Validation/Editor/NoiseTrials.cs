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
using System.Collections.Generic;
using PS=UnityEngine.ParticleSystem;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/noise-"+Guid.NewGuid().ToString("N"));
var mat=new Material(Shader.Find("Universal Render Pipeline/Unlit")){color=Color.white};
var mesh=new Mesh();
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.noise",includeAudio=false};
    cam.fieldOfView=40;
    PS Make(string name){
        var ps=new GameObject(name).AddComponent<PS>();
        ps.Stop(false,ParticleSystemStopBehavior.StopEmittingAndClear);
        ps.useAutoRandomSeed=false;ps.randomSeed=937;
        var main=ps.main;main.duration=10;main.playOnAwake=false;
        main.startLifetime=8;main.startSpeed=0;main.maxParticles=256;main.startSize=.025f;
        var shape=ps.shape;shape.enabled=false;
        var em=ps.emission;em.enabled=false;
        var r=ps.GetComponent<ParticleSystemRenderer>();r.sharedMaterial=mat;r.maxParticleSize=1;
        return ps;
    }
    var source=Make("Measured");
    var probe=source.gameObject.AddComponent<NoiseProbe>();probe.source=source;
    for(int j=0;j<3;j++){
        var fx=Make("Flow "+j);fx.transform.position=new Vector3((j-1)*.36f,-.32f,0);
        var main=fx.main;main.playOnAwake=true;main.startLifetime=1.5f;
        main.loop=true;main.startColor=new[]{Color.cyan,Color.yellow,new Color(1,.22f,.13f)}[j];
        var n=fx.noise;n.enabled=true;n.frequency=2;n.strength=.095f;n.scrollSpeed=.52f;
        n.quality=(ParticleSystemNoiseQuality)j;n.octaveCount=2;
        var shape=fx.shape;shape.enabled=true;shape.shapeType=ParticleSystemShapeType.Circle;shape.radius=.1f;
        var em=fx.emission;em.enabled=true;em.rateOverTime=15;
    }
    opts.extension=Path.GetFullPath("../Validation/Interop/NoiseTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    probe.Run();
    var renderer=source.GetComponent<ParticleSystemRenderer>();
    renderer.BakeMesh(mesh,cam,ParticleSystemBakeMeshOptions.BakeRotationAndScale);
    var points=mesh.vertices;
    float width=Vector3.Distance(points[0],points[1]);
    var ps2=Make("Distribution");
    var m=ps2.main;m.maxParticles=4096;
    var rows=new List<object>();
    void Measure(int count,uint seed,float extent,float[] frequencies){
        uint origin=seed;
        float Next(){seed=unchecked(seed*1664525+1013904223);return seed/4294967296f*extent-(float)Math.Floor(extent*.5);}
        var initial=Enumerable.Range(0,count).Select(i=>new PS.Particle{position=new Vector3(Next(),Next(),Next()),startLifetime=8,remainingLifetime=8,startSize=1,randomSeed=937}).ToArray();
        var samples=new PS.Particle[initial.Length];
        var noise=ps2.noise;noise.enabled=true;noise.strength=1;noise.damping=false;
        for(int quality=0;quality<3;quality++)foreach(float frequency in frequencies){
            noise.quality=(ParticleSystemNoiseQuality)quality;noise.frequency=frequency;
            ps2.Stop(false,ParticleSystemStopBehavior.StopEmittingAndClear);
            ps2.Play(false);
            ps2.SetParticles(initial,initial.Length);
            ps2.Simulate(.01f,false,false,false);
            if(ps2.GetParticles(samples)!=samples.Length)throw new Exception("Noise population changed");
            rows.Add(new{origin,extent,quality,frequency,count=samples.Length,
                mean=samples.Average(p=>p.animatedVelocity.magnitude),
                rms=Math.Sqrt(samples.Average(p=>p.animatedVelocity.sqrMagnitude))});
        }
    }
    Measure(4096,937,96,new[]{.25f,.5f,1,2});
    m.maxParticles=7000;
    Measure(7000,324687,185,new[]{.37f,.84f,1.6f,3.1f});
    float[] V(Vector3 p)=>new[]{p.x,p.y,p.z};
    var measurements=new{p=V(probe.position),v=V(probe.velocity),a=V(probe.motion),probe.count,probe.angle,probe.size,
        probe.level,probe.frequency,probe.mapped,probe.octaves,width,rows};
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(measurements));

    File.WriteAllText("Builds/latest-noise.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    UnityEngine.Object.DestroyImmediate(mat);UnityEngine.Object.DestroyImmediate(mesh);
}
