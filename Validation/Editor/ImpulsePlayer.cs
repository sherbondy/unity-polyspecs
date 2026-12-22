using System;
using System.IO;
using UnityEditor.Build.Reporting;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEditor;
using UnityEditor.SceneManagement;
var last=SceneManager.GetActiveScene();
if (!Application.isBatchMode||Application.isPlaying||EditorApplication.isCompiling||EditorUtility.scriptCompilationFailed||
 !Application.dataPath.EndsWith("/.work/Unity67/Impulse/Assets",StringComparison.Ordinal)||last.isDirty||SceneManager.sceneCount!=1||
 EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Open the private Impulse project in batch mode.");
const string path="Assets/Shooter.unity";
var scenes=new[]{path};
if(!System.IO.File.Exists(path))throw new Exception("Shooter");
var dir=Path.GetFullPath("Builds/Performance-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(dir);
var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
  scenes=scenes,locationPathName=dir+"/TestRun.app",target=BuildTarget.StandaloneOSX,
  extraScriptingDefines=new[]{"POLYSPECS_IMPULSE_PLAYER"},options=UnityEditor.BuildOptions.StrictMode
});
return new {dir,Unity=Application.unityVersion,count=scenes.Length,success=result.summary.result==BuildResult.Succeeded,result.summary.totalErrors};
