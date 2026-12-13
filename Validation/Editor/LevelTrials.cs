using System;
using System.Linq;
using System.IO;
using Newtonsoft.Json;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Checks;
using PolySpecs.Editor;
using System.Reflection;

var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/levels-"+Guid.NewGuid().ToString("N"));
string created=null;
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.levels",includeAudio=false};
    var root=AssetDatabase.GUIDToAssetPath(AssetDatabase.CreateFolder("Assets","TemporaryLevels"+Guid.NewGuid().ToString("N")));
    if(string.IsNullOrEmpty(root))throw new Exception("Temporary project directory unavailable.");
    created=root;
    if(!EditorSceneManager.SaveScene(trial,root+"/Dock.unity"))throw new Exception("Could not stage Dock");
    var other=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
    try{
        SceneManager.SetActiveScene(other);
        var view=new GameObject("Lagoon view").AddComponent<Camera>();view.tag="MainCamera";
        view.transform.position=new Vector3(.25f,0,-2);
        var label=new GameObject("Destination").AddComponent<TextMesh>();
        label.text="Lagoon";label.anchor=TextAnchor.MiddleCenter;label.fontSize=48;label.characterSize=.025f;
        label.transform.position=Vector3.right*.25f;
        label.gameObject.AddComponent<LevelMarker>();
        var cube=GameObject.CreatePrimitive(PrimitiveType.Cube);cube.name="Lagoon cube";
        cube.transform.position=new Vector3(.25f,-.23f,0);cube.transform.localScale=Vector3.one*.16f;
        if(!EditorSceneManager.SaveScene(other,root+"/Lagoon.unity"))throw new Exception("Could not stage Lagoon");
    }finally{
        SceneManager.SetActiveScene(trial);
        EditorSceneManager.CloseScene(other,true);
    }
    var gate=GameObject.CreatePrimitive(PrimitiveType.Sphere);gate.name="Gate";gate.transform.localScale=Vector3.one*.15f;
    gate.AddComponent<LevelMarker>().entry=true;
    var runner=new GameObject("Runner").AddComponent<LevelRunner>();runner.before=gate;
    if(!EditorSceneManager.SaveScene(trial,root+"/Dock.unity"))throw new Exception("Could not stage Dock");
    opts.additionalScenes=new[]{root+"/Lagoon.unity"};
    int before=EditorSceneManager.previewSceneCount;
    var report=LensBuild.Build(dir,opts);
    if(EditorSceneManager.previewSceneCount!=before||SceneManager.GetActiveScene()!=trial)throw new Exception("Scene transaction leaked");
    if(report.Failed)return new{dir,report.issues};
    File.WriteAllText("Builds/latest-levels.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    if(created!=null&&created.StartsWith("Assets/TemporaryLevels",StringComparison.Ordinal))AssetDatabase.DeleteAsset(created);
}
