using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using Newtonsoft.Json;
using PolySpecs.Editor;
using PolySpecs.Checks;
using PS=UnityEngine.ParticleSystem;

var old=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
string dir=Path.GetFullPath("Builds/Tests/flight-"+Guid.NewGuid().ToString("N"));
var mesh=new Mesh();
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*3;cam.fieldOfView=52;cam.aspect=1.5f;
    var dormant=new GameObject("Flight").AddComponent<PS>();
    dormant.Stop(true,ParticleSystemStopBehavior.StopEmittingAndClear);
    var main=dormant.main;main.playOnAwake=false;main.startRotationX=.25f;
    var motion=dormant.velocityOverLifetime;motion.orbitalY=.25f;motion.speedModifier=2;
    var force=dormant.forceOverLifetime;force.x=1.25f;
    dormant.GetComponent<ParticleSystemRenderer>().enabled=false;
    var probe=dormant.gameObject.AddComponent<FlightProbe>();probe.dormant=dormant;
    var rows=new List<object>();
    probe.Setup();
    var r=probe.source.GetComponent<ParticleSystemRenderer>();
    float[] V(Vector3 x)=>new[]{x.x,x.y,x.z};
    for(int i=0;i<96;i++){
        probe.Sample(i);
        r.BakeMesh(mesh,cam,ParticleSystemBakeMeshOptions.Default);
        var u=mesh.uv;
        if(u.Length!=4)throw new InvalidDataException("Missing UVs "+i);
        rows.Add(new{point=V(probe.point),velocity=V(probe.velocity),animated=V(probe.animated),total=V(probe.total),
            remaining=probe.remaining,uv=new[]{u.Min(x=>x.x),u.Min(x=>x.y),u.Max(x=>x.x),u.Max(x=>x.y)}});
    }
    var reference=JsonConvert.SerializeObject(new{checks=probe.checks,rows});
    UnityEngine.Object.DestroyImmediate(probe.source.gameObject);
    probe.source=null;
    probe.point=probe.velocity=probe.animated=probe.total=Vector3.zero;
    int checks=probe.checks;
    probe.checks=0;probe.remaining=0;
    string input=Path.GetFullPath("Builds/flight-proof.js");
    File.WriteAllText(input,"const flightData="+reference+";\n"+File.ReadAllText("../Validation/Interop/FlightTrace.js"));
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.flight",includeAudio=false,extension=input};
    var result=LensBuild.Build(dir,options);
    if(!result.accepted)return new{dir,checks,result.Failed,result.issues};
    File.WriteAllText(dir+"/reference.json",reference);
    File.WriteAllText("Builds/latest-flight.txt",dir);
    return new{dir,checks,rows=rows.Count,result.Failed,result.packageBytes,result.issues};
}finally{
    SceneManager.SetActiveScene(old);
    EditorSceneManager.CloseScene(trial,true);
    UnityEngine.Object.DestroyImmediate(mesh);
}
