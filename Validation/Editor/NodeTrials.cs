using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using UnityEditor.Build.Reporting;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||SceneManager.sceneCount!=1||
    !Application.dataPath.EndsWith("/.work/Unity67/Room/Assets",StringComparison.Ordinal)||
    EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use the isolated Room project in batch mode.");
var path=previous.path;
const string assets="Assets/NodeTests";
var root=Path.GetFullPath("Builds/Rigs-"+Guid.NewGuid().ToString("N"));
if(Directory.Exists(root)||Directory.Exists(assets))throw new InvalidOperationException("Choose a fresh output.");
Directory.CreateDirectory(root);
if(String.IsNullOrEmpty(AssetDatabase.CreateFolder("Assets","NodeTests")))
    throw new InvalidOperationException("Cannot create generated assets.");
var labels=new[]{"trackednodes"};
var scenes=labels.Select(label=>assets+"/"+label+".unity").ToArray();
var receipts=new System.Collections.Generic.List<object>();
try{
    for(int index=0;index<labels.Length;index++){
        string label=labels[index],source=scenes[index];
        var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
        var camera=new GameObject("Main Camera").AddComponent<Camera>();
        camera.tag="MainCamera";
        camera.orthographic=true;
        camera.orthographicSize=5;
        camera.transform.position=new Vector3(0,0,-10);
        new GameObject("Client").AddComponent<NodeTrial>();
        if(!EditorSceneManager.SaveScene(scene,source))throw new InvalidOperationException("Cannot save "+label);
        var dir=Path.Combine(root,label);
        var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
            mode=PolySpecs.Editor.BuildMode.Standalone,gameView=false,packageId="dev.polyspecs.tests."+label,
            extension=Path.GetFullPath("Inputs/NodeTrace.js"),apiUsageFrame=-1
        });
        File.WriteAllText(Path.Combine(dir,"analysis.json"),Newtonsoft.Json.JsonConvert.SerializeObject(report));
        if(!report.accepted||!report.signatureVerified||report.packageBytes>25000000)
            throw new InvalidOperationException(label+" failed export. See "+dir+"/analysis.json");
        receipts.Add(new{label,report.packageBytes,report.methods,report.sha256});
    }
    return new{dir=root,receipts};
}finally{
    if(string.IsNullOrEmpty(path))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    else EditorSceneManager.OpenScene(path,OpenSceneMode.Single);
    if(!AssetDatabase.DeleteAsset(assets))throw new InvalidOperationException("Failed to remove generated test assets.");
}
