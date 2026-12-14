using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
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
var dir=Path.GetFullPath("Builds/Batch-"+Guid.NewGuid().ToString("N"));
var mat=new Material(Shader.Find("Universal Render Pipeline/Unlit")){name="White",color=Color.white,enableInstancing=true};
try{
    var camera=new GameObject("Game").AddComponent<Camera>();
    camera.tag="MainCamera";camera.orthographic=true;camera.orthographicSize=2;
    camera.transform.position=new Vector3(0,0,-5);
    camera.clearFlags=CameraClearFlags.SolidColor;camera.backgroundColor=Color.black;
    camera.gameObject.AddComponent<PolyScreen>().aspectRatio=1.5f;
    var probe=new GameObject("Probe").AddComponent<BatchProbe>();
    probe.paint=mat;probe.panel=camera;
    var model=GameObject.CreatePrimitive(PrimitiveType.Cube);
    model.name="Source";model.transform.position=new Vector3(0,-1,0);model.transform.localScale=Vector3.one*.7f;
    Object.DestroyImmediate(model.GetComponent<BoxCollider>());
    probe.mesh=model.GetComponent<MeshFilter>().sharedMesh;
    probe.model=model.GetComponent<Renderer>();
    probe.model.sharedMaterial=mat;probe.model.enabled=false;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.batch",includeAudio=false,
        extension=Path.GetFullPath("Inputs/BatchTrace.js")};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText("Builds/latest-batch.txt",dir);
    return new{dir,report.accepted,report.packageBytes,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    Object.DestroyImmediate(mat);
}
