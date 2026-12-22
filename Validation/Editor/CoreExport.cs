using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEditor;
using UnityEngine.SceneManagement;
using UnityEditor.SceneManagement;
var last=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||EditorApplication.isCompiling||EditorUtility.scriptCompilationFailed||
 !Application.dataPath.EndsWith("/.work/Unity67/Collider/Assets",StringComparison.Ordinal)||last.isDirty||SceneManager.sceneCount!=1||
 EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use the clean, private validation project.");
var lastPath=last.path;
const string source="Assets/CoreClient.unity";
var dir=Path.GetFullPath("Builds/CoreCase-"+Guid.NewGuid().ToString("N"));
if(Directory.Exists(dir))throw new InvalidOperationException("Use a new folder.");
Directory.CreateDirectory(dir);
try{
    var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    var camera=new GameObject("Main Camera").AddComponent<Camera>();
    camera.tag="MainCamera";camera.orthographic=true;camera.transform.position=new Vector3(0,0,-10);
    new GameObject("Client").AddComponent<CoreTrial>();
    if(!EditorSceneManager.SaveScene(scene,source))throw new InvalidOperationException("Cannot save client.");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,gameView=true,packageId="dev.polyspecs.tests.core",
        extension=Path.GetFullPath("Inputs/CoreTrace.js"),apiUsageFrame=-1,recordFrameIntervals=true
    },true);
    int player=-1;
    {
        var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
            scenes=new[]{source},locationPathName=dir+"/Core.app",target=BuildTarget.StandaloneOSX,
            extraScriptingDefines=new[]{"POLYSPECS_CORE_PLAYER"},options=UnityEditor.BuildOptions.StrictMode
        });
        if(result.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)throw new InvalidOperationException("Reference player failed.");
        player=(int)result.summary.totalErrors;
    }
    return new {dir,player,report.methods,report.packageBytes,report.accepted,report.signatureVerified,
        errors=report.issues.Count(i=>i.severity=="error"),warnings=report.issues.Count(i=>i.severity=="warning"),
        codes=report.issues.GroupBy(i=>i.code).Select(g=>g.Key+"="+g.Count()).Take(24).ToArray(),
        first=report.issues.Where(i=>i.severity=="error").Take(3).ToArray()};
}finally{
    if(string.IsNullOrEmpty(lastPath))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
}
