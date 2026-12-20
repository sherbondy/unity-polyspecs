using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEditor.Build.Reporting;

var previous = SceneManager.GetActiveScene();
if(!Application.isBatchMode || Application.isPlaying || Application.productName!="Rigs" ||
    !Application.dataPath.EndsWith("/.work/Unity67/Rigs/Assets",StringComparison.Ordinal) ||
    SceneManager.sceneCount!=1 || previous.isDirty || string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Use a saved, clean stage in the isolated Rigs project.");

if(previous.path!="Assets/Stage.unity"||previous.rootCount!=0||
    EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Expected the empty stage in the Rigs project.");
const string source="Assets/ClockCases/ClockClient.unity";
const string target="Assets/ClockCases/ClockDestination.unity";
var dir=Path.GetFullPath("Builds/ClockCase-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(dir);
try{
    var second=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    if(!EditorSceneManager.SaveScene(second,target))throw new InvalidOperationException("Cannot save destination");
    var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=new Vector3(0,0,-10);
    new GameObject("Client").AddComponent<FrameTrial>();
    if(!EditorSceneManager.SaveScene(scene,source))throw new InvalidOperationException("Cannot save client");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions {
        mode=PolySpecs.Editor.BuildMode.Standalone,gameView=true,
        packageId="dev.polyspecs.tests.duration",extension=Path.GetFullPath("Inputs/ClockTrace.js"),
        additionalScenes=new[]{target},apiUsageFrame=-1
    });
    int player=-1;
    {
        var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
            scenes=new[]{source,target},locationPathName=dir+"/Clock.app",
            target=BuildTarget.StandaloneOSX,options=BuildOptions.StrictMode
        });
        player=(int)result.summary.totalErrors;
        if(result.summary.result!=BuildResult.Succeeded||player!=0)
            throw new InvalidOperationException("Unity player failed "+result.summary.result);
    }
    File.WriteAllText("Builds/latest-clock-probe.txt",dir);
    if(report.accepted&&report.signatureVerified)File.WriteAllText("Builds/latest-duration.txt",dir);
    return new{dir,player,report.accepted,report.signatureVerified,report.packageBytes,
        issues=report.issues.Where(i=>i.severity=="error").GroupBy(v=>v.code).Select(g=>new{g.Key,n=g.Count(),first=g.First()}).Take(9)};
}finally{
    EditorSceneManager.OpenScene("Assets/Stage.unity",OpenSceneMode.Single);
}
