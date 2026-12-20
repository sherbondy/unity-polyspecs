using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;

// Run in a private working copy of InputSystem_Warriors. The observer
// receives no expected poses or state identifiers.
var prior=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||prior.isDirty||SceneManager.sceneCount!=1||
   Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="Warriors"||
   EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean Warriors project.");
var source=Directory.GetFiles("Assets","Scene_Example_Warriors.unity",SearchOption.AllDirectories).Single();
var output=Path.GetFullPath("Builds/Pilot-"+Guid.NewGuid().ToString("N"));
var dir=Path.Combine(output,"00");
Directory.CreateDirectory(dir);
try{
    var scene=EditorSceneManager.OpenScene(source,OpenSceneMode.Single);
    var options=new PolySpecs.Editor.BuildOptions {
        mode=BuildMode.Standalone,includeAudio=true,gameView=true,displayAspect=16f/9f,
        packageId="dev.polyspecs.tests.warriors",apiUsageFrame=-1,
        extension=Path.GetFullPath("Inputs/WarriorsTrace.js"),
        managedPackages=new[]{"com.unity.cinemachine","com.unity.splines"}.Where(id=>
            UnityEditor.PackageManager.PackageInfo.GetAllRegisteredPackages().Any(p=>p.name==id)).ToArray()
    };
    var report=LensBuild.Build(dir,options);
    var errors=report.issues.Where(z=>z.severity=="error").GroupBy(z=>z.code).ToDictionary(g=>g.Key,g=>g.Count());
    if(report.accepted&&report.signatureVerified&&!scene.isDirty)
        File.WriteAllText("Builds/latest-warriors.txt",dir);
    return new{output,rows=new[]{new{name=scene.name,dirty=scene.isDirty,report.accepted,report.signatureVerified,
        report.packageBytes,report.objects,report.scripts,report.methods,errors,issues=report.issues.Count}}};
}finally{
    if(!string.IsNullOrEmpty(prior.path))EditorSceneManager.OpenScene(prior.path,OpenSceneMode.Single);
    else EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
}
