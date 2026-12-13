using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using Newtonsoft.Json;
using PS=UnityEngine.ParticleSystem;

var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
try{
var ps=new GameObject("Shape").AddComponent<PS>();ps.Stop(true,ParticleSystemStopBehavior.StopEmittingAndClear);
var m=ps.main;m.startLifetime=10;m.startSpeed=1;
var e=ps.emission;e.enabled=false;
var s=ps.shape;s.enabled=true;s.radiusThickness=0;s.radius=1;
var p=new PS.Particle[16];
var rows=new List<object>();
foreach(var kind in new[]{ParticleSystemShapeType.SingleSidedEdge,ParticleSystemShapeType.Circle,ParticleSystemShapeType.Cone})foreach(var arc in new[]{90,360})foreach(var mode in new[]{ParticleSystemShapeMultiModeValue.Loop,ParticleSystemShapeMultiModeValue.PingPong,ParticleSystemShapeMultiModeValue.BurstSpread}){
    ps.Stop(true,ParticleSystemStopBehavior.StopEmittingAndClear);
    s.shapeType=kind;s.angle=30;s.arc=arc;s.arcMode=mode;s.radiusMode=mode;s.arcSpeed=1;s.radiusSpeed=1;
    ps.Simulate(0,false,true,false);
    ps.Emit(4);ps.GetParticles(p);
    var start=p.Take(4).Select(pt=>F(pt.position)).ToArray();
    var vel=F(p[0].velocity);
    ps.Simulate(.3f,false,false,false);
    ps.Emit(4);ps.GetParticles(p);
    var end=p.Skip(4).Take(4).Select(pt=>F(pt.position)).ToArray();
    rows.Add(new{k=kind.ToString(),mode=mode.ToString(),arc,start,end,vel});
}
var shapes=rows;
var cam=new GameObject("Cam").AddComponent<Camera>();cam.transform.position=Vector3.back*3;
ps.Stop(true,ParticleSystemStopBehavior.StopEmittingAndClear);m.startLifetime=10;m.startSpeed=0;m.startSize=.2f;
s.enabled=false;
var r=ps.GetComponent<ParticleSystemRenderer>();
rows=new List<object>();var mesh=new Mesh();
float[] F(Vector3 a)=>new[]{a.x,a.y,a.z};
try{
    ps.Simulate(0,false,true,false);
    foreach(var x in new[]{new Vector3(.2f,0,.2f),new Vector3(1,0,.1f),new Vector3(.4f,0,.8f)}){
        ps.Emit(new PS.EmitParams{position=x,velocity=Vector3.zero},1);
        ps.Simulate(.05f,false,false,false);
    }
    foreach(ParticleSystemSortMode k in Enum.GetValues(typeof(ParticleSystemSortMode))){
        r.sortMode=k;
        r.BakeMesh(mesh,cam,ParticleSystemBakeMeshOptions.Default);
        rows.Add(new{name=k.ToString(),order=Enumerable.Range(0,3).Select(i=>mesh.vertices[4*i].x).ToArray(),indices=mesh.triangles.Where((a,i)=>i%6==0).ToArray()});
    }
    foreach(var flip in new[]{Vector3.zero,Vector3.right,Vector3.up,Vector3.forward}){
        r.flip=flip;r.BakeMesh(mesh,cam,ParticleSystemBakeMeshOptions.Default);
        rows.Add(new{flip=F(flip),p=F(mesh.vertices[0]),uv=new[]{mesh.uv[0].x,mesh.uv[0].y},indices=mesh.triangles.Take(6).ToArray()});
    }
    ps.Stop(true,ParticleSystemStopBehavior.StopEmittingAndClear);m.startSpeed=1;
    s.enabled=true;s.shapeType=ParticleSystemShapeType.Circle;s.arcMode=ParticleSystemShapeMultiModeValue.BurstSpread;s.radiusThickness=0;s.alignToDirection=true;
    ps.Simulate(0,false,true,false);
    ps.Emit(4);
    ps.GetParticles(p);
    for(int i=0;i<4;i++)rows.Add(new{dir=F(p[i].velocity),angles=F(p[i].rotation3D),axis=F(Quaternion.Euler(p[i].rotation3D)*Vector3.forward)});
    string path=Path.GetFullPath("../Validation/Fixtures/flight/formations.json");
    File.WriteAllText(path,JsonConvert.SerializeObject(new{shapes,draws=rows})+"\n");
    return new{shapes=shapes.Count,draws=rows.Count};
}finally{UnityEngine.Object.DestroyImmediate(mesh);}
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);

}
