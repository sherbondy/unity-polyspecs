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
var dir=Path.GetFullPath("Builds/Bake-"+Guid.NewGuid().ToString("N"));
NavMeshData mesh=null,clipped=null;
try{
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=new Vector3(0,10,-12);
    cam.transform.LookAt(Vector3.zero);
    var stage=new GameObject("Paths");
    Transform Piece(string title,float x,float z,float width,float depth)
    {
        var block=new GameObject(title);
        block.transform.SetParent(stage.transform,false);
        block.transform.localPosition=new Vector3(x,-.05f,z);
        block.transform.localScale=new Vector3(width,.1f,depth);
        block.AddComponent<BoxCollider>();
        return block.transform;
    }
    Piece("West",-4,0,4,8);Piece("East",4,0,4,8);
    var bridge=Piece("Bridge",0,2.8f,4,2);
    Physics.SyncTransforms();
    var probe=new GameObject("Probe").AddComponent<BakeProbe>();
    probe.bridge=bridge;probe.sourceRoot=stage.transform;
    probe.Measure();mesh=probe.Bake;clipped=probe.clipped;
    probe.FinishInEditor();
    var json=JsonConvert.SerializeObject(probe.values);
    var count=probe.values.Count;
    Object.DestroyImmediate(probe);
    probe=GameObject.Find("Probe").AddComponent<BakeProbe>();
    probe.bridge=bridge;probe.sourceRoot=stage.transform;
    var trace=Path.GetFullPath("Builds/bake-proof.js");
    File.WriteAllText(trace,"const bakeReference="+json+";\n"+File.ReadAllText("Inputs/BakeTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.bake",includeAudio=false,extension=trace};
    opts.native=false;
    var disabled=LensBuild.Analyze(opts);
    if(!disabled.Failed||!disabled.issues.Any(i=>i.code=="PS177"))
        return new{dir,disabled=disabled.issues,error="Expected the runtime module check"};
    opts.native=true;
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-bake.txt",dir);
    var verified=LensBuild.Inspect(Path.Combine(dir,"PolySpecs.spk"),opts);
    return new{dir,report.accepted,report.packageBytes,report.nativeBytes,report.methods,report.issues,count,inspected=verified.accepted};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    if(mesh)Object.DestroyImmediate(mesh);
    if(clipped)Object.DestroyImmediate(clipped);
}
