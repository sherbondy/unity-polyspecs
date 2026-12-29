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
    !Application.dataPath.EndsWith("/.work/Unity67/Sounding/Assets",StringComparison.Ordinal)||
    last.isDirty||SceneManager.sceneCount!=1||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Sounding project required.");
var lastPath=last.path;
const string source="Assets/SoundingClient.unity";
const string client="Sounding";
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
    var game=new GameObject("Client").AddComponent<SoundingTrial>();
    GameObject Marker(string name,int layer,float x){
        var go=new GameObject(name){layer=layer};
        go.transform.position=new Vector3(x,0,0);
        return go;
    }
    game.scout=Marker("Scout",12,-1).AddComponent<Rigidbody>();
    game.scout.isKinematic=true;
    game.scout.useGravity=false;
    game.scout.gameObject.AddComponent<SphereCollider>().radius=.25f;
    Marker("Flag",2,1.65f).AddComponent<BoxCollider>().size=new Vector3(.5f,2,2);
    var beacon=Marker("Beacon",8,3).AddComponent<BoxCollider>();
    beacon.size=new Vector3(.5f,2,2);
    beacon.isTrigger=true;
    game.beacon=beacon;
    var wall=Marker("Wall",9,5).AddComponent<BoxCollider>();
    wall.size=new Vector3(.6f,2,2);
    wall.transform.rotation=Quaternion.Euler(0,15,0);
    game.wall=wall;
    var gate=Marker("Gate",10,7.5f).AddComponent<CapsuleCollider>();
    gate.height=3;
    game.gate=gate;
    game.post=Marker("Post",11,10).AddComponent<SphereCollider>();
    ((SphereCollider)game.post).radius=.7f;
    saved=EditorSceneManager.SaveScene(scene,source);
    if(!saved)throw new InvalidOperationException("Cannot save");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,packageId="dev.polyspecs.tests.sounding",extension=Path.GetFullPath("Inputs/SoundingTrace.js"),apiUsageFrame=-1});
    if(!report.accepted||!report.signatureVerified)
        return new{dir,report.Failed,first=report.issues.Where(i=>i.severity=="error").Take(6).ToArray()};
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=new[]{source},locationPathName=dir+"/"+client+".app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[]{"POLYSPECS_SOUNDING_PLAYER"},options=UnityEditor.BuildOptions.StrictMode});
    if(result.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)throw new InvalidOperationException("Player build failed");
    File.WriteAllText("Builds/latest-sounding.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.accepted,report.signatureVerified,
        issues=report.issues.Select(i=>i.code).Distinct().ToArray()};
}finally{
    if(string.IsNullOrEmpty(lastPath))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if(saved&&!AssetDatabase.DeleteAsset(source))throw new InvalidOperationException("Remove scene");
}
