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
    !Application.dataPath.EndsWith("/.work/Unity67/Dredge/Assets",StringComparison.Ordinal)||
    last.isDirty||SceneManager.sceneCount!=1||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Dredge project required.");
var lastPath=last.path;
const string source="Assets/DredgeClient.unity";
const string client="Dredge";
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
    var game=new GameObject("Client").AddComponent<DredgeTrial>();
    game.motor=new GameObject("Bucket"){layer=11}.AddComponent<Rigidbody2D>();
    game.motor.gravityScale=0;
    game.motor.sleepMode=RigidbodySleepMode2D.NeverSleep;
    game.scoop=game.motor.gameObject.AddComponent<CircleCollider2D>();
    var wall=new GameObject("Wall"){layer=9}.AddComponent<BoxCollider2D>();
    wall.transform.position=new Vector3(4,0,1.2f);
    wall.size=new Vector2(1,2);
    wall.gameObject.AddComponent<Rigidbody2D>().bodyType=RigidbodyType2D.Static;
    game.wall=wall;
    var bed=new GameObject("Bed"){layer=10}.AddComponent<BoxCollider2D>();
    bed.transform.position=new Vector3(0,-2,0);
    bed.size=new Vector2(6,1);
    game.bed=bed;
    var sensor=new GameObject("Beacon"){layer=8}.AddComponent<BoxCollider2D>();
    sensor.transform.position=new Vector3(2,0,-1);
    sensor.isTrigger=true;
    game.beacon=sensor;
    saved=EditorSceneManager.SaveScene(scene,source);
    if(!saved)throw new InvalidOperationException("Cannot save");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,packageId="dev.polyspecs.tests.dredge",extension=Path.GetFullPath("Inputs/DredgeTrace.js"),apiUsageFrame=-1});
    if(!report.accepted||!report.signatureVerified)
        return new{dir,report.Failed,first=report.issues.Where(i=>i.severity=="error").Take(6).ToArray()};
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=new[]{source},locationPathName=dir+"/"+client+".app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[]{"POLYSPECS_DREDGE_PLAYER"},options=UnityEditor.BuildOptions.StrictMode});
    if(result.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)throw new InvalidOperationException("Player build failed");
    File.WriteAllText("Builds/latest-dredge.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.accepted,report.signatureVerified,
        issues=report.issues.Select(i=>i.code).Distinct().ToArray()};
}finally{
    if(string.IsNullOrEmpty(lastPath))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if(saved&&!AssetDatabase.DeleteAsset(source))throw new InvalidOperationException("Remove scene");
}
