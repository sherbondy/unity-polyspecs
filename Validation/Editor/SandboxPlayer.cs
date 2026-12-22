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
 !Application.dataPath.EndsWith("/.work/Unity67/SandPit/Assets",StringComparison.Ordinal)||last.isDirty||SceneManager.sceneCount!=1||
 EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Open the private SandPit project in batch mode.");
const string path="Assets/Sandbox.unity";
var scenes=EditorBuildSettings.scenes.Where(x=>x.enabled).Select(x=>x.path).ToArray();
if(scenes.Length!=1||scenes[0]!=path)throw new Exception("Build order");
var dir=Path.GetFullPath("Builds/Reader-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(dir);
var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
  scenes=scenes,locationPathName=dir+"/Reader.app",target=BuildTarget.StandaloneOSX,
  extraScriptingDefines=new[]{"POLYSPECS_SANDBOX_PLAYER"},options=UnityEditor.BuildOptions.StrictMode
});
return new {dir,Unity=Application.unityVersion,count=scenes.Length,success=result.summary.result==BuildResult.Succeeded,result.summary.totalErrors};
