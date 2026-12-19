// Run from a saved Playground scene with RallyTrace.js beside this trial
// in AgentScripts. Both builds contain the same scene and input route.
using System;
using System.IO;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using BuildOptions=PolySpecs.Editor.BuildOptions;

var entry=SceneManager.GetActiveScene();
string previous=entry.path;
const string course="Assets/PolySpecs Arcade/Dusk Rally/Dusk Rally.unity";
string input=Path.GetFullPath("AgentScripts/RallyTrace.js");
if(!Application.isBatchMode || Application.isPlaying || SceneManager.sceneCount!=1 ||
    entry.isDirty || string.IsNullOrEmpty(entry.path) || !File.Exists(course) || !File.Exists(input))
    throw new InvalidOperationException("Run in a clean batch Playground with the Dusk Rally sample and its input trial.");
string dir=Path.GetFullPath("Builds/Tests/rally-pace-"+Guid.NewGuid().ToString("N"));
var results=new List<object>();
try{
    if(previous!=course)EditorSceneManager.OpenScene(course,OpenSceneMode.Single);
    foreach(bool accelerated in new[]{false,true}){
        string label=accelerated?"rally-native":"rally-script";
        var report=LensBuild.Build(Path.Combine(dir,label),new BuildOptions{
            packageId="dev.polyspecs.trial."+label.Replace("-",""),
            physics2D=accelerated?PhysicsBackend2D.Accelerated:PhysicsBackend2D.Box2D,
            native=true,runUnityBuild=true,recordFrameIntervals=true,extension=input
        });
        if(!report.accepted||!report.signatureVerified||report.nativePlanar!=accelerated||
            report.packageBytes>BuildOptions.MaximumBytes)
            throw new InvalidDataException(report.ToJson());
        results.Add(new{label,report.objects,report.methods,report.nativePlanar,report.packageBytes,
            report.nativeBytes,report.sha256,report.playerPrepared,report.playerRankedScripts,report.playerRankedPhysics,warnings=report.issues.Count});
    }
    return new{dir,results};
}finally{
    if(previous!=course)EditorSceneManager.OpenScene(previous,OpenSceneMode.Single);
}
