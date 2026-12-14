using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using Newtonsoft.Json;
using PolySpecs;
using PolySpecs.Measurements;
using PolySpecs.Editor;
using Object=UnityEngine.Object;

var previous=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||
    Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Use a clean saved scene in SampleLab.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Granite-"+Guid.NewGuid().ToString("N"));
var assets=new List<Object>();
var preview=EditorSceneManager.NewPreviewScene();
try{
    var probe=new GameObject("Probe").AddComponent<GraniteProbe>();
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=new Vector3(0,2,-4);
    cam.transform.LookAt(new Vector3(0,.3f,0));
    var ramp=probe.source=new Mesh{name="Platform"};
    assets.Add(ramp);
    ramp.vertices=new[]{new Vector3(-1,0,-1),new Vector3(-1,0,1),new Vector3(1,0,1),new Vector3(1,0,-1)};
    ramp.uv=new[]{Vector2.zero,Vector2.up,Vector2.one,Vector2.right};
    ramp.triangles=new[]{0,1,2,0,2,3};
    ramp.RecalculateNormals();
    var cube=probe.volume=new Mesh{name="Bumper"};
    assets.Add(cube);
    cube.vertices=new[]{new Vector3(-1,1,-1),new Vector3(-1,1,1),new Vector3(1,1,1),new Vector3(1,1,-1),
        new Vector3(-1,-1,-1),new Vector3(-1,-1,1),new Vector3(1,-1,1),new Vector3(1,-1,-1)}.Select(p=>p*.4f).ToArray();
    cube.triangles=new[]{0,1,2,0,2,3,4,7,6,4,6,5,0,4,5,0,5,1,3,2,6,3,6,7,2,1,5,2,5,6,3,7,4,3,4,0};
    cube.RecalculateNormals();
    var bed=new GameObject("Platform");
    bed.AddComponent<MeshFilter>().sharedMesh=ramp;
    var mat=new Material(Shader.Find("Universal Render Pipeline/Unlit")){color=new Color(.1f,.65f,.32f)};
    assets.Add(mat);bed.AddComponent<MeshRenderer>().sharedMaterial=mat;
    probe.bed=bed.AddComponent<MeshCollider>();probe.bed.sharedMesh=ramp;
    var sphere=new GameObject("Ball");
    sphere.transform.position=new Vector3(.22f,1.6f,-.15f);
    sphere.AddComponent<SphereCollider>().radius=.15f;
    probe.ball=sphere.AddComponent<Rigidbody>();
    probe.ball.sleepThreshold=0;
    Physics.SyncTransforms();
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.granite",includeAudio=false,
        extension=Path.GetFullPath("Inputs/GraniteTrace.js")};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    probe.Begin();
    assets.Add(probe.platform);
    var initial=probe.checks;
    var world=preview.GetPhysicsScene();
    if(!world.IsValid()||world==Physics.defaultPhysicsScene)throw new Exception("Expected a private 3D world");
    foreach(var obj in scene.GetRootGameObjects())SceneManager.MoveGameObjectToScene(obj,preview);
    var samples=new List<float>();
    for(int i=0;i<90;i++){
        probe.Advance();
        world.Simulate(.02f);
        samples.Add(probe.ball.position.y);
    }
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(new{initial,probe.checks,probe.error,samples}));
    File.WriteAllText("Builds/latest-granite.txt",dir);
    return new{dir,report.accepted,report.packageBytes,report.methods,report.issues,initial,probe.checks,probe.error,y=samples.Last()};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    EditorSceneManager.ClosePreviewScene(preview);
    foreach(var obj in assets)if(obj)Object.DestroyImmediate(obj);
}
