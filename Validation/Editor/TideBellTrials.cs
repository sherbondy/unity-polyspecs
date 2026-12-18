using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using PolySpecs.Arcade.TideBell;
using System.Linq;
using System.Collections.Generic;
using System.IO;
using System;
using BuildOptions=PolySpecs.Editor.BuildOptions;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||SceneManager.sceneCount!=1||
    !File.Exists("Inputs/TideBellTrace.js"))
    throw new InvalidOperationException("Use a clean Tide Bell test project");
var original=previous.path;
var practice="Assets/Tide Bell Practice/Tide Bell Practice.unity";
var tracked="Assets/Tide Bell/Tide Bell.unity";
if(!File.Exists(practice)&&!File.Exists(tracked))
{
    if(Directory.Exists("Assets/Tide Bell Practice")||Directory.Exists("Assets/Tide Bell"))
        throw new InvalidOperationException("Keep existing assets intact");
    if(TideBellBuilder.Create(true)!=practice||TideBellBuilder.Create(false)!=tracked)
        throw new InvalidOperationException("Check generated scene names");
}
if(!File.Exists(practice)||!File.Exists(tracked))throw new InvalidOperationException("Check both generated scenes");
var exports=Path.GetFullPath("Builds/Harbor-"+Guid.NewGuid().ToString("N"));
var trace=Path.GetFullPath("Builds/Harbor-"+Guid.NewGuid().ToString("N"));
var rows=new List<object>();
try
{
    foreach(var kind in new[]{"practice","tracked","replay"})
    {
        bool replay=kind=="replay";
        var content=replay?"practice":kind;
        EditorSceneManager.OpenScene(content=="practice"?practice:tracked);
        var options=new BuildOptions{
            packageId="dev.polyspecs.samples.tidebell."+content,
            recordFrameIntervals=true
        };
        if(replay)options.extension=Path.GetFullPath("Inputs/TideBellTrace.js");
        var result=LensBuild.Build(Path.Combine(replay?trace:exports,content),options);
        if(!result.accepted||!result.signatureVerified)throw new InvalidOperationException(result.ToJson());
        rows.Add(new {kind,result.packageBytes,result.methods,result.signatureVerified,
            diagnostics=result.issues.Select(issue=>issue.code).ToArray()});
    }
}
finally
{
    EditorSceneManager.OpenScene(string.IsNullOrEmpty(original)?practice:original);
}
File.WriteAllText("Builds/latest-harbor.txt",exports);
File.WriteAllText("Builds/latest-tide-replay.txt",trace);
return new{folder=Path.GetFileName(exports),replay=Path.GetFileName(trace),rows};
