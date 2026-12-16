using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.SceneManagement;

var active=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||active.isDirty||SceneManager.sceneCount!=1||
    active.path!="Assets/Compatibility/Stage.unity"||!Application.dataPath.EndsWith("/.work/CompatLab/Assets"))
    throw new Exception("Use the clean compatibility lab.");
var path="Assets/Compatibility/Curves.unity";
if(File.Exists(path))return "Scene already exists";
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
try{
    SceneManager.SetActiveScene(scene);
    var camera=new GameObject("Eye").AddComponent<Camera>();
    camera.tag="MainCamera";
    camera.transform.position=new Vector3(0,0,-1.4f);
    var trial=new GameObject("Client").AddComponent<CurvesTrial>();
    var mount=new GameObject("Meter",typeof(RectTransform),typeof(Canvas),typeof(CanvasGroup));
    var canvas=mount.GetComponent<Canvas>();
    canvas.renderMode=RenderMode.WorldSpace;
    canvas.worldCamera=camera;
    var surface=(RectTransform)mount.transform;
    surface.sizeDelta=new Vector2(380,220);
    surface.localScale=Vector3.one*.002f;
    trial.panel=mount.GetComponent<CanvasGroup>();
    var tile=new GameObject("Tile",typeof(RectTransform),typeof(Image),typeof(LayoutElement));
    var rect=(RectTransform)tile.transform;
    rect.SetParent(surface,false);
    rect.anchoredPosition=new Vector2(-50,12);
    rect.sizeDelta=new Vector2(80,52);
    trial.tile=tile.GetComponent<Image>();
    trial.tile.color=new Color(.32f,.54f,.98f,.9f);
    trial.tile.type=Image.Type.Filled;
    trial.tile.fillMethod=Image.FillMethod.Horizontal;
    trial.tile.fillAmount=.12f;
    trial.layout=tile.GetComponent<LayoutElement>();
    trial.layout.minWidth=20;trial.layout.minHeight=15;
    trial.layout.preferredWidth=50;trial.layout.preferredHeight=30;
    trial.layout.flexibleWidth=1;trial.layout.flexibleHeight=.5f;
    var slider=new GameObject("Progress",typeof(RectTransform),typeof(Slider));
    slider.transform.SetParent(surface,false);
    trial.slider=slider.GetComponent<Slider>();
    trial.slider.value=.08f;
    var bar=new GameObject("Level",typeof(RectTransform),typeof(Image));
    bar.transform.SetParent(slider.transform,false);
    trial.slider.fillRect=(RectTransform)bar.transform;
    if(!EditorSceneManager.SaveScene(scene,path))throw new Exception("Scene save");
    return path;
}finally{
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene,true);
}
