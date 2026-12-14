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
var dir=Path.GetFullPath("Builds/Sources-"+Guid.NewGuid().ToString("N"));
NavMeshData mesh=null;
try{
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=new Vector3(0,10,-12);
    cam.transform.LookAt(Vector3.zero);
    var stage=new GameObject("Paths");
    var surface=stage.AddComponent<NavMeshSurface>();
    surface.collectObjects=CollectObjects.Children;
    surface.layerMask=1;
    surface.overrideVoxelSize=true;surface.voxelSize=.1f;
    var group=new GameObject("Orchard");
    group.transform.SetParent(stage.transform,false);
    GameObject Piece(string title,float x,float z,float width,float depth)
    {
        var block=GameObject.CreatePrimitive(PrimitiveType.Cube);block.name=title;
        block.transform.SetParent(group.transform,false);
        block.transform.localPosition=new Vector3(x,-.05f,z);
        block.transform.localScale=new Vector3(width,.1f,depth);
        return block;
    }
    Piece("West",-4,0,4,8);Piece("East",4,0,4,8);
    var bridge=Piece("Bridge",0,2.8f,4,2).AddComponent<NavMeshModifier>();
    bridge.overrideArea=true;bridge.area=2;
    Piece("Masked",0,-2.5f,4,2).layer=2;
    Piece("Sibling",0,-6,5,3).transform.SetParent(null,true);
    Piece("Blocked",0,7,5,3).AddComponent<NavMeshObstacle>();
    var patch=new GameObject("Patch");
    patch.transform.SetParent(stage.transform,false);
    patch.transform.localPosition=new Vector3(-4.5f,0,0);
    var volume=patch.AddComponent<NavMeshModifierVolume>();
    volume.size=new Vector3(2,2,2);volume.center=Vector3.right*.5f;volume.area=3;
    var shapes=new GameObject("Shapes").transform;
    int next=-1;
    foreach(var kind in new[]{PrimitiveType.Cube,PrimitiveType.Capsule,PrimitiveType.Sphere}){
        var shape=GameObject.CreatePrimitive(kind);
        shape.transform.SetParent(shapes,false);
        shape.transform.localPosition=new Vector3(7*next++,1,18);
        shape.transform.localScale=new Vector3(2,3,4);
        shape.layer=2;
        if(kind==PrimitiveType.Cube)shape.GetComponent<BoxCollider>().center=Vector3.one*.5f;
        if(kind==PrimitiveType.Capsule)shape.GetComponent<CapsuleCollider>().direction=2;
    }
    Physics.SyncTransforms();
    var test=new GameObject("Probe");
    SourcesProbe NewProbe()
    {
        var p=test.AddComponent<SourcesProbe>();
        p.bridge=bridge;p.surface=surface;p.shapes=shapes;p.cost=volume;
        return p;
    }
    var probe=NewProbe();
    probe.Measure();mesh=surface.navMeshData;
    if(!mesh)throw new InvalidOperationException("Unity surface bake failed");
    surface.BuildNavMesh();
    try{probe.Finish();}
    finally{
        surface.RemoveData();
        if(surface.navMeshData&&surface.navMeshData!=mesh)Object.DestroyImmediate(surface.navMeshData);
        surface.navMeshData=null;
    }
    surface.useGeometry=NavMeshCollectGeometry.RenderMeshes;
    bridge.ignoreFromBuild=false;volume.area=3;
    var json=JsonConvert.SerializeObject(probe.values);
    var count=probe.values.Count;
    Object.DestroyImmediate(probe);
    NewProbe();
    var trace=Path.GetFullPath("Builds/sources-proof.js");
    File.WriteAllText(trace,"const bakeReference="+json+";\n"+File.ReadAllText("Inputs/SourcesTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.sources",includeAudio=false,extension=trace};
    opts.native=false;
    var disabled=LensBuild.Analyze(opts);
    if(!disabled.Failed||!disabled.issues.Any(i=>i.code=="PS177"))
        return new{dir,disabled=disabled.issues,error="Expected the runtime module check"};
    opts.native=true;
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-sources.txt",dir);
    var verified=LensBuild.Inspect(Path.Combine(dir,"PolySpecs.spk"),opts);
    return new{dir,report.accepted,report.packageBytes,report.nativeBytes,report.methods,report.issues,count,inspected=verified.accepted};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    if(mesh)Object.DestroyImmediate(mesh);
}
