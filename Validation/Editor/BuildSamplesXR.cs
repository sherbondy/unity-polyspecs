// Isolated Unity sample installation. Leave authored assets untouched.
// Optional Builds/xr-selection.txt contains one or more space-separated keys.
// A '+' suffix includes a local, simulator-only input trace from AgentScripts.
using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using BuildOptions=PolySpecs.Editor.BuildOptions;

if(Application.isPlaying||SceneManager.sceneCount!=1||SceneManager.GetActiveScene().isDirty||
   EditorApplication.isCompiling||EditorUtility.scriptCompilationFailed||VfxBaker.Busy)
    throw new InvalidOperationException("Use a single clean scene in an isolated project in Edit Mode.");
var scenes=new Dictionary<string,string>{
    {"start","XR Interaction Toolkit/3.7.0/Starter Assets/DemoScene"},
    {"ui","XR Interaction Toolkit/3.7.0/World Space UI/DemoScene"},
    {"keys","XR Interaction Toolkit/3.7.0/Spatial Keyboard/KeyboardDemo"},
    {"hands","XR Interaction Toolkit/3.7.0/Hands Interaction Demo/HandsDemoScene"},
    {"visualizer","XR Hands/1.10.0/HandVisualizer/HandVisualizer"},
    {"gestures","XR Hands/1.10.0/Gestures/HandGestures"}
};
const string optionsFile="Builds/xr-selection.txt";
var keys=File.Exists(optionsFile)?File.ReadAllText(optionsFile).Trim().Split(' '):scenes.Keys.ToArray();
var original=SceneManager.GetActiveScene().path;
var results=new List<object>();
Directory.CreateDirectory("Builds");
try{
    foreach(var token in keys){
        var trace=token.EndsWith("+",StringComparison.Ordinal);
        var key=trace?token.Substring(0,token.Length-1):token;
        var path="Assets/Samples/"+scenes[key]+".unity";
        if(!File.Exists(path))throw new FileNotFoundException(path);
        EditorSceneManager.OpenScene(path,OpenSceneMode.Single);
        var dir=Path.GetFullPath("Builds/XR-"+token+"-"+Guid.NewGuid().ToString("N"));
        var options=new BuildOptions{includeAudio=false,textureLimit=2048,packageId="dev.polyspecs.trial."+key};
        if(trace)options.extension=Path.GetFullPath("AgentScripts/Trace-"+key+".js");
        var r=LensBuild.Build(dir,options);
        File.WriteAllText("Builds/latest-xr-"+token+".txt",dir);
        results.Add(new{key,r.accepted,r.signatureVerified,r.packageBytes,r.textureLimit,r.objects,r.triangles,r.meshes,r.methods,
            errors=r.issues.Where(i=>i.severity=="error").Select(i=>i.code+" "+i.message).Distinct().Take(6).ToArray()});
    }
    return results;
}finally{
    if(!string.IsNullOrEmpty(original))EditorSceneManager.OpenScene(original,OpenSceneMode.Single);
    else EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
}
