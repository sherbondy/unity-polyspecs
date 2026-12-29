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
    !Application.dataPath.EndsWith("/.work/Unity67/Sconce/Assets",StringComparison.Ordinal)||
    last.isDirty||SceneManager.sceneCount!=1||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Sconce project required.");
var lastPath=last.path;
const string source="Assets/SconceClient.unity";
const string client="Sconce";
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
    var game=new GameObject("Client").AddComponent<SconceTrial>();
    game.settings.motor.scale=.9f;
    game.settings.stops[0].scale=2.2f;
    game.settings.levels[0].scale=-.7f;
    game.settings.bays=new[]{new SconceTrial.Gain{scale=2},new SconceTrial.Gain{scale=7}};
    game.settings.shelves[0].scale=3;
    game.settings.shelves.Add(new SconceTrial.Gain{scale=6});
    game.settings.counts[0]=4;
    game.settings.points[1]=7;
    game.settings.drops.RemoveAt(1);
    game.settings.drops[0].scale=5;
    game.linked.scale=.37f;
    game.alias=game.linked;
    Rigidbody2D Body(string name,RigidbodyType2D type){
        var b=new GameObject(name).AddComponent<Rigidbody2D>();
        b.gravityScale=0;
        b.angularDamping=0;
        b.bodyType=type;
        b.interpolation=RigidbodyInterpolation2D.Interpolate;
        b.sleepMode=RigidbodySleepMode2D.NeverSleep;
        return b;
    }
    game.motor=Body("Motor",RigidbodyType2D.Kinematic);
    game.carriage=Body("Carriage",RigidbodyType2D.Dynamic);
    saved=EditorSceneManager.SaveScene(scene,source);
    if(!saved)throw new InvalidOperationException("Cannot save");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,packageId="dev.polyspecs.tests.sconce",extension=Path.GetFullPath("Inputs/SconceTrace.js"),apiUsageFrame=-1});
    if(!report.accepted||!report.signatureVerified)
        return new{dir,report.Failed,first=report.issues.Where(i=>i.severity=="error").Take(6).ToArray()};
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=new[]{source},locationPathName=dir+"/"+client+".app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[]{"POLYSPECS_SCONCE_PLAYER"},options=UnityEditor.BuildOptions.StrictMode});
    if(result.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)throw new InvalidOperationException("Player build failed");
    File.WriteAllText("Builds/latest-sconce.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.accepted,report.signatureVerified,
        issues=report.issues.Select(i=>i.code).Distinct().ToArray()};
}finally{
    if(string.IsNullOrEmpty(lastPath))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if(saved&&!AssetDatabase.DeleteAsset(source))throw new InvalidOperationException("Remove scene");
}
