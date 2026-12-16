using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var active=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||active.isDirty||SceneManager.sceneCount!=1||
    active.path!="Assets/Compatibility/Stage.unity"||!Application.dataPath.EndsWith("/.work/CompatLab/Assets"))
    throw new Exception("Use the clean compatibility lab.");
var path="Assets/Compatibility/Gait.unity";
if(File.Exists(path))return "Scene already exists";
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
try{
    SceneManager.SetActiveScene(scene);
    new GameObject("Viewer").AddComponent<Camera>().tag="MainCamera";
    var trial=new GameObject("Client").AddComponent<GaitTrial>();
    var prop=new GameObject("Prop",typeof(BoxCollider),typeof(Rigidbody));
    prop.transform.position=new Vector3(.45f,.36f,1.75f);
    prop.transform.rotation=Quaternion.Euler(12,24,-15);
    prop.GetComponent<Rigidbody>().isKinematic=true;
    var box=prop.GetComponent<BoxCollider>();
    box.size=new Vector3(.22f,.18f,.33f);
    trial.prop=box;
    trial.marker=new GameObject("Response").transform;
    if(!EditorSceneManager.SaveScene(scene,path))throw new Exception("Scene save");
    return path;
}finally{
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene,true);
}
