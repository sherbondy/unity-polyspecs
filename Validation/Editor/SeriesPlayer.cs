using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using UnityEditor.Build.Reporting;
var prior=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||Application.productName!="Unity Playground"||
   !Application.dataPath.EndsWith("/.work/Unity67/Playroom/Assets",StringComparison.Ordinal)||
   prior.isDirty||SceneManager.sceneCount!=1||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new Exception("Check private comparison scene");
var pathBefore=prior.path;
const string stage="Assets/Stage.unity";
if(File.Exists(stage)||File.Exists(stage+".meta")||!File.Exists("Assets/SequenceCapture.cs"))
    throw new Exception("Use a clean capture project");
var files=Directory.GetFiles("Assets/UnityTechnologies/Playground/Examples","*.unity",SearchOption.AllDirectories)
    .OrderBy(n=>n,StringComparer.Ordinal).ToArray();
if(files.Length!=7)throw new InvalidDataException("Expected seven game scenes");
var dest=Path.GetFullPath("Builds/Sequence-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(dest);
try{
    var clean=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    if(!EditorSceneManager.SaveScene(clean,stage))throw new IOException("Cannot save empty stage");
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=new[]{stage}.Concat(files).ToArray(),locationPathName=dest+"/Sequence.app",
        extraScriptingDefines=new[]{"POLYSPECS_TEST_PLAYER"},target=BuildTarget.StandaloneOSX,
        options=UnityEditor.BuildOptions.StrictMode});
    if(result.summary.result!=BuildResult.Succeeded||result.summary.totalErrors!=0)throw new Exception("Build failed");
    File.Copy("Inputs/Playthrough.json",dest+"/Playthrough.json");
    return new {dest,result.summary.totalSize,result.summary.totalWarnings};
}finally{
    if(string.IsNullOrEmpty(pathBefore))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    else EditorSceneManager.OpenScene(pathBefore,OpenSceneMode.Single);
    if(File.Exists(stage))AssetDatabase.DeleteAsset(stage);
}
