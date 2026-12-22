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
 !Application.dataPath.EndsWith("/.work/Unity67/Cutouts/Assets",StringComparison.Ordinal)||last.isDirty||SceneManager.sceneCount!=1||
 EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Open the private Cutouts project in batch mode.");
const string path="Assets/Workshop.unity";
var lastPath=last.path;
var scene=EditorSceneManager.OpenScene(path,OpenSceneMode.Single);
try{
 var nodes=scene.GetRootGameObjects().SelectMany(o=>o.GetComponentsInChildren<Transform>(true)).ToArray();
 var components=nodes.SelectMany(t=>t.GetComponents<Component>()).ToArray();
 var missing=nodes.Where(t=>GameObjectUtility.GetMonoBehavioursWithMissingScriptCount(t.gameObject)>0).Select(t=>t.name).ToArray();
 var picture=components.OfType<Camera>().Where(c=>c.enabled).Select(c=>new{camera=c.name,c.orthographic,c.allowHDR}).ToArray();
 var facts=new{unity=Application.unityVersion,active=scene.isLoaded,nodes=nodes.Length,missing=missing.Take(10).ToArray(),
    cards=components.Where(c=>c is MonoBehaviour).GroupBy(c=>c.GetType().FullName).ToDictionary(g=>g.Key,g=>g.Count()),
    input=UnityEditor.PackageManager.PackageInfo.FindForAssembly(typeof(UnityEngine.InputSystem.Key).Assembly)?.version,
    cameras=picture,pipeline=UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline?.name};
 var dir=Path.GetFullPath("Builds/Cutouts-"+Guid.NewGuid().ToString("N"));
 if(Directory.Exists(dir))throw new IOException("Use a fresh folder");
 // Select a demo using the same serialized field exposed by the Inspector.
 // Leave the source on disk unchanged.
 var hub=components.OfType<WorkshopManager>().Single();
 hub.StartScene="Pinball";
 var trace=Path.GetFullPath("Inputs/ArcObserver.js");
 File.WriteAllText(trace,File.ReadAllText("Inputs/GameFrame.js")+"\n"+File.ReadAllText(Path.GetFullPath("Inputs/ArcTrace.js")));
 var config=new PolySpecs.Editor.BuildOptions{
    mode=PolySpecs.Editor.BuildMode.Standalone,includeBuildScenes=true,textureLimit=1024,gameView=true,
    packageId="dev.polyspecs.tests.cutouts",
    screenKeys="Space",extension=trace,
    displayAspect=16f/9f,apiUsageFrame=-1,recordFrameIntervals=true
 };
 var report=PolySpecs.Editor.LensBuild.Build(dir,config,true);
 File.WriteAllText(Path.Combine(dir,"inspection.json"),Newtonsoft.Json.JsonConvert.SerializeObject(report));
 return new{facts,dir,report.methods,report.packageBytes,report.accepted,report.signatureVerified,
    errors=report.issues.Count(i=>i.severity=="error"),warnings=report.issues.Count(i=>i.severity=="warning"),
    codes=report.issues.GroupBy(i=>i.code).Select(g=>g.Key+"="+g.Count()).Take(24).ToArray(),
    first=report.issues.Where(i=>i.severity=="error").Take(4).ToArray()};
}finally{
 if(string.IsNullOrEmpty(lastPath))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
 else EditorSceneManager.OpenScene(lastPath);
}
