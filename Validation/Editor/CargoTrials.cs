// Run with CargoTrial.cs under Assets and CargoTrace.js in AgentScripts.
using System;
using System.IO;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using UnityEditor;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using BuildOptions = PolySpecs.Editor.BuildOptions;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path)||
    SceneManager.sceneCount!=1||EditorUtility.scriptCompilationFailed)
    throw new InvalidOperationException("Use a clean batch project with one saved scene.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var path=Path.GetFullPath("Builds/Cargo-"+Guid.NewGuid().ToString("N"));
var asset="Assets/CargoCheck-"+Guid.NewGuid().ToString("N")+".unity";
try
{
    var camera=new GameObject("Viewer").AddComponent<Camera>();
    camera.tag="MainCamera";
    var sample=new GameObject("Cargo").AddComponent<CargoTrial>();
    var anchor=new GameObject("Dock").transform;
    anchor.SetParent(sample.transform,false);
    sample.links[7]=anchor;
    sample.rack.slots["Blue"]=8;
    sample.stock["Brick"]=9;
    sample.stock["Salt"]=3;
    sample.labels["North"]=new Dictionary<int,string>{{3,"Quay"}};
    sample.labels["north"]=new Dictionary<int,string>{{3,"Lock"}};
    sample.routes[new CargoTrial.Cell{row=3,column=2}]=new List<int>{5,7};
    sample.routes[new CargoTrial.Cell{row=3,column=5}]=new List<int>{13};
    sample.tolls[1]=7;
    sample.tolls[2]=8;
    sample.scratch["ignored"]=61;
    if(!EditorSceneManager.SaveScene(scene,asset))throw new InvalidOperationException("Could not save test scene.");
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    scene=EditorSceneManager.OpenScene(asset,OpenSceneMode.Additive);
    SceneManager.SetActiveScene(scene);
    sample=scene.GetRootGameObjects().Single(t=>t.name=="Cargo").GetComponent<CargoTrial>();
    if(sample.stock.Count!=2||sample.scratch.Count!=0)throw new InvalidOperationException("Test scene reload failed");
    var settings=new BuildOptions{packageId="dev.polyspecs.tests.cargo",includeBuildScenes=false,includeAudio=false,apiUsageFrame=15,
        extension=Path.GetFullPath("AgentScripts/CargoTrace.js")};
    var r=LensBuild.Build(path,settings);
    if(!r.accepted||!r.signatureVerified)
        return new{error="Lens",issues=r.issues.Where(i=>i.severity=="error").Select(i=>i.message).Take(9).ToArray()};
    typeof(CargoTrial).GetMethod("Start",BindingFlags.Instance|BindingFlags.NonPublic).Invoke(sample,null);
    if(!sample.finished||sample.checks!=22)throw new InvalidOperationException("Editor test incomplete");
    var reference=new{unity=Application.unityVersion,sample.checks,values=sample.values.Take(sample.count).ToArray()};
    File.WriteAllText(Path.Combine(path,"reference.json"),Newtonsoft.Json.JsonConvert.SerializeObject(reference));
    File.WriteAllText("Builds/latest-cargo.txt",path);
    return new{path,r.methods,r.packageBytes,r.signatureVerified};
}
finally
{
    SceneManager.SetActiveScene(previous);
    if(scene.IsValid()&&scene.isLoaded)EditorSceneManager.CloseScene(scene,true);
    if(AssetDatabase.LoadAssetAtPath<SceneAsset>(asset))AssetDatabase.DeleteAsset(asset);
}
