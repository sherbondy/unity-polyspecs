using System;
using System.IO;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using UnityEngine.UIElements;
var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||
    Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path)||SceneManager.sceneCount!=1)
    throw new Exception("Use the clean SampleLab project.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var settings=ScriptableObject.CreateInstance<PanelSettings>();
try{
    new GameObject("Viewer").AddComponent<Camera>().tag="MainCamera";
    var host=new GameObject("Client");host.SetActive(false);
    settings.referenceResolution=new Vector2Int(960,540);
    settings.scaleMode=PanelScaleMode.ConstantPixelSize;
    var doc=host.AddComponent<UIDocument>();
    doc.panelSettings=settings;
    var client=host.AddComponent<TransitionTrial>();
    client.sheet=UnityEditor.AssetDatabase.LoadAssetAtPath<StyleSheet>("Assets/CanvasLab/Transition.uss");
    if(!client.sheet)throw new Exception("Install Transition.uss with the validation client.");
    host.SetActive(true);
    var dir=Path.GetFullPath("Builds/Http-"+Guid.NewGuid().ToString("N"));
    var opts=new PolySpecs.Editor.BuildOptions { apiUsageFrame=-1,packageId="dev.polyspecs.tests.transition",
        extension=Path.GetFullPath("Inputs/StyleTransitionTrace.js") };
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified){File.WriteAllText("Builds/transition-failed.json",Newtonsoft.Json.JsonConvert.SerializeObject(report.issues));return new{report.issues};}
    File.WriteAllText("Builds/latest-transition.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    UnityEngine.Object.DestroyImmediate(settings);
}
