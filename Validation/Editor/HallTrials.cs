using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using UnityEditor.Build.Reporting;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||SceneManager.sceneCount!=1||
    !Application.dataPath.EndsWith("/.work/Unity67/Hall/Assets",StringComparison.Ordinal)||
    EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use the isolated Hall project in batch mode.");
var path=previous.path;
const string assets="Assets/HallTests";
var root=Path.GetFullPath("Builds/Hall-"+Guid.NewGuid().ToString("N"));
if(Directory.Exists(root)||Directory.Exists(assets))throw new InvalidOperationException("Choose a fresh output.");
var requested=new[]{
    "daylight","folio","inversion","luma","occlusion","piers","plates",
    "reframe","signal","soundstage","stash","swatch","theatre"
};
var clients=typeof(HallTrial).Assembly.GetTypes()
    .Where(t=>!t.IsAbstract&&typeof(HallTrial).IsAssignableFrom(t)&&t.Name.EndsWith("Trial",StringComparison.Ordinal))
    .Where(t=>requested.Contains(t.Name.Substring(0,t.Name.Length-5).ToLowerInvariant()))
    .OrderBy(t=>t.Name,StringComparer.Ordinal).ToArray();
var labels=clients.Select(t=>t.Name.Substring(0,t.Name.Length-5).ToLowerInvariant()).ToArray();
if(!labels.OrderBy(s=>s,StringComparer.Ordinal).SequenceEqual(requested))
    throw new InvalidOperationException("Incomplete trial set.");
Directory.CreateDirectory(root);
if(String.IsNullOrEmpty(AssetDatabase.CreateFolder("Assets","HallTests")))
    throw new InvalidOperationException("Cannot create generated assets.");
var scenes=labels.Select(label=>assets+"/"+label+".unity").ToArray();
var receipts=new List<object>();
try{
    for(int index=0;index<labels.Length;index++){
        string label=labels[index],source=scenes[index];
        var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
        var camera=new GameObject("Main Camera").AddComponent<Camera>();
        camera.tag="MainCamera";camera.orthographic=true;camera.orthographicSize=4;
        camera.transform.position=new Vector3(0,0,-10);
        var trial=(HallTrial)new GameObject("Client").AddComponent(clients[index]);
        AssetDatabase.CreateFolder(assets,label);
        trial.Prepare(assets+"/"+label,camera);
        if(!EditorSceneManager.SaveScene(scene,source))throw new InvalidOperationException("Cannot save "+label);
        var dir=Path.Combine(root,label);
        var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
            mode=PolySpecs.Editor.BuildMode.Standalone,gameView=true,packageId="dev.polyspecs.tests."+label,
            extension=Path.GetFullPath("Inputs/HallTrace.js"),apiUsageFrame=-1
        });
        File.WriteAllText(Path.Combine(dir,"analysis.json"),Newtonsoft.Json.JsonConvert.SerializeObject(report));
        if(!report.accepted||!report.signatureVerified||report.packageBytes>25000000)
            throw new InvalidOperationException(label+" failed export. See "+dir+"/analysis.json");
        receipts.Add(new{label,report.packageBytes,report.methods,report.sha256});
    }
    // Launch a single case from an empty scene. A camera here would
    // initialize the render pipeline before the trial can observe it.
    var empty=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    var bootstrap=assets+"/Start.unity";
    if(!EditorSceneManager.SaveScene(empty,bootstrap))throw new InvalidOperationException("Cannot save launcher.");
    scenes=new[]{bootstrap}.Concat(scenes).ToArray();
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=scenes,locationPathName=root+"/Hall.app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[]{"POLYSPECS_HALL_PLAYER"},options=BuildOptions.StrictMode
    });
    if(result.summary.result!=BuildResult.Succeeded||result.summary.totalErrors!=0)
        throw new InvalidOperationException("Unity reference build failed "+result.summary.result);
    return new{dir=root,receipts};
}finally{
    HallTrial.RestoreRenderer();
    if(string.IsNullOrEmpty(path))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    else EditorSceneManager.OpenScene(path,OpenSceneMode.Single);
    if(!AssetDatabase.DeleteAsset(assets))throw new InvalidOperationException("Failed to remove generated test assets.");
}
