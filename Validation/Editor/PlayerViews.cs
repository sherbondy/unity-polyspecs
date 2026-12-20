using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEditor.Build.Reporting;

var previous = SceneManager.GetActiveScene();
if(!Application.isBatchMode || Application.isPlaying || Application.productName!="Rigs" ||
    !Application.dataPath.EndsWith("/.work/Unity67/Rigs/Assets",StringComparison.Ordinal) ||
    SceneManager.sceneCount!=1 || previous.isDirty || string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Use a saved, clean stage in the isolated Cinemachine project.");

const string root="Assets/Samples/Cinemachine/6.7.0";
var files=Directory.GetFiles(root,"*.unity",SearchOption.AllDirectories).OrderBy(x=>x,StringComparer.Ordinal).ToArray();
if(files.Length!=20)throw new InvalidOperationException("Import all four groups of Cinemachine 6.7.0 samples.");


if(previous.path!="Assets/Stage.unity"||previous.rootCount!=0||!File.Exists("Assets/ViewCapture.cs")||
   EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Expected the reference stage and camera observer.");
var dest=Path.GetFullPath("Builds/ViewPlayer-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(dest);
var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
    scenes=new[]{previous.path}.Concat(files).ToArray(),
    locationPathName=dest+"/Views.app",target=BuildTarget.StandaloneOSX,options=BuildOptions.StrictMode
});
if(result.summary.result!=BuildResult.Succeeded||result.summary.totalErrors!=0)
    throw new InvalidOperationException("Build failed "+result.summary.result);
File.WriteAllText("Builds/latest-view-player.txt",dest);
return new{dest,result.summary.totalSize,result.summary.totalErrors,result.summary.totalWarnings};
