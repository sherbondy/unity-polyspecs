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
var left=TextureTrial.Source("A");var right=TextureTrial.Source("B");
Material Show(string name,Texture image,float x)
{
    var surface=GameObject.CreatePrimitive(PrimitiveType.Quad);
    surface.name=name;
    surface.transform.position=new Vector3(x,0,2);
    var material=new Material(Shader.Find("Unlit/Texture")){mainTexture=image};
    surface.GetComponent<Renderer>().sharedMaterial=material;
    return material;
}
Material first=null,second=null;
try{
    first=Show("A",left,-.55f);
    second=Show("B",right,.55f);
    new GameObject("Viewer").AddComponent<Camera>().tag="MainCamera";
    var client=new GameObject("Client");
    var t=client.AddComponent<TextureTrial>();t.left=left;t.right=right;
    var dir=Path.GetFullPath("Builds/Http-"+Guid.NewGuid().ToString("N"));
    var opts=new PolySpecs.Editor.BuildOptions { apiUsageFrame=-1,packageId="dev.polyspecs.tests.texels",
        extension=Path.GetFullPath("Inputs/TextureTrace.js") };
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified){File.WriteAllText("Builds/texels-failed.json",Newtonsoft.Json.JsonConvert.SerializeObject(report.issues));return new{report.issues};}
    File.WriteAllText("Builds/latest-texels.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.issues};
}finally{
    if(first)UnityEngine.Object.DestroyImmediate(first);
    if(second)UnityEngine.Object.DestroyImmediate(second);
    UnityEngine.Object.DestroyImmediate(left);UnityEngine.Object.DestroyImmediate(right);
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
