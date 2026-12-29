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
    !Application.dataPath.EndsWith("/.work/Unity67/Sonar/Assets",StringComparison.Ordinal)||
    last.isDirty||SceneManager.sceneCount!=1||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Sonar project required.");
var lastPath=last.path;
const string source="Assets/SonarClient.unity";
const string client="Sonar";
var dir=Path.GetFullPath("Builds/"+client+"-"+Guid.NewGuid().ToString("N"));
if(Directory.Exists(dir)||File.Exists(source))throw new InvalidOperationException("Unused paths required.");
Directory.CreateDirectory(dir);
bool saved=false;
try{
    var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";
    cam.orthographic=true;
    cam.orthographicSize=105;
    cam.transform.position=new Vector3(0,110,0);
    cam.transform.rotation=Quaternion.Euler(90,0,90);
    var game=new GameObject("Client").AddComponent<SonarTrial>();
    GameObject Marker(string name,int layer,float x,float depth){
        var go=new GameObject(name){layer=layer};
        go.transform.position=new Vector3(x,0,depth);
        return go;
    }
    Marker("Flag",2,1.65f,3).AddComponent<BoxCollider2D>().size=new Vector2(.5f,2);
    var beacon=Marker("Beacon",8,3,-1.5f).AddComponent<BoxCollider2D>();
    beacon.size=new Vector2(.5f,2);
    beacon.isTrigger=true;
    game.beacon=beacon;
    var wall=Marker("Wall",9,5,.2f).AddComponent<BoxCollider2D>();
    wall.size=new Vector2(.6f,2);
    wall.transform.rotation=Quaternion.Euler(0,0,15);
    game.wall=wall;
    var gate=Marker("Gate",10,7.5f,1.2f).AddComponent<CapsuleCollider2D>();
    gate.size=new Vector2(1,3);
    game.gate=gate;
    game.post=Marker("Post",11,10,-.8f).AddComponent<CircleCollider2D>();
    ((CircleCollider2D)game.post).radius=.7f;
    saved=EditorSceneManager.SaveScene(scene,source);
    if(!saved)throw new InvalidOperationException("Cannot save");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,packageId="dev.polyspecs.tests.sonar",extension=Path.GetFullPath("Inputs/SonarTrace.js"),apiUsageFrame=-1});
    if(!report.accepted||!report.signatureVerified)
        return new{dir,report.Failed,first=report.issues.Where(i=>i.severity=="error").Take(6).ToArray()};
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=new[]{source},locationPathName=dir+"/"+client+".app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[]{"POLYSPECS_SONAR_PLAYER"},options=UnityEditor.BuildOptions.StrictMode});
    if(result.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)throw new InvalidOperationException("Player build failed");
    File.WriteAllText("Builds/latest-sonar.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.accepted,report.signatureVerified,
        issues=report.issues.Select(i=>i.code).Distinct().ToArray()};
}finally{
    if(string.IsNullOrEmpty(lastPath))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if(saved&&!AssetDatabase.DeleteAsset(source))throw new InvalidOperationException("Remove scene");
}
