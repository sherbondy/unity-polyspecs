using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UIElements;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||SceneManager.sceneCount!=1||
   Directory.GetParent(Application.dataPath).Name!="CompatLab"||previous.path!="Assets/Compatibility/Stage.unity")
    throw new Exception("Use the clean CompatLab project.");
const string panelPath="Assets/Compatibility/FlightPanel.asset";
const string path="Assets/Compatibility/Flight.unity";
if(File.Exists(path)||File.Exists(panelPath))throw new Exception("Flight already exists.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
try{
    var panel=ScriptableObject.CreateInstance<PanelSettings>();
    panel.scaleMode=PanelScaleMode.ConstantPixelSize;
    panel.referenceResolution=new Vector2Int(960,540);
    AssetDatabase.CreateAsset(panel,panelPath);
    new GameObject("Viewer").AddComponent<Camera>().tag="MainCamera";
    var host=new GameObject("Client");
    host.SetActive(false);
    host.AddComponent<UIDocument>().panelSettings=panel;
    host.AddComponent<FlightTrial>();
    host.SetActive(true);
    if(!EditorSceneManager.SaveScene(scene,path))throw new Exception("Flight scene was not saved.");
    return new{scene.path};
}
finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
