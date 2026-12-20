using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using UnityEditor.Build.Reporting;
var prior=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||
   !Application.dataPath.EndsWith("/.work/Unity67/Warriors/Assets",StringComparison.Ordinal)||
   prior.isDirty||SceneManager.sceneCount!=1||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new Exception("Use a clean comparison project");
string[] files={"Assets/Scenes/Scene_Example_Warriors.unity"};
if(!File.Exists(files[0])||!File.Exists("Assets/CharacterCapture.cs"))throw new Exception("Use the source scene and observer.");
var dest=Path.GetFullPath("Builds/Warrior-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(dest);
var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
    scenes=files,locationPathName=dest+"/Warrior.app",
    extraScriptingDefines=new[]{"POLYSPECS_TEST_PLAYER"},target=BuildTarget.StandaloneOSX,
    options=UnityEditor.BuildOptions.StrictMode});
if(result.summary.result!=BuildResult.Succeeded||result.summary.totalErrors!=0)throw new Exception("Build failed");
File.WriteAllText("Builds/latest-character.txt",dest);
return new {dest,result.summary.totalSize,result.summary.totalWarnings};
