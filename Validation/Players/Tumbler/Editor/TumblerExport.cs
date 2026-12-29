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
    !Application.dataPath.EndsWith("/.work/Unity67/Tumbler/Assets",StringComparison.Ordinal)||
    last.isDirty||SceneManager.sceneCount!=1||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Tumbler project required.");
var lastPath=last.path;
const string source="Assets/TumblerClient.unity";
const string client="Tumbler";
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
    var game=new GameObject("Client").AddComponent<TumblerTrial>();
    Rigidbody Hammer(string label, float x)
    {
        var hammer=new GameObject(label);
        hammer.transform.position=new Vector3(x,4,0);
        var body=hammer.AddComponent<Rigidbody>();
        body.useGravity=false;
        body.constraints=RigidbodyConstraints.FreezeRotation;
        return body;
    }
    game.left=Hammer("Double",-1);
    game.right=Hammer("Single",1);
    game.inner=game.left.gameObject.AddComponent<SphereCollider>();
    game.inner.center=new Vector3(0,0,-.7f);
    game.outer=game.left.gameObject.AddComponent<SphereCollider>();
    game.outer.center=new Vector3(0,0,.7f);
    game.right.gameObject.AddComponent<SphereCollider>();
    game.plate=new GameObject("Plate").AddComponent<BoxCollider>();
    game.plate.transform.position=new Vector3(0,-.5f,0);
    game.plate.size=new Vector3(8,1,6);
    game.sensor=new GameObject("Overhead").AddComponent<BoxCollider>();
    game.sensor.isTrigger=true;
    game.sensor.transform.position=new Vector3(0,1,0);
    game.sensor.size=new Vector3(8,2,6);
    game.indicator=new GameObject("Impact light");
    game.indicator.SetActive(false);
    saved=EditorSceneManager.SaveScene(scene,source);
    if(!saved)throw new InvalidOperationException("Cannot save");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,packageId="dev.polyspecs.tests.tumbler",extension=Path.GetFullPath("Inputs/TumblerTrace.js"),apiUsageFrame=-1});
    if(!report.accepted||!report.signatureVerified)
        return new{dir,report.Failed,first=report.issues.Where(i=>i.severity=="error").Take(6).ToArray()};
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=new[]{source},locationPathName=dir+"/"+client+".app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[]{"POLYSPECS_TUMBLER_PLAYER"},options=UnityEditor.BuildOptions.StrictMode});
    if(result.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)throw new InvalidOperationException("Player build failed");
    File.WriteAllText("Builds/latest-tumbler.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.accepted,report.signatureVerified,
        issues=report.issues.Select(i=>i.code).Distinct().ToArray()};
}finally{
    if(string.IsNullOrEmpty(lastPath))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if(saved&&!AssetDatabase.DeleteAsset(source))throw new InvalidOperationException("Remove scene");
}
