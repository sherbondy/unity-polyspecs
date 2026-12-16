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
var path="Assets/Compatibility/Ribbons.unity";
if(File.Exists(path))return "Scene already exists";
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
try{
    SceneManager.SetActiveScene(scene);
    var camera=new GameObject("Eye").AddComponent<Camera>();
    camera.tag="MainCamera";
    camera.transform.position=new Vector3(0,0,-1.4f);
    var trial=new GameObject("Client").AddComponent<RibbonsTrial>();
    camera.orthographic=true;camera.orthographicSize=.28f;
    trial.eye=camera;
    trial.trail=new GameObject("Ribbon").AddComponent<TrailRenderer>();
    trial.trail.startWidth=.01f;trial.trail.endWidth=.004f;
    trial.trail.time=.8f;trial.trail.minVertexDistance=.005f;
    trial.trail.startColor=new Color(0,1,.6f);trial.trail.endColor=new Color(.28f,.48f,1);
    trial.trail.sharedMaterial=AssetDatabase.GetBuiltinExtraResource<Material>("Sprites-Default.mat");
    trial.lamp=new GameObject("Key").AddComponent<Light>();
    trial.lamp.type=LightType.Directional;trial.lamp.shadows=LightShadows.Soft;
    trial.lamp.shadowStrength=.8f;
    trial.lamp.transform.rotation=Quaternion.Euler(45,-32,0);
    if(!EditorSceneManager.SaveScene(scene,path))throw new Exception("Scene save");
    return path;
}finally{
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene,true);
}
