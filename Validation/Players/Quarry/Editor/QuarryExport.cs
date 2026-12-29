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
    !Application.dataPath.EndsWith("/.work/Unity67/Quarry/Assets",StringComparison.Ordinal)||
    last.isDirty||SceneManager.sceneCount!=1||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Quarry project required.");
var lastPath=last.path;
const string source="Assets/QuarryClient.unity";
const string client="Quarry";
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
    var game=new GameObject("Client").AddComponent<QuarryTrial>();
    var pallet=new GameObject("Pallet");
    pallet.transform.position=new Vector3(3,0,-1);
    pallet.transform.rotation=Quaternion.Euler(0,20,0);
    pallet.transform.localScale=new Vector3(1,2,.75f);
    var box=pallet.AddComponent<BoxCollider>();
    box.center=new Vector3(.3f,.1f,-.2f);
    box.size=new Vector3(1,1,1.5f);
    game.box=box;
    var sphere=new GameObject("Boulder").AddComponent<SphereCollider>();
    sphere.transform.position=new Vector3(-3,1,0);
    sphere.transform.localScale=new Vector3(.75f,1.5f,1);
    sphere.center=new Vector3(-.2f,0,.1f);
    sphere.radius=.6f;
    game.sphere=sphere;
    var drum=new GameObject("Drum").AddComponent<CapsuleCollider>();
    drum.transform.position=new Vector3(0,2,6);
    drum.transform.rotation=Quaternion.Euler(0,0,-30);
    drum.transform.localScale=new Vector3(.8f,1.2f,1.5f);
    drum.center=new Vector3(0,.1f,0);
    drum.radius=.25f;
    drum.height=3;
    game.drum=drum;
    saved=EditorSceneManager.SaveScene(scene,source);
    if(!saved)throw new InvalidOperationException("Cannot save");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,packageId="dev.polyspecs.tests.quarry",extension=Path.GetFullPath("Inputs/QuarryTrace.js"),apiUsageFrame=-1});
    if(!report.accepted||!report.signatureVerified)
        return new{dir,report.Failed,first=report.issues.Where(i=>i.severity=="error").Take(6).ToArray()};
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=new[]{source},locationPathName=dir+"/"+client+".app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[]{"POLYSPECS_QUARRY_PLAYER"},options=UnityEditor.BuildOptions.StrictMode});
    if(result.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)throw new InvalidOperationException("Player build failed");
    File.WriteAllText("Builds/latest-quarry.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.accepted,report.signatureVerified,
        issues=report.issues.Select(i=>i.code).Distinct().ToArray()};
}finally{
    if(string.IsNullOrEmpty(lastPath))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if(saved&&!AssetDatabase.DeleteAsset(source))throw new InvalidOperationException("Remove scene");
}
