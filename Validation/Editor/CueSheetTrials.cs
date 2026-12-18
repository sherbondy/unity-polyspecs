using System;
using System.IO;
using UnityEngine;
using UnityEditor;
using UnityEngine.SceneManagement;
using UnityEditor.SceneManagement;
using PolySpecs.Checks;
using PolySpecs.Editor;
using Newtonsoft.Json.Linq;

var old=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||SceneManager.sceneCount!=1||old.isDirty||
   string.IsNullOrEmpty(old.path)||EditorUtility.scriptCompilationFailed)
    throw new InvalidOperationException("Use a saved batch test scene.");
var refPath="Builds/Captures/cue-sheet.json";
var reference=JObject.Parse(File.ReadAllText(refPath));
if((string)reference["unity"]!=Application.unityVersion)throw new InvalidDataException("Check Unity version");
if((string)reference["trial"]!=CueSheetFactory.Hash("Assets/BridgeChecks/Runtime/CueSheetTrial.cs")||
   (string)reference["capture"]!=CueSheetFactory.Hash("Assets/BridgeChecks/PlayMode/CueSheetChecks.cs"))
   throw new InvalidDataException("Run CueSheetChecks again for these sources.");
var key="Sheet-"+Guid.NewGuid().ToString("N");
var guid=AssetDatabase.CreateFolder("Assets",key);
var directory="Assets/"+key;
if(AssetDatabase.GUIDToAssetPath(guid)!=directory)throw new IOException("Fixture folder");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
try{
    SceneManager.SetActiveScene(scene);
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*3;
    CueSheetFactory.Create(new GameObject("Cue sheet"),directory);
    var path=Path.GetFullPath("Builds/CueSheet-"+Guid.NewGuid().ToString("N"));
    var report=LensBuild.Build(path,new PolySpecs.Editor.BuildOptions{
        packageId="dev.polyspecs.tests.cuesheet",includeAudio=false,
        extension=Path.GetFullPath("AgentScripts/CueSheetTrace.js"),apiUsageFrame=-1
    });
    if(report.accepted&&report.signatureVerified){
        File.Copy(refPath,Path.Combine(path,"reference.json"));
        File.WriteAllText("Builds/latest-cuesheet.txt",path);
    }
    return new{path,report.accepted,report.signatureVerified,report.methods,report.packageBytes,report.issues};
}finally{
    SceneManager.SetActiveScene(old);
    EditorSceneManager.CloseScene(scene,true);
    if(AssetDatabase.GUIDToAssetPath(guid)==directory)AssetDatabase.DeleteAsset(directory);
}
