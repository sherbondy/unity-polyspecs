using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.AI;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using Newtonsoft.Json;
using PolySpecs.Measurements;
using PolySpecs.Editor;
using Object=UnityEngine.Object;

var previous=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||
    Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path)||NavMesh.CalculateTriangulation().indices.Length!=0)
    throw new InvalidOperationException("Use a clean saved scene in SampleLab without other navigation data.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Ridge-"+Guid.NewGuid().ToString("N"));
var terrain=new TerrainData{name="Ridge",heightmapResolution=65,size=new Vector3(16,2,16)};
var results=new List<NavMeshData>();
try{
    var cam=new GameObject("Main").AddComponent<Camera>();cam.tag="MainCamera";
    cam.transform.position=new Vector3(0,6,-9);cam.transform.LookAt(Vector3.zero);
    var root=Terrain.CreateTerrainGameObject(terrain);
    root.layer=28;
    root.transform.position=new Vector3(-8,0,-8);
    root.name="Ground";
    var h=new float[65,65];
    for(int j=0;j<65;j++)for(int i=0;i<65;i++)
        h[j,i]=i>=26&&i<38&&j>=26&&j<38?.8f:.25f;
    terrain.SetHeights(0,0,h);
    var p=new GameObject("Probe").AddComponent<RidgeProbe>();
    p.ground=root.GetComponent<Terrain>();p.ground.allowAutoConnect=false;
    var ball=new GameObject("Ball");
    ball.transform.position=new Vector3(.2f,4.5f,.15f);
    ball.AddComponent<SphereCollider>().radius=.15f;
    p.ball=ball.AddComponent<Rigidbody>();
    p.ball.sleepThreshold=0;
    Physics.SyncTransforms();
    p.Begin();results.Add(p.route);
    p.Sculpt();results.Add(p.route);
    var record=p.observations.ToArray();
    p.phase=0;p.route=null;p.ready=false;p.initial=0;p.observations=null;
    terrain.SetHeights(0,0,h);
    Physics.SyncTransforms();
    var json=JsonConvert.SerializeObject(record);
    var trace=Path.GetFullPath("Builds/ridge-proof.js");
    File.WriteAllText(trace,"const ridgeReference="+json+";\n"+File.ReadAllText("Inputs/RidgeTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.ridge",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,count=record.Length,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-ridge.txt",dir);
    return new{dir,report.accepted,report.packageBytes,report.methods,count=record.Length,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    foreach(var nav in results)if(nav)Object.DestroyImmediate(nav);
    Object.DestroyImmediate(terrain);
}
