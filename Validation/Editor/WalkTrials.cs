using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.AI;
using Unity.AI.Navigation;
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
var dir=Path.GetFullPath("Builds/Walk-"+Guid.NewGuid().ToString("N"));
NavMeshData mesh=null;
NavMeshBuildSource Block(float x,float z,float w,float d,int area=0)=>new NavMeshBuildSource{
    shape=NavMeshBuildSourceShape.Box,area=area,
    transform=Matrix4x4.Translate(new Vector3(x,-.05f,z)),size=new Vector3(w,.1f,d)
};
try{
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=new Vector3(0,10,-12);
    cam.transform.LookAt(Vector3.zero);
    var anchor=new GameObject("Ground");
    var floor=anchor.AddComponent<NavMeshSurface>();
    var settings=floor.GetBuildSettings();
    var source=new List<NavMeshBuildSource>{Block(0,0,24,8)};
    mesh=NavMeshBuilder.BuildNavMeshData(settings,source,new Bounds(Vector3.zero,new Vector3(40,16,16)),Vector3.zero,Quaternion.identity);
    if(!mesh)throw new InvalidOperationException("Bake failed");
    mesh.name="Walkway";
    floor.navMeshData=mesh;
    floor.AddData();
    if(!NavMesh.SamplePosition(new Vector3(-3,0,0),out var start,1,-1))throw new InvalidOperationException("No start");
    var probe=new GameObject("Probe").AddComponent<WalkerProbe>();
    var agent=new GameObject("Agent");
    agent.transform.position=start.position;
    agent.transform.rotation=Quaternion.LookRotation(Vector3.right);
    probe.walker=agent.AddComponent<NavMeshAgent>();
    probe.walker.obstacleAvoidanceType=ObstacleAvoidanceType.NoObstacleAvoidance;
    probe.destination=start.position+Vector3.right*6;
    var before=NavMesh.CalculateTriangulation();
    var json=File.ReadAllText("Builds/nav-walk.json");
    var count=before.indices.Length;
    var trace=Path.GetFullPath("Inputs/WalkTrace.js");
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.walk",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    var after=NavMesh.CalculateTriangulation();
    if(!after.vertices.SequenceEqual(before.vertices)||!after.areas.SequenceEqual(before.areas)||!after.indices.SequenceEqual(before.indices))
        throw new InvalidOperationException("Export changed the available navigation data.");
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-walk.txt",dir);
    return new{dir,report.accepted,report.packageBytes,report.methods,report.issues,count};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    if(mesh)Object.DestroyImmediate(mesh);
}
