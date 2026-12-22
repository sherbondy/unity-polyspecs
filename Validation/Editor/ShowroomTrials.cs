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
// The built-in image stack needs its own standalone player. Select
// the suite from the active pipeline so all runs use this same exporter.
var pipeline=UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline;
if(pipeline&&AssetDatabase.GetAssetPath(pipeline)!="Assets/RenderProfile/Game.asset")
    throw new InvalidOperationException("Use the isolated render profile.");
var requested=pipeline?new[]{
    "badges","beacon","billboard","caption","carddrag","cargolist",
    "counterplay","cursor","dashboard","directpad","dyes","emotes",
    "faders","flux","insignia","interlock","loadout","mappedpad",
    "menupointer","meters","packets","placard","playerpad","properties",
    "reach","readpad","reassign","resets","shutters","skyburst",
    "tactile","teamlist","tempo","theme","wayfinding"
}:new[]{"afterglow"};
var clients=typeof(HallTrial).Assembly.GetTypes()
    .Where(t=>!t.IsAbstract&&typeof(HallTrial).IsAssignableFrom(t)&&t.Name.EndsWith("Trial",StringComparison.Ordinal))
    .Where(t=>requested.Contains(t.Name.Substring(0,t.Name.Length-5).ToLowerInvariant()))
    .OrderBy(t=>t.Name,StringComparer.Ordinal).ToArray();
var labels=clients.Select(t=>t.Name.Substring(0,t.Name.Length-5).ToLowerInvariant()).ToArray();
if(!labels.OrderBy(s=>s,StringComparer.Ordinal).SequenceEqual(requested))
    throw new InvalidOperationException("Incomplete trial set.");
var files=Newtonsoft.Json.JsonConvert.DeserializeObject<Dictionary<string,string>>(File.ReadAllText("Inputs/showroom-inputs.json"));
void VerifyInputs(){
    using var hash=System.Security.Cryptography.SHA256.Create();
    foreach(var item in files){
        string hex=BitConverter.ToString(hash.ComputeHash(File.ReadAllBytes(item.Key))).Replace("-","").ToLowerInvariant();
        if(hex!=item.Value)throw new InvalidOperationException("Sample input changed: "+item.Key);
    }
}
VerifyInputs();
Directory.CreateDirectory(root);
if(String.IsNullOrEmpty(AssetDatabase.CreateFolder("Assets","HallTests")))
    throw new InvalidOperationException("Cannot create generated assets.");
var scenes=labels.Select(label=>assets+"/"+label+".unity").ToArray();
var receipts=new List<object>();
try{
    for(int index=0;index<labels.Length;index++){
        string label=labels[index],source=scenes[index];
        var original=new Dictionary<string,string>{
        {"readpad","Assets/Samples/SimpleDemo/SimpleDemo_UsingState.unity"},
        {"directpad","Assets/Samples/SimpleDemo/SimpleDemo_UsingActions.unity"},
        {"mappedpad","Assets/Samples/SimpleDemo/SimpleDemo_UsingActionAsset.unity"},
        {"playerpad","Assets/Samples/SimpleDemo/SimpleDemo_UsingPlayerInput.unity"},
        {"reach","Assets/Samples/InGameHints/InGameHintsSampleScene.unity"},
        {"menupointer","Assets/Samples/GamepadMouseCursor/GamepadMouseCursorSample.unity"}
        };
        bool imported=original.TryGetValue(label,out string from);
        var scene=imported?EditorSceneManager.OpenScene(from,OpenSceneMode.Single):
            EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
        Camera camera;
        if(imported){
            camera=Camera.main;
            if(!camera)throw new InvalidOperationException("No player camera in "+from);
        }else{
            camera=new GameObject("Main Camera").AddComponent<Camera>();
            camera.tag="MainCamera";camera.orthographic=true;camera.orthographicSize=4;
            camera.transform.position=new Vector3(0,0,-10);
        }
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
    VerifyInputs();
    return new{dir=root,receipts};
}finally{
    HallTrial.RestoreRenderer();
    if(string.IsNullOrEmpty(path))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    else EditorSceneManager.OpenScene(path,OpenSceneMode.Single);
    if(!AssetDatabase.DeleteAsset(assets))throw new InvalidOperationException("Failed to remove generated test assets.");
}
