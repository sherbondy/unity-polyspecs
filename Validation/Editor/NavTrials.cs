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
var dir=Path.GetFullPath("Builds/Navigation-"+Guid.NewGuid().ToString("N"));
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
    var source=new List<NavMeshBuildSource>{Block(-4,0,4,8),Block(4,0,4,8),Block(0,2.8f,4,2),Block(-4,-7,4,3)};
    mesh=NavMeshBuilder.BuildNavMeshData(settings,source,new Bounds(Vector3.zero,new Vector3(32,16,32)),Vector3.zero,Quaternion.identity);
    if(!mesh)throw new InvalidOperationException("Bake failed");
    mesh.name="Two paths";
    floor.navMeshData=mesh;
    floor.AddData();
    var probe=new GameObject("Probe").AddComponent<NavProbe>();
    probe.surface=floor;probe.bake=mesh;
    var before=NavMesh.CalculateTriangulation();
    probe.Measure();
    var json=JsonConvert.SerializeObject(probe.results);
    var count=probe.results.Count;
    probe.results=null;
    var trace=Path.GetFullPath("Builds/nav-proof.js");
    File.WriteAllText(trace,"const navReference="+json+";\n"+File.ReadAllText("Inputs/NavTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.nav",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    var after=NavMesh.CalculateTriangulation();
    if(!after.vertices.SequenceEqual(before.vertices)||!after.areas.SequenceEqual(before.areas)||!after.indices.SequenceEqual(before.indices))
        throw new InvalidOperationException("Export changed the available navigation data.");
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-nav.txt",dir);
    return new{dir,report.accepted,report.packageBytes,report.methods,report.issues,count};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    if(mesh)Object.DestroyImmediate(mesh);
}
