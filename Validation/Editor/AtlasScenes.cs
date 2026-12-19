using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using TMPro;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||SceneManager.sceneCount!=1||
   Directory.GetParent(Application.dataPath).Name!="CompatLab"||previous.path!="Assets/Compatibility/Stage.unity")
    throw new Exception("Use the clean CompatLab project.");
const string path="Assets/Compatibility/Atlas.unity";
if(File.Exists(path))throw new Exception("Atlas already exists.");
var source=AssetDatabase.LoadAssetAtPath<Font>("Assets/TextMesh Pro/Fonts/LiberationSans.ttf");
if(!source)throw new Exception("Import TMP Essential Resources.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
try{
    var cam=new GameObject("Viewer").AddComponent<Camera>();
    cam.transform.position=new Vector3(0,0,-10);
    cam.orthographic=true;
    cam.orthographicSize=6;
    cam.tag="MainCamera";
    var host=new GameObject("Client").AddComponent<AtlasTrial>();
    host.source=source;
    var caption=new GameObject("Caption",typeof(RectTransform)).AddComponent<TextMeshPro>();
    caption.rectTransform.sizeDelta=new Vector2(28,4);
    caption.transform.position=new Vector3(0,1,0);
    var canvas=new GameObject("Canvas",typeof(RectTransform)).AddComponent<Canvas>();
    canvas.renderMode=RenderMode.ScreenSpaceOverlay;
    var label=new GameObject("Label",typeof(RectTransform)).AddComponent<TextMeshProUGUI>();
    label.transform.SetParent(canvas.transform,false);
    label.rectTransform.sizeDelta=new Vector2(600,90);
    label.rectTransform.anchoredPosition=new Vector2(0,-60);
    foreach(var item in new TMP_Text[]{caption,label}){
        item.font=TMP_Settings.defaultFontAsset;
        item.text="";
        item.alignment=TextAlignmentOptions.Center;
        item.fontSize=item==caption?5:20;
    }
    host.world=caption;
    host.panel=label;
    if(!EditorSceneManager.SaveScene(scene,path))throw new Exception("Atlas scene was not saved.");
    return new{scene.path};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
