using System;
using System.IO;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||
    Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path)||SceneManager.sceneCount!=1)
    throw new Exception("Use the clean SampleLab project.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
Material ink=null;
try{
    new GameObject("Viewer").AddComponent<Camera>().tag="MainCamera";
    var trial=new GameObject("Client").AddComponent<SurfaceTrial>();
    ink=new Material(Shader.Find("Universal Render Pipeline/Unlit")){name="Tile",color=Color.red};
    var model=GameObject.CreatePrimitive(PrimitiveType.Cube);
    model.name="Template";
    model.GetComponent<Renderer>().enabled=false;
    model.GetComponent<Renderer>().sharedMaterial=ink;
    trial.tile=model.GetComponent<MeshFilter>().sharedMesh;
    trial.ink=ink;
    var dir=Path.GetFullPath("Builds/Http-"+Guid.NewGuid().ToString("N"));
    var opts=new PolySpecs.Editor.BuildOptions { apiUsageFrame=-1,packageId="dev.polyspecs.tests.surface",
        extension=Path.GetFullPath("Inputs/RenderSurfacesTrace.js") };
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified){File.WriteAllText("Builds/surface-failed.json",Newtonsoft.Json.JsonConvert.SerializeObject(report.issues));return new{report.issues};}
    File.WriteAllText("Builds/latest-surface.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.issues};
}finally{
    if(ink!=null)UnityEngine.Object.DestroyImmediate(ink);
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
