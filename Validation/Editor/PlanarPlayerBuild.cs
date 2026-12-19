// Unity Pipeline, batch only. Build a private standalone reference from
// the same 54 physical scenes used by the Editor comparison.
using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEditor.Build.Reporting;
using Newtonsoft.Json.Linq;
using Newtonsoft.Json;

const string script="Assets/PlanarPlayerCapture.cs";
var project=Directory.GetParent(Application.dataPath).FullName.Replace('\\','/');
var previous=SceneManager.GetActiveScene();
var pinFile="../../../Validation/projects.lock.json";
if(!Application.isBatchMode||Application.isPlaying||SceneManager.sceneCount!=1||previous.isDirty||
    !project.EndsWith("/.work/Unity67/Mechanisms")||
    EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX||
    !File.Exists(script)||Directory.GetFiles("Assets","*.cs",SearchOption.AllDirectories).Length!=1||
    File.ReadAllText("AgentScripts/source-pin.txt")!=(string)JObject.Parse(File.ReadAllText(pinFile))["Unity-Technologies/PhysicsExamples2D"])
    throw new InvalidOperationException("Expected the closed data-only project and capture component");
var src=File.ReadAllText("Builds/latest-trials.txt").Trim();
if(!src.StartsWith(project+"/Builds/Trials-"))throw new Exception("Check private motion reference");
var summary=JArray.Parse(File.ReadAllText(src+"/trials.json"));
var names=summary.Where(v=>(string)v["status"]=="compared"&&(int)v["dynamic"]>0)
    .Select(v=>(string)v["name"]).OrderBy(n=>n,StringComparer.Ordinal).ToArray();
if(names.Length!=54||names.Distinct().Count()!=54)throw new InvalidDataException("Expected all 54 dynamic scenes");
var lookup=Directory.GetFiles("Assets/Bench/Scenes","*.unity",SearchOption.AllDirectories)
    .ToDictionary(path=>Path.GetFileNameWithoutExtension(path),path=>path,StringComparer.Ordinal);
if(lookup.Count!=94||names.Except(lookup.Keys).Any())throw new InvalidDataException("Check physics scenes");
var key=Guid.NewGuid().ToString("N");
var boot="Assets/Comparison-"+key+".unity";
var dest=Path.GetFullPath("Builds/PlayerOrder-"+key);
if(File.Exists(boot)||Directory.Exists(dest))throw new IOException();
if(string.IsNullOrEmpty(previous.path))
    previous=EditorSceneManager.OpenScene(lookup[names[0]],OpenSceneMode.Single);
if(previous.isDirty||!previous.isLoaded)throw new IOException("Expected a clean saved scene");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
try{
    SceneManager.SetActiveScene(scene);
    var capture=new GameObject("Physical reference").AddComponent<PlanarPlayerCapture>();
    capture.scenes=names;
    capture.repetitions=5;
    if(!EditorSceneManager.SaveScene(scene,boot))throw new IOException("Cannot save test bootstrap");
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    Directory.CreateDirectory(dest);
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=new[]{boot}.Concat(names.Select(k=>lookup[k])).ToArray(),
        locationPathName=dest+"/Order.app",target=BuildTarget.StandaloneOSX,options=BuildOptions.StrictMode
    });
    if(result.summary.result!=BuildResult.Succeeded||result.summary.totalErrors!=0)
        throw new InvalidOperationException("Build failed "+result.summary.result);
    File.WriteAllText(dest+"/inputs.json",JsonConvert.SerializeObject(new {src,names,unity=Application.unityVersion}));
    File.WriteAllText("Builds/selected-order.txt",dest);
    return new{dest,result.summary.totalSize,result.summary.totalErrors,result.summary.totalWarnings};
}finally{
    if(scene.isLoaded)EditorSceneManager.CloseScene(scene,true);
    if(File.Exists(boot))AssetDatabase.DeleteAsset(boot);
}
