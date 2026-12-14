using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using Newtonsoft.Json.Linq;
using PolySpecs.Measurements;
using UnityEditor;
using PolySpecs.Editor;

var previous=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||
    Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Use a clean saved scene in SampleLab.");
var reference=JArray.Parse(File.ReadAllText("Builds/sockets-proof.json"));
if(reference.Count!=10||reference.Any(row=>row["values"].Count()!=26))
    throw new InvalidOperationException("Run SocketChecks in Play Mode first.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Sockets-"+Guid.NewGuid().ToString("N"));
var path=File.ReadAllText("Builds/sockets-prefab.txt");
if(!path.StartsWith("Assets/PolySpecsSockets-")||!path.EndsWith("/Sockets.prefab"))throw new InvalidOperationException("Check the fixture path.");
try{
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";
    var asset=AssetDatabase.LoadAssetAtPath<GameObject>(path);
    if(!asset||!PrefabUtility.InstantiatePrefab(asset,scene))throw new InvalidOperationException("Run SocketFixture first.");
    // The comparison data is just numeric inputs and Unity observations.
    var trace=Path.GetFullPath("Builds/socket-trace.js");
    File.WriteAllText(trace,"const socketsReference="+reference.ToString(Newtonsoft.Json.Formatting.None)+";\n"+
        File.ReadAllText("Inputs/SocketsTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.sockets",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText("Builds/latest-sockets.txt",dir);
    return new{dir,report.accepted,report.packageBytes,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
