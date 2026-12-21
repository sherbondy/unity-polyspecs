using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEditor.Build.Reporting;

// Run as an Editor script in an isolated clone. No changes to build settings,
// scene files, control code, sample input bindings or project timing.
var previous=SceneManager.GetActiveScene();
string original=previous.path;
bool patterns=Application.dataPath.EndsWith("/.work/Unity67/Patterns/Assets",StringComparison.Ordinal);
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||SceneManager.sceneCount!=1||
    (!patterns&&!Application.dataPath.EndsWith("/.work/Unity67/Tiles/Assets",StringComparison.Ordinal))||
    EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a private 6.7 comparison project in batch mode.");
var root=Path.GetFullPath("Builds/Examples-"+Guid.NewGuid().ToString("N"));
if(Directory.Exists(root))throw new InvalidOperationException("Choose a fresh output.");
var labels=patterns?new[]{"patterns"}:new[]{"bricktiles","tilepalette","digtiles","cascade"};
var scenes=patterns?
    EditorBuildSettings.scenes.Where(entry=>entry.enabled).Select(entry=>entry.path).ToArray():
    new[]{
        "Assets/Tilemap/Brick/Brick.unity",
        "Assets/Tilemap/PaletteSwap/PaletteSwap.unity",
        "Assets/Tilemap/Destructible/Destructible.unity",
        "Assets/Tilemap/Tiles/Animated Tile/Animated Tile.unity"
    };
if((patterns&&(scenes.Length!=32||scenes[0]!="Assets/UnityTechnologies/Scenes/Boot.unity"))||
    scenes.Any(p=>!File.Exists(p))||scenes.Distinct().Count()!=scenes.Length)
    throw new InvalidOperationException("Unexpected example scene set.");
Directory.CreateDirectory(root);
File.WriteAllLines(Path.Combine(root,"scenes.txt"),scenes);
var results=new List<object>();
try{
    for(int i=0;i<labels.Length;i++){
        var scene=EditorSceneManager.OpenScene(scenes[i],OpenSceneMode.Single);
        if(!scene.isLoaded||scene.path!=scenes[i]||scene.isDirty||
            scene.GetRootGameObjects().SelectMany(o=>o.GetComponentsInChildren<Transform>(true))
                .Any(t=>GameObjectUtility.GetMonoBehavioursWithMissingScriptCount(t.gameObject)>0))
            throw new InvalidOperationException("Check scripts and scene load for "+scenes[i]);
        var label=labels[i];
        string driver=patterns?"PatternRoute.js":label=="cascade"?"TileClockTrace.js":"TileReplay.js";
        var report=PolySpecs.Editor.LensBuild.Build(Path.Combine(root,label),new PolySpecs.Editor.BuildOptions{
            mode=PolySpecs.Editor.BuildMode.Standalone,gameView=true,includeBuildScenes=patterns,
            extension=Path.GetFullPath("Inputs/"+driver),apiUsageFrame=-1,
            packageId="dev.polyspecs.tests."+label
        });
        if(!report.accepted||!report.signatureVerified||report.packageBytes>25000000)
            throw new InvalidOperationException("Failed "+label+" at "+root);
        results.Add(new{label,report.packageBytes,report.methods,report.sha256});
    }
    // The waterfall needs real render callbacks. Keep the batch game control
    // and the windowed animation control independent of each other's clocks.
    foreach(var name in patterns?new[]{"Control"}:new[]{"Control","Clock"}){
        var build=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
            scenes=patterns?scenes:name=="Clock"?scenes.Skip(3).ToArray():scenes.Take(3).ToArray(),
            locationPathName=Path.Combine(root,name+".app"),target=BuildTarget.StandaloneOSX,
            extraScriptingDefines=new[]{"POLYSPECS_EXAMPLE_PLAYER"},options=BuildOptions.StrictMode
        });
        if(build.summary.result!=BuildResult.Succeeded||build.summary.totalErrors!=0)
            throw new InvalidOperationException("Unity player failed "+name);
    }
    return new{dir=root,results};
}finally{
    if(string.IsNullOrEmpty(original))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    else EditorSceneManager.OpenScene(original,OpenSceneMode.Single);
}
