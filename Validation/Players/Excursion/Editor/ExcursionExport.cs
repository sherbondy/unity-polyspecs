using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.AI;
using Unity.AI.Navigation;
using UnityEngine.SceneManagement;
using Builder=UnityEngine.AI.NavMeshBuilder;

var last=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||EditorApplication.isCompiling||EditorUtility.scriptCompilationFailed||
    !Application.dataPath.EndsWith("/.work/Unity67/Excursion/Assets",StringComparison.Ordinal)||
    last.isDirty||SceneManager.sceneCount!=1||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Excursion project required.");
var lastPath=last.path;
const string source="Assets/ExcursionClient.unity";
const string bake="Assets/ExcursionNav.asset";
const string client="Excursion";
var dir=Path.GetFullPath("Builds/"+client+"-"+Guid.NewGuid().ToString("N"));
if(Directory.Exists(dir)||File.Exists(source)||File.Exists(bake))throw new InvalidOperationException("Unused paths required.");
Directory.CreateDirectory(dir);
bool saved=false,baked=false;
try{
    var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";
    cam.orthographic=true;
    cam.orthographicSize=105;
    cam.transform.position=new Vector3(0,110,0);
    cam.transform.rotation=Quaternion.Euler(90,0,90);
    var floor=new GameObject("Floor").AddComponent<NavMeshSurface>();
    var settings=floor.GetBuildSettings();
    var geometry=new List<NavMeshBuildSource>{new NavMeshBuildSource{
        shape=NavMeshBuildSourceShape.Box,area=0,transform=Matrix4x4.Translate(new Vector3(0,-.05f,0)),size=new Vector3(30,.1f,18)}};
    var data=Builder.BuildNavMeshData(settings,geometry,new Bounds(Vector3.zero,new Vector3(32,8,20)),Vector3.zero,Quaternion.identity);
    if(!data)throw new InvalidOperationException("Floor bake failed");
    AssetDatabase.CreateAsset(data,bake);
    baked=true;
    floor.navMeshData=data;
    floor.AddData();
    var game=new GameObject("Client").AddComponent<ExcursionTrial>();
    var walker=new GameObject("Walker");
    walker.transform.position=new Vector3(-5,0,0);
    game.agent=walker.AddComponent<NavMeshAgent>();
    var gate=new GameObject("Gate");
    gate.transform.position=new Vector3(100,0,0);
    game.gate=gate.AddComponent<NavMeshObstacle>();
    saved=EditorSceneManager.SaveScene(scene,source);
    if(!saved)throw new InvalidOperationException("Cannot save");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,packageId="dev.polyspecs.tests.excursion",extension=Path.GetFullPath("Inputs/ExcursionTrace.js"),apiUsageFrame=-1});
    if(!report.accepted||!report.signatureVerified)
        return new{dir,report.Failed,first=report.issues.Where(i=>i.severity=="error").Take(6).ToArray()};
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=new[]{source},locationPathName=dir+"/"+client+".app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[]{"POLYSPECS_EXCURSION_PLAYER"},options=UnityEditor.BuildOptions.StrictMode});
    if(result.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)throw new InvalidOperationException("Player build failed");
    File.WriteAllText("Builds/latest-excursion.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.accepted,report.signatureVerified,
        issues=report.issues.Select(i=>i.code).Distinct().ToArray()};
}finally{
    if(string.IsNullOrEmpty(lastPath))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if(saved&&!AssetDatabase.DeleteAsset(source))throw new InvalidOperationException("Remove scene");
    if(baked&&!AssetDatabase.DeleteAsset(bake))throw new InvalidOperationException("Remove bake");
}
