using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||EditorApplication.isCompiling||EditorUtility.scriptCompilationFailed||
    !Application.dataPath.EndsWith("/.work/Unity67/Harbour/Assets",StringComparison.Ordinal)||
    last.isDirty||SceneManager.sceneCount!=1||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Harbour project required.");
var lastPath=last.path;
const string source="Assets/HarbourClient.unity";
const string client="Harbour";
var dir=Path.GetFullPath("Builds/"+client+"-"+Guid.NewGuid().ToString("N"));
if(Directory.Exists(dir)||File.Exists(source))throw new InvalidOperationException("Unused paths required.");
Directory.CreateDirectory(dir);
const string quay="Assets/Dock.unity",jetty="Assets/Pier.unity";
if(File.Exists(quay)||File.Exists(jetty))throw new InvalidOperationException("Unused test paths required.");
var settings=EditorBuildSettings.scenes;
var paths=new[]{source,quay,jetty};
bool saved=false,savedDock=false,savedPier=false;
try{
    void Save(string path,string name,int layer,int x){
        var level=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
        var block=new GameObject(name){layer=layer};
        block.transform.position=new Vector3(x,0,0);
        block.AddComponent<BoxCollider>();
        if(!EditorSceneManager.SaveScene(level,path))throw new InvalidOperationException("Cannot save "+path);
    }
    Save(quay,"Bay",8,-2);
    savedDock=true;
    Save(jetty,"Wharf",9,2);
    savedPier=true;
    var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";
    cam.orthographic=true;
    cam.orthographicSize=105;
    cam.transform.position=new Vector3(0,110,0);
    cam.transform.rotation=Quaternion.Euler(90,0,90);
    var game=new GameObject("Client").AddComponent<HarbourTrial>();
    saved=EditorSceneManager.SaveScene(scene,source);
    if(!saved)throw new InvalidOperationException("Cannot save");
    EditorBuildSettings.scenes=paths.Select(p=>new EditorBuildSettingsScene(p,true)).ToArray();
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,packageId="dev.polyspecs.tests.harbour",extension=Path.GetFullPath("Inputs/HarbourTrace.js"),apiUsageFrame=-1,includeBuildScenes=true});
    if(!report.accepted||!report.signatureVerified)
        return new{dir,report.Failed,first=report.issues.Where(i=>i.severity=="error").Take(6).ToArray()};
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=paths,locationPathName=dir+"/"+client+".app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[]{"POLYSPECS_HARBOUR_PLAYER"},options=UnityEditor.BuildOptions.StrictMode});
    if(result.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)throw new InvalidOperationException("Player build failed");
    File.WriteAllText("Builds/latest-harbour.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.accepted,report.signatureVerified,
        issues=report.issues.Select(i=>i.code).Distinct().ToArray()};
}finally{
    EditorBuildSettings.scenes=settings;
    if(string.IsNullOrEmpty(lastPath))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if(savedDock&&!AssetDatabase.DeleteAsset(quay))throw new InvalidOperationException("Remove dock");
    if(savedPier&&!AssetDatabase.DeleteAsset(jetty))throw new InvalidOperationException("Remove pier");
    if(saved&&!AssetDatabase.DeleteAsset(source))throw new InvalidOperationException("Remove scene");
}
