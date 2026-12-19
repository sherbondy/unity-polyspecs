using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using System;
using System.IO;
using System.Linq;
using PolySpecs.Editor;
using PackageInfo = UnityEditor.PackageManager.PackageInfo;
var previous=SceneManager.GetActiveScene();
if(previous.isDirty||!Application.isBatchMode||Application.isPlaying||SceneManager.sceneCount!=1||PlayToLens.Enabled)
    throw new InvalidOperationException("Use a clean offline project");
string asset="Assets/Samples/Input System/6.7.0/Rebinding UI/RebindingUISampleScene.unity";
var package = PackageInfo.GetAllRegisteredPackages().Single(p=>p.name=="com.unity.inputsystem");
var source=Path.Combine(package.resolvedPath, "Samples~/RebindingUI");
var imported=Path.GetDirectoryName(asset);
if(package.version!="6.7.0")throw new InvalidOperationException("Check this capture against Input System 6.7.0");
var files=Directory.GetFiles(source,"*",SearchOption.AllDirectories)
    .Where(file=>!file.EndsWith(".meta",StringComparison.Ordinal)&&!Path.GetFileName(file).StartsWith(".",StringComparison.Ordinal)).ToArray();
Action verify=()=>{
    if(files.Length<75)throw new IOException("The local package is incomplete");
    foreach(var file in files){
        var target=Path.Combine(imported,Path.GetRelativePath(source,file));
        if(!File.ReadAllBytes(file).SequenceEqual(File.ReadAllBytes(target)))throw new IOException("Modified sample asset "+target);
    }
};
verify();
var scene=EditorSceneManager.OpenScene(asset,OpenSceneMode.Additive);
var options=new PolySpecs.Editor.BuildOptions{
        gameView=true,screenControls=ScreenControls.PointerOnly,displayAspect=16f/9f,
        extension=Path.GetFullPath("Inputs/RebindingGameplayTrace.js"),
        recordFrameIntervals=true,apiUsageFrame=168,packageId="dev.polyspecs.tests.rebinding"
};
var dir=Path.GetFullPath("Builds/Rebind-"+Guid.NewGuid().ToString("N"));
try{
    SceneManager.SetActiveScene(scene);
    var report=LensBuild.Build(dir,options);
    verify();
    if(report.accepted&&report.signatureVerified)File.WriteAllText("Builds/latest-remap.txt",dir);
    return new {dir,package.version,compared=files.Length,report.packageBytes,report.signatureVerified,report.Failed,report.methods,report.accepted,count=report.issues.Count,issues=report.issues.Take(1024).ToArray()};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
