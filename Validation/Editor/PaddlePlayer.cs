using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEngine;
using UnityEngine.SceneManagement;

var prior=SceneManager.GetActiveScene();
var files=EditorBuildSettings.scenes.Where(s=>s.enabled).Select(s=>s.path).ToArray();
if(!Application.isBatchMode||Application.isPlaying||!Application.dataPath.EndsWith("/.work/Unity67/Paddle/Assets")||
    prior.isDirty||SceneManager.sceneCount!=1||files.Length!=4||!files[0].EndsWith("Bootloader_Scene.unity")||
    !File.Exists("Assets/MatchCapture.cs")||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Check private reference project");
var dest=Path.GetFullPath("Builds/Match-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(dest);
var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
    scenes=files,locationPathName=dest+"/Match.app",target=BuildTarget.StandaloneOSX,options=BuildOptions.StrictMode});
return new {dest,version=Application.unityVersion,result.summary.totalSize,result.summary.totalErrors,result.summary.totalWarnings,success=result.summary.result==BuildResult.Succeeded};
