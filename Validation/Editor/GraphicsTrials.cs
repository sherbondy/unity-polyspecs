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
Material lit=null;
try{
    GraphicsTrial.Configure(new GameObject("Client").AddComponent<GraphicsTrial>(),
        new GameObject("Viewer").AddComponent<Camera>());
    lit=new Material(Shader.Find("Universal Render Pipeline/Lit"));
    var cube=GameObject.CreatePrimitive(PrimitiveType.Cube);
    cube.GetComponent<Renderer>().sharedMaterial=lit;
    cube.transform.localScale=Vector3.one*8;
    var dir=Path.GetFullPath("Builds/Http-"+Guid.NewGuid().ToString("N"));
    var opts=new PolySpecs.Editor.BuildOptions { apiUsageFrame=-1,packageId="dev.polyspecs.tests.graphicsprofile",
        extension=Path.GetFullPath("Inputs/GraphicsTrace.js") };
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified){File.WriteAllText("Builds/graphicsprofile-failed.json",Newtonsoft.Json.JsonConvert.SerializeObject(report.issues));return new{report.issues};}
    File.WriteAllText("Builds/latest-graphicsprofile.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.issues};
}finally{
    if(lit!=null)UnityEngine.Object.DestroyImmediate(lit);
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
