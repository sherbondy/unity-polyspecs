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
var dir=Path.GetFullPath("Builds/Crossing-"+Guid.NewGuid().ToString("N"));
NavMeshData mesh=null;

try{
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=new Vector3(0,10,-12);
    cam.transform.LookAt(Vector3.zero);
    CrossingSetup.Create(new GameObject("Pass and carve"),out mesh);
    var original=NavMesh.CalculateTriangulation();
    var json=File.ReadAllText("Builds/nav-crossing.json");

    var trace=Path.GetFullPath("Inputs/CrossingTrace.js");
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.crossing",includeAudio=false,extension=trace};
    // The first registration can also apply pending obstacle carving.
    // It must succeed. A second export must retain the settled geometry.
    var first=LensBuild.Analyze(opts);
    if(first.Failed)return new{dir,first.Failed,first.issues};
    var before=NavMesh.CalculateTriangulation();
    var report=LensBuild.Build(dir,opts);
    var after=NavMesh.CalculateTriangulation();
    if(!after.vertices.SequenceEqual(before.vertices)||!after.areas.SequenceEqual(before.areas)||!after.indices.SequenceEqual(before.indices))
        throw new InvalidOperationException("Export changed settled navigation data.");
    var count=new[]{original.indices.Length,before.indices.Length,after.indices.Length};
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-crossing.txt",dir);
    return new{dir,report.accepted,report.packageBytes,report.methods,report.issues,count};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    if(mesh)Object.DestroyImmediate(mesh);
}
