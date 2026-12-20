using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
var prior=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||Application.productName!="Unity Playground"||
   !Application.dataPath.EndsWith("/.work/Unity67/Playroom/Assets",StringComparison.Ordinal)||
   prior.isDirty||SceneManager.sceneCount!=1||EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new Exception("Check private comparison scene");
var pathBefore=prior.path;
const string stage="Assets/Stage.unity";
if(File.Exists(stage)||File.Exists(stage+".meta")||!File.Exists("Inputs/SequenceTrace.js")||File.Exists("Assets/SequenceCapture.cs"))
    throw new Exception("Use a clean capture project");
var files=Directory.GetFiles("Assets/UnityTechnologies/Playground/Examples","*.unity",SearchOption.AllDirectories)
    .OrderBy(n=>n,StringComparer.Ordinal).ToArray();
if(files.Length!=7)throw new InvalidDataException("Expected seven game scenes");
var dest=Path.GetFullPath("Builds/Campaign-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(dest);
try{
    var clean=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    if(!EditorSceneManager.SaveScene(clean,stage))throw new IOException("Cannot save empty stage");
    var report=LensBuild.Build(dest,new PolySpecs.Editor.BuildOptions{
        mode=BuildMode.Standalone, includeAudio=true, gameView=true, displayAspect=16f/9f,
        packageId="dev.polyspecs.tests.sequence",apiUsageFrame=-1,
        extension=Path.GetFullPath("Inputs/SequenceTrace.js"),
        additionalScenes=files
    });
    if(report.accepted&&report.signatureVerified)File.WriteAllText("Builds/latest-sequence.txt",dest);
    return new {dest,report.accepted,report.signatureVerified,report.packageBytes,report.methods,report.sceneRankedPhysics,
        errors=report.issues.Where(x=>x.severity=="error").Take(5).ToArray()};
}finally{
    if(string.IsNullOrEmpty(pathBefore))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    else EditorSceneManager.OpenScene(pathBefore,OpenSceneMode.Single);
    if(File.Exists(stage))AssetDatabase.DeleteAsset(stage);
}
