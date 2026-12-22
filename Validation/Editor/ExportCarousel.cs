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
 !Application.dataPath.EndsWith("/.work/Unity67/Carousel/Assets",StringComparison.Ordinal)||last.isDirty||SceneManager.sceneCount!=1||
 EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Open the private carousel project in batch mode.");
const string path="Assets/Scenes/DemoScene_UI_final.unity";
var lastPath=last.path;
var scene=EditorSceneManager.OpenScene(path,OpenSceneMode.Single);
try{
 var nodes=scene.GetRootGameObjects().SelectMany(o=>o.GetComponentsInChildren<Transform>(true)).ToArray();
 var components=nodes.SelectMany(t=>t.GetComponents<Component>()).ToArray();
 var missing=nodes.Where(t=>GameObjectUtility.GetMonoBehavioursWithMissingScriptCount(t.gameObject)>0).Select(t=>t.name).ToArray();
 var picture=components.OfType<Camera>().Where(c=>c.enabled).Select(c=>new{camera=c.name,c.orthographic,c.allowHDR}).ToArray();
 var panels=components.OfType<Canvas>().Where(c=>c.isRootCanvas).Select(c=>new{render=c.renderMode.ToString(),c.name}).ToArray();
 var game=components.OfType<CarouselController>().Single();
 var shown=game.carouselCardBehaviours;
 if(shown==null||shown.Any(c=>!c||!c.cardData))throw new InvalidOperationException("Upgrade lost a card prefab");
 var facts=new{unity=Application.unityVersion,active=scene.isLoaded,nodes=nodes.Length,missing=missing.Take(10).ToArray(),cards=shown.Length,
    input=new[]{game.leftKey.ToString(),game.rightKey.ToString(),game.activateKey.ToString()},
    profile=game.profilePanelUI&&game.profilePanelUI.profileDisplayName,
    sceneVfx=components.OfType<UIParticles>().Count(),text=components.OfType<TMPro.TMP_Text>().Count(),
    layers=components.Count(c=>c&&c.GetType().Name=="PostProcessLayer"),
    profiles=components.Count(c=>c&&c.GetType().Name=="PostProcessVolume"),
    ugui=UnityEditor.PackageManager.PackageInfo.FindForAssembly(typeof(UnityEngine.UI.Graphic).Assembly)?.version,
    cameras=picture,panels,pipeline=UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline?.name};
 if(missing.Length>0||facts.cards!=4||!facts.profile||facts.ugui!="2.7.0"||facts.pipeline!=null||
    !facts.input.SequenceEqual(new[]{"LeftArrow","RightArrow","Return"}))
    throw new InvalidDataException("Check the original game scene and Built-in pipeline.");
 var dir=Path.GetFullPath("Builds/Carousel-"+Guid.NewGuid().ToString("N"));
 if(Directory.Exists(dir))throw new IOException("Use a fresh folder");
 var config=new PolySpecs.Editor.BuildOptions{
    mode=PolySpecs.Editor.BuildMode.Standalone,textureLimit=1024,gameView=true,
    extension=Path.GetFullPath("Inputs/Carousel.js"),packageId="dev.polyspecs.tests.carousel",
    screenKeys="LeftArrow Return RightArrow",
    displayAspect=16f/9f,apiUsageFrame=-1,recordFrameIntervals=true
 };
 var report=PolySpecs.Editor.LensBuild.Build(dir,config,true);
 if(!report.accepted||!report.signatureVerified||report.packageBytes>25000000)
    throw new InvalidDataException("Check the export at "+dir);
 var output=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
    scenes=new[]{path},locationPathName=dir+"/Wheel.app",target=BuildTarget.StandaloneOSX,
    extraScriptingDefines=new[]{"POLYSPECS_WHEEL_PLAYER"},options=UnityEditor.BuildOptions.StrictMode
 });
 if(output.summary.result!=BuildResult.Succeeded||output.summary.totalErrors!=0)
    throw new InvalidOperationException("Unable to build the macOS reference player.");
 var player=output.summary.totalErrors;
 File.WriteAllText(Path.Combine(dir,"inspection.json"),Newtonsoft.Json.JsonConvert.SerializeObject(report));
 return new{facts,dir,player,report.methods,report.packageBytes,report.accepted,report.signatureVerified,
    errors=report.issues.Count(i=>i.severity=="error"),warnings=report.issues.Count(i=>i.severity=="warning"),
    codes=report.issues.GroupBy(i=>i.code).Select(g=>g.Key+"="+g.Count()).Take(24).ToArray(),
    first=report.issues.Where(i=>i.severity=="error").Take(4).ToArray()};
}finally{
 if(string.IsNullOrEmpty(lastPath))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
 else EditorSceneManager.OpenScene(lastPath);
}
