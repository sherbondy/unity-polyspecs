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
using PS=UnityEngine.ParticleSystem;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/drag-"+Guid.NewGuid().ToString("N"));
Material mat=null;
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.drag",includeAudio=false};
    cam.transform.position=new Vector3(0,0,-3);
    var probe=new GameObject("Samples").AddComponent<DragProbe>();
    var sources=new System.Collections.Generic.List<PS>();
    mat=new Material(Shader.Find("Universal Render Pipeline/Unlit")){color=Color.white};
    for(int i=0;i<5;i++){
        var ps=new GameObject("Emitter "+i).AddComponent<PS>();
        ps.transform.position=new Vector3(-.9f,.57f-.28f*i,0);
        ps.Stop(true,ParticleSystemStopBehavior.StopEmittingAndClear);
        ps.useAutoRandomSeed=false;ps.randomSeed=47;
        var main=ps.main;
        main.playOnAwake=false;main.startSpeed=0;main.startLifetime=5;main.loop=false;
        main.maxParticles=16;main.startSize=.08f;main.startRotation=0;
        var emission=ps.emission;emission.enabled=false;
        var shape=ps.shape;shape.enabled=false;
        var v=ps.limitVelocityOverLifetime;
        v.enabled=i!=1;v.dampen=.25f;v.drag=2;v.limit=1;
        v.multiplyDragByParticleVelocity=i==1||i==3;
        v.multiplyDragByParticleSize=i==4;
        if(i==2){
            v.separateAxes=true;v.limitX=.12f;v.limitY=.2f;v.limitZ=1;v.drag=.08f;
        }else if(i==3){
            v.dampen=.12f;
            v.drag=new PS.MinMaxCurve(5,AnimationCurve.EaseInOut(0,0,.16f,1));
            var extra=ps.velocityOverLifetime;extra.enabled=true;
            PS.MinMaxCurve Linear(float target)=>new PS.MinMaxCurve(1,AnimationCurve.Linear(0,0,1,target));
            extra.x=Linear(0);extra.y=Linear(-2);extra.z=Linear(0);
        }else if(i==4){
            v.drag=18;
            var sz=ps.sizeOverLifetime;sz.enabled=true;sz.size=2;
        }
        ps.GetComponent<ParticleSystemRenderer>().sharedMaterial=mat;
        sources.Add(ps);
    }
    probe.emitters=sources.ToArray();
    opts.extension=Path.GetFullPath("../Validation/Interop/DragTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    var records=new System.Collections.Generic.List<object>();
    foreach(int hz in new[]{15,24,30,50,60,90,120}){
        probe.ResetCloud();
        for(int i=0;i<Math.Round(hz*.8);i++){
            probe.Advance(1f/hz);
            if(i==0||i+1==Math.Round(hz*.8)||i%5==4){
                float[][] XY(Vector3[] a)=>a.Select(t=>new[]{t.x,t.y}).ToArray();
                records.Add(new{hz,probe.frames,probe.count,probe.limit,probe.diameter,rgba=new[]{probe.tint.r+0,probe.tint.g,probe.tint.b,probe.tint.a},
                    positions=XY(probe.positions),velocity=XY(probe.velocity),total=XY(probe.total)});
            }
        }
    }
    File.WriteAllText(Path.Combine(dir,"reference.json"),JsonConvert.SerializeObject(records));
    File.WriteAllText("Builds/latest-drag.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    if(mat)UnityEngine.Object.DestroyImmediate(mat);
}
