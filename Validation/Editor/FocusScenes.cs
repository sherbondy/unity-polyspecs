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
var path="Assets/Compatibility/Focus.unity";
if(File.Exists(path))return "Scene already exists";
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
try{
    SceneManager.SetActiveScene(scene);
    new GameObject("Viewer").AddComponent<Camera>().tag="MainCamera";
    var client=new GameObject("Client").AddComponent<FocusTrial>();
    var obj=new GameObject("Panel",typeof(RectTransform),typeof(Canvas),typeof(UnityEngine.UI.GraphicRaycaster));
    obj.GetComponent<Canvas>().renderMode=RenderMode.WorldSpace;
    var panel=client.panel=obj.GetComponent<RectTransform>();
    panel.sizeDelta=new Vector2(480,380);
    panel.position=new Vector3(0,0,1);panel.localScale=Vector3.one*.0016f;
    client.sprite=AssetDatabase.GetBuiltinExtraResource<Sprite>("UI/Skin/UISprite.psd");
    if(!client.sprite)throw new Exception("Missing Unity sprite");
    new GameObject("Input").AddComponent<UnityEngine.EventSystems.EventSystem>();
    if(!EditorSceneManager.SaveScene(scene,path))throw new Exception("Scene save");
    return path;
}finally{
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene,true);
}
