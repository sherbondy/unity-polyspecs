using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var original=SceneManager.GetActiveScene();
if(!Application.isBatchMode||!Application.dataPath.EndsWith("/.work/SampleLab/Assets")||
    Application.isPlaying||SceneManager.sceneCount!=1||original.isDirty||string.IsNullOrEmpty(original.path)||
    EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new Exception("Use the saved macOS test project.");
var root=Path.GetFullPath("Builds/TransitReference-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(root);
var file=AssetDatabase.GenerateUniqueAssetPath("Assets/PolySpecs Transit Reference.unity");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
try{
    SceneManager.SetActiveScene(scene);
    new GameObject("Viewer").AddComponent<Camera>().tag="MainCamera";
    new GameObject("Runner").AddComponent<TransitPlayer>();
    if(!EditorSceneManager.SaveScene(scene,file))throw new Exception("Reference scene");
    SceneManager.SetActiveScene(original);
    EditorSceneManager.CloseScene(scene,true);
    var options=new BuildPlayerOptions{scenes=new[]{file},target=BuildTarget.StandaloneOSX,
        locationPathName=Path.Combine(root,"TransitReference.app"),options=BuildOptions.StrictMode};
    var r=BuildPipeline.BuildPlayer(options);
    if(r.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)
        return new{error=r.summary.result.ToString(),items=r.steps.SelectMany(t=>t.messages).Where(m=>m.type==LogType.Error).Select(m=>m.content).Take(6).ToArray()};
    File.WriteAllText("Builds/latest-transit-reference.txt",root);
    return new{root,r.summary.totalSize,r.summary.totalErrors,r.summary.totalWarnings};
}finally{
    if(scene.IsValid()&&scene.isLoaded){SceneManager.SetActiveScene(original);EditorSceneManager.CloseScene(scene,true);}
    if(AssetDatabase.LoadAssetAtPath<SceneAsset>(file))AssetDatabase.DeleteAsset(file);
}
