using System;
using System.IO;
using System.Linq;
using RootMotion.FinalIK;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var active=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||active.isDirty||SceneManager.sceneCount!=1||
    active.path!="Assets/Compatibility/Stage.unity"||!Application.dataPath.EndsWith("/.work/CompatLab/Assets"))
    throw new Exception("Use the clean compatibility lab.");
var path="Assets/Compatibility/Detail.unity";
if(File.Exists(path))return "Scene already exists";
// Stage a private copy of the entire local sample. Never save to its source.
var original=AssetDatabase.GetAllAssetPaths().Single(p=>p.EndsWith("/VRIK/VRIK (Basic).unity"));
var scene=EditorSceneManager.OpenScene(original,OpenSceneMode.Additive);
try{
    SceneManager.SetActiveScene(scene);
    var roots=scene.GetRootGameObjects();
    var trial=new GameObject("Client").AddComponent<DetailTrial>();
    var ik=roots.Single(n=>n.name.StartsWith("Dummy (")).GetComponent<VRIK>();
    trial.rig=ik;
    trial.viewer=roots.SelectMany(n=>n.GetComponentsInChildren<Camera>()).Single(c=>c.CompareTag("MainCamera"));
    var levels=trial.levels=ik.gameObject.AddComponent<VRIKLODController>();
    levels.LODRenderer=ik.GetComponentsInChildren<SkinnedMeshRenderer>().Single();
    if(!EditorSceneManager.SaveScene(scene,path,true))throw new Exception("Copy failed");
    return path;
}finally{
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene,true);
}
