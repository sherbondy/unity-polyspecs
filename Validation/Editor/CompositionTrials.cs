using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEditor.PackageManager.UI;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using System.Linq;
using System.IO;
using System;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||SceneManager.sceneCount!=1)
    throw new InvalidOperationException("Use a clean batch project");
var pkg=UnityEditor.PackageManager.PackageInfo.GetAllRegisteredPackages().Single(p=>p.name=="com.unity.inputsystem");
var sample=Sample.FindByPackage(pkg.name,pkg.version).Single(s=>s.displayName=="IME Input");
if(!sample.isImported)throw new InvalidOperationException("Import the IME Input sample first");
if(!Sample.FindByPackage(pkg.name,pkg.version).Single(s=>s.displayName=="Rebinding UI").isImported)
    throw new InvalidOperationException("The sample Canvas requires Rebinding UI");
var asset=Path.Combine(FileUtil.GetProjectRelativePath(sample.importPath),"IMEInputScene.unity");
var files=new[]{"IMEInputScene.unity","IMEInputHandler.cs"};
Action verify=()=>{
    foreach(var f in files)
        if(!File.ReadAllBytes(Path.Combine(pkg.resolvedPath,"Samples~/IMEInput",f))
            .SequenceEqual(File.ReadAllBytes(Path.Combine(sample.importPath,f))))throw new IOException("Modified "+f);
};
verify();
var dir=Path.GetFullPath("Builds/Typing-"+Guid.NewGuid().ToString("N"));
var scene=EditorSceneManager.OpenScene(asset,OpenSceneMode.Additive);
try{
    SceneManager.SetActiveScene(scene);
    var options=new PolySpecs.Editor.BuildOptions{
        gameView=true,screenControls=ScreenControls.PointerOnly,displayAspect=16f/9f,
        recordFrameIntervals=true,apiUsageFrame=124,packageId="dev.polyspecs.tests.composition",includeAudio=false,
        extension=Path.GetFullPath("Inputs/CompositionTrace.js")
    };
    var report=LensBuild.Build(dir,options);
    verify();
    if(report.accepted&&report.signatureVerified)File.WriteAllText("Builds/latest-composition.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.Failed,report.accepted,report.signatureVerified,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
