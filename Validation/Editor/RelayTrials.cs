using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;

var previous = SceneManager.GetActiveScene();
if(!Application.isBatchMode || Application.isPlaying || Application.productName!="Rigs" ||
    !Application.dataPath.EndsWith("/.work/Unity67/Rigs/Assets",StringComparison.Ordinal) ||
    SceneManager.sceneCount!=1 || previous.isDirty || string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Use a saved, clean stage in the isolated Cinemachine project.");

const string root="Assets/Samples/Cinemachine/6.7.0";
var files=Directory.GetFiles(root,"*.unity",SearchOption.AllDirectories).OrderBy(x=>x,StringComparer.Ordinal).ToArray();
if(files.Length!=20)throw new InvalidOperationException("Import all four groups of Cinemachine 6.7.0 samples.");

if(previous.path!="Assets/Stage.unity"||previous.rootCount!=0)throw new Exception("Clean empty Stage required");
const string id="relay";
var dir=Path.GetFullPath("Builds/Relay-"+Guid.NewGuid().ToString("N"));
var report=LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions {
    managedPackages=new[]{"com.unity.cinemachine","com.unity.splines"},
    mode=BuildMode.Standalone,gameView=true,includeAudio=true,
    additionalScenes=files,extension=Path.GetFullPath("Inputs/ViewTrace.js"),
    packageId="dev.polyspecs.tests."+id,apiUsageFrame=-1
});
if(report.accepted&&report.signatureVerified)File.WriteAllText("Builds/latest-relay.txt",dir);
return new{dir,report.accepted,report.signatureVerified,report.packageBytes,issues=report.issues.GroupBy(v=>v.code).Select(g=>new{g.Key,n=g.Count(),first=g.First()}).Take(12)};
