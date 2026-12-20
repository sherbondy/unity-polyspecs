using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using UnityEditor.Build.Reporting;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||SceneManager.sceneCount!=1||
    !Application.dataPath.EndsWith("/.work/Unity67/Streams/Assets",StringComparison.Ordinal)||
    EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean private test project.");
var path=previous.path;
const string source="Assets/StreamCases/StreamClient.unity";
string dir=Path.GetFullPath("Builds/StreamCase-"+Guid.NewGuid().ToString("N"));
if(File.Exists(source)||Directory.Exists(dir))throw new InvalidOperationException("Use an empty folder.");
bool created=false;
try{
    var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    var camera=new GameObject("Camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    new GameObject("Client").AddComponent<StreamTrial>();
    if(!EditorSceneManager.SaveScene(scene,source))throw new InvalidOperationException("Cannot save client");
    created=true;
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,gameView=true,packageId="dev.polyspecs.tests.stream",
        extension=Path.GetFullPath("Inputs/StreamTrace.js"),apiUsageFrame=-1
    });
    int player=-1;
    if(report.accepted&&report.signatureVerified){
        var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
            scenes=new[]{source},locationPathName=dir+"/Stream.app",target=BuildTarget.StandaloneOSX,
            extraScriptingDefines=new[]{"POLYSPECS_TEST_PLAYER"},options=BuildOptions.StrictMode
        });
        player=(int)result.summary.totalErrors;
        if(result.summary.result!=BuildResult.Succeeded||player!=0)
            throw new InvalidOperationException("Unity player failed "+result.summary.result);
        File.WriteAllText("Builds/latest-stream.txt",dir);
    }
    return new{dir,player,report.accepted,report.signatureVerified,report.packageBytes,
        issues=report.issues.Where(i=>i.severity=="error").GroupBy(v=>v.code).Select(g=>new{g.Key,n=g.Count(),first=g.First()}).Take(9)};
}finally{
    if(string.IsNullOrEmpty(path))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    else EditorSceneManager.OpenScene(path,OpenSceneMode.Single);
    if(created&&!AssetDatabase.DeleteAsset(source))throw new InvalidOperationException("Could not remove the temporary scene.");
}
