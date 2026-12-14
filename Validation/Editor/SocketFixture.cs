using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.XR.Content.Interaction;
using PolySpecs.Measurements;

var previous=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||
    Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Use a clean saved scene in SampleLab.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
try{
    string token="PolySpecsSockets-"+Guid.NewGuid().ToString("N");
    string folder=AssetDatabase.GUIDToAssetPath(AssetDatabase.CreateFolder("Assets",token));
    if(folder!="Assets/"+token)throw new InvalidOperationException("Could not make fixture folder");
    var good=ScriptableObject.CreateInstance<Key>();
    var other=ScriptableObject.CreateInstance<Key>();
    AssetDatabase.CreateAsset(good,folder+"/Green.asset");
    AssetDatabase.CreateAsset(other,folder+"/Amber.asset");
    var root=new GameObject("Sockets");
    SocketRig.Create(root,good,other);
    var path=folder+"/Sockets.prefab";
    var prefab=PrefabUtility.SaveAsPrefabAsset(root,path);
    if(!prefab)throw new InvalidOperationException("Could not save socket test rig");
    Directory.CreateDirectory("Builds");
    File.WriteAllText("Builds/sockets-prefab.txt",path);
    return new{folder,path,tiles=prefab.GetComponentInChildren<SocketReadout>().tiles.Length};
}finally{
    SceneManager.SetActiveScene(previous);EditorSceneManager.CloseScene(scene,true);
}
