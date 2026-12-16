using System;
using System.Linq;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using Object=UnityEngine.Object;

var original=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Directory.GetParent(Application.dataPath).Name!="ClothLab"||
   Application.isPlaying||SceneManager.sceneCount!=1||original.isDirty||EditorApplication.isCompiling)
    throw new InvalidOperationException("Use the clean cloth test project.");
if(string.IsNullOrEmpty(original.path))throw new InvalidOperationException("Open a saved, empty scene first.");
var root=Path.GetFullPath("Builds/ClothPlayer-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(root);
var target="Assets/ClothTests/FabricApi.unity";
var test=EditorSceneManager.OpenScene("Assets/ClothTests/Sheets.unity",OpenSceneMode.Additive);
SceneManager.SetActiveScene(test);
try {
    var sheets=test.GetRootGameObjects().OrderBy(g=>g.name).Where(g=>g.GetComponent<Cloth>()).Select(g=>g.GetComponent<Cloth>()).ToArray();
    var host=new GameObject("Client");
    var script=host.AddComponent<ClothApiTrial>();
    script.cloth=sheets[0];script.capsule=sheets[2];script.sphere=sheets[3];
    if(!EditorSceneManager.SaveScene(test,target))throw new IOException("API scene");
    var recorder=host.AddComponent<ClothApiCapture>();recorder.trial=script;
    var capture="Assets/ClothTests/CaptureApi.unity";
    if(!EditorSceneManager.SaveScene(test,capture))throw new IOException("API player");
    SceneManager.SetActiveScene(original);
    EditorSceneManager.CloseScene(test,true);
    var settings=sheets.Length;
    var build=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=new[]{capture},target=BuildTarget.StandaloneOSX,options=BuildOptions.StrictMode,
        locationPathName=Path.Combine(root,"Fabric.app")
    });
    if(build.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)
        throw new Exception(build.summary.result+" with "+build.summary.totalErrors+" errors");
    File.WriteAllText("Builds/latest-clothapi.txt",root);
    return new{root,settings,build.summary.totalSize,build.summary.totalErrors,build.summary.totalWarnings};
}finally{
    if(test.IsValid()&&test.isLoaded){SceneManager.SetActiveScene(original);EditorSceneManager.CloseScene(test,true);}
}
