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
    !Application.dataPath.EndsWith("/.work/Unity67/Scree/Assets",StringComparison.Ordinal)||
    last.isDirty||SceneManager.sceneCount!=1||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Scree project required.");
var lastPath=last.path;
const string source="Assets/ScreeClient.unity";
const string client="Scree";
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
    var game=new GameObject("Client").AddComponent<ScreeTrial>();
    BoxCollider Box(string name,int layer,Vector3 position,Vector3 size){
        var box=new GameObject(name){layer=layer}.AddComponent<BoxCollider>();
        box.transform.position=position;
        box.size=size;
        return box;
    }
    game.floor=Box("Floor",8,new Vector3(0,-.5f,0),new Vector3(100,1,100));
    game.wall=Box("Wall",9,new Vector3(2,1,0),new Vector3(.04f,2,10));
    var parent = new GameObject("Bulkhead").AddComponent<Rigidbody>();
    parent.isKinematic = true;
    parent.useGravity = false;
    game.wall.transform.SetParent(parent.transform,true);
    Box("Step",10,new Vector3(0,.1f,1),new Vector3(1,.2f,1));
    Box("Roof",11,new Vector3(0,3,-2),new Vector3(3,.2f,1));
    Box("Sensor",12,new Vector3(0,1,.4f),new Vector3(3,2,.1f)).isTrigger=true;
    Box("Grade",13,new Vector3(-5,1,0),new Vector3(4,.25f,3)).transform.rotation=Quaternion.Euler(0,0,20);
    game.motor=game.gameObject.AddComponent<CharacterController>();
    game.motor.radius=.3f;
    game.motor.height=1.8f;
    game.motor.center=new Vector3(0,.9f,0);
    game.motor.skinWidth=.012f;
    game.motor.minMoveDistance=0;
    game.motor.slopeLimit=45;
    game.motor.stepOffset=.28f;
    saved=EditorSceneManager.SaveScene(scene,source);
    if(!saved)throw new InvalidOperationException("Cannot save");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,packageId="dev.polyspecs.tests.scree",extension=Path.GetFullPath("Inputs/ScreeTrace.js"),apiUsageFrame=-1});
    if(!report.accepted||!report.signatureVerified)
        return new{dir,report.Failed,first=report.issues.Where(i=>i.severity=="error").Take(6).ToArray()};
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=new[]{source},locationPathName=dir+"/"+client+".app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[]{"POLYSPECS_SCREE_PLAYER"},options=UnityEditor.BuildOptions.StrictMode});
    if(result.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)throw new InvalidOperationException("Player build failed");
    File.WriteAllText("Builds/latest-scree.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.accepted,report.signatureVerified,
        issues=report.issues.Select(i=>i.code).Distinct().ToArray()};
}finally{
    if(string.IsNullOrEmpty(lastPath))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if(saved&&!AssetDatabase.DeleteAsset(source))throw new InvalidOperationException("Remove scene");
}
