using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;
using TMPro;
using DamageNumbersPro;

var active = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || active.isDirty || SceneManager.sceneCount != 1 ||
    Directory.GetParent(Application.dataPath).Name != "CompatLab")
    throw new Exception("Use a clean private CompatLab project.");
if(string.IsNullOrEmpty(active.path))active=EditorSceneManager.OpenScene("Assets/Scenes/SampleScene.unity");
if(!AssetDatabase.IsValidFolder("Assets/Compatibility"))
    AssetDatabase.CreateFolder("Assets","Compatibility");
var keys = new[] { "Reach", "Timeline", "Async", "Letter", "Numbers" };
foreach (string key in keys)
{
    var file="Assets/Compatibility/" + key + ".unity";
    if (File.Exists(file)) throw new Exception("Use an empty destination for generated scenes.");
    var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
    SceneManager.SetActiveScene(scene);
    try
    {
        var camera = new GameObject("Camera").AddComponent<Camera>();
        camera.transform.position = new Vector3(0,.14f,-1.4f);
        camera.tag="MainCamera";
        camera.clearFlags = CameraClearFlags.SolidColor;
        camera.backgroundColor = new Color(.035f,.058f,.074f,1);
        var root = new GameObject("Client");
        Transform Marker(string label, Transform parent, Vector3 p, float size)
        {
            var obj = new GameObject(label).transform;
            obj.SetParent(parent,false);
            obj.localPosition=p;
            var visual=GameObject.CreatePrimitive(PrimitiveType.Cube);
            UnityEngine.Object.DestroyImmediate(visual.GetComponent<Collider>());
            visual.transform.SetParent(obj,false);
            visual.transform.localScale=Vector3.one*size;
            return obj;
        }
        Transform[] Arm(float x,string label)
        {
            var chain=new Transform[4];
            for(int i=0;i<chain.Length;i++)
                chain[i]=Marker(label+i,i==0?root.transform:chain[i-1],
                    i==0?new Vector3(x,0,0):new Vector3(0,.12f,0),.05f);
            chain[0].localRotation=Quaternion.Euler(6,0,10);
            chain[1].localRotation=Quaternion.Euler(-15,0,-25);
            return chain;
        }
        RectTransform CanvasRoot()
        {
            var obj=new GameObject("Panel",typeof(RectTransform),typeof(Canvas));
            obj.GetComponent<Canvas>().renderMode=RenderMode.WorldSpace;
            var t=obj.GetComponent<RectTransform>();
            t.localScale=Vector3.one*.002f;
            t.sizeDelta=new Vector2(480,280);
            t.localPosition=new Vector3(0,-.1f,0);
            return t;
        }
        if(key=="Reach")
        {
            var trial=root.AddComponent<ReachTrial>();
            trial.left=Arm(-.19f,"Left");trial.right=Arm(.19f,"Right");
            trial.cursor=Marker("Target",root.transform,new Vector3(0,.3f,0),.03f);
        }
        if(key=="Timeline")
        {
            var trial=root.AddComponent<TimelineTrial>();
            trial.actor=Marker("Actor",root.transform,Vector3.zero,.07f);
            var bar=new GameObject("Charge",typeof(RectTransform),typeof(Image)).GetComponent<Image>();
            bar.rectTransform.SetParent(CanvasRoot(),false);
            bar.rectTransform.sizeDelta=new Vector2(260,20);
            bar.type=Image.Type.Filled;
            bar.fillMethod=Image.FillMethod.Horizontal;
            bar.fillAmount=0;bar.color=Color.cyan;
            trial.progress=bar;
        }
        if(key=="Async") root.AddComponent<AsyncTrial>();
        if(key=="Letter")
        {
            var trial=root.AddComponent<LetterTrial>();
            var panel=new GameObject("Caption",typeof(RectTransform)).AddComponent<TextMeshProUGUI>();
            panel.rectTransform.SetParent(CanvasRoot(),false);
            panel.rectTransform.sizeDelta=new Vector2(420,110);
            var world=new GameObject("Heading",typeof(RectTransform)).AddComponent<TextMeshPro>();
            world.transform.position=new Vector3(0,.42f,0);
            world.transform.localScale=Vector3.one*.25f;
            world.rectTransform.sizeDelta=new Vector2(10,3);
            foreach (var item in new TMP_Text[]{panel,world})
            {
                item.font=TMP_Settings.defaultFontAsset;
                item.text="Stage 1";
                item.fontSize=item==panel?23:3;
                item.alignment=TextAlignmentOptions.Center;
                item.ForceMeshUpdate();
            }
            trial.world=world;trial.panel=panel;
        }
        if(key=="Numbers")
        {
            var trial=root.AddComponent<NumbersTrial>();
            string path="Assets/DamageNumbersPro/Demo/Prefabs/";
            trial.worldPrefab=AssetDatabase.LoadAssetAtPath<GameObject>(path+"3D/Gold.prefab").GetComponent<DamageNumber>();
            trial.panelPrefab=AssetDatabase.LoadAssetAtPath<GameObject>(path+"UI/Gold.prefab").GetComponent<DamageNumber>();
            if(!trial.worldPrefab || !trial.panelPrefab)throw new Exception("Missing installed prefabs.");
            trial.panel=CanvasRoot();
            trial.follow=Marker("Follow",root.transform,new Vector3(0,.2f,0),.05f);
        }
        if(!EditorSceneManager.SaveScene(scene,file))throw new Exception("Could not save "+key);
    }
    finally { SceneManager.SetActiveScene(active);EditorSceneManager.CloseScene(scene,true); }
}
return keys;
