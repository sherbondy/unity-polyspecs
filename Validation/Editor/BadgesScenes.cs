using DamageNumbersPro;
using UnityEngine.UI;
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
var path="Assets/Compatibility/Badges.unity";
if(File.Exists(path))return "Scene already exists";
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
try{
    SceneManager.SetActiveScene(scene);
    var eye=new GameObject("Viewer").AddComponent<Camera>();
    eye.tag="MainCamera";
    eye.transform.position=new Vector3(0,0,-4f);
    var trial=new GameObject("Client").AddComponent<BadgesTrial>();
    const string root="Assets/DamageNumbersPro/Demo/Prefabs/";
    trial.worldPrefab=AssetDatabase.LoadAssetAtPath<GameObject>(root+"3D/Gold.prefab").GetComponent<DamageNumber>();
    trial.panelPrefab=AssetDatabase.LoadAssetAtPath<GameObject>(root+"UI/Gold.prefab").GetComponent<DamageNumber>();
    var frame=new GameObject("Frame",typeof(RectTransform),typeof(Canvas));
    frame.GetComponent<Canvas>().renderMode=RenderMode.WorldSpace;
    trial.panel=(RectTransform)frame.transform;
    trial.panel.sizeDelta=new Vector2(480,280);
    trial.panel.localScale=Vector3.one*.004f;
    var sprite=AssetDatabase.GetBuiltinExtraResource<Sprite>("UI/Skin/UISprite.psd");
    SpriteRenderer Back(string label,SpriteDrawMode mode,Color c){
        var view=new GameObject(label).AddComponent<SpriteRenderer>();
        view.sprite=sprite;
        view.color=c;view.drawMode=mode;
        view.sortingOrder=-1;
        view.gameObject.SetActive(false);
        return view;
    }
    trial.backdrop=Back("Backdrop",SpriteDrawMode.Sliced,new Color(.12f,.3f,.5f,.75f));
    trial.medal=Back("Medal",SpriteDrawMode.Simple,new Color(.4f,.7f,.95f,.42f));
    trial.fill=new GameObject("Shape",typeof(RectTransform),typeof(Image)).GetComponent<Image>();
    trial.fill.color=new Color(.15f,.4f,.1f,.5f);
    trial.fill.sprite=sprite;
    trial.fill.type=Image.Type.Sliced;
    trial.fill.gameObject.SetActive(false);
    if(!EditorSceneManager.SaveScene(scene,path))throw new Exception("Scene save");
    return path;
}finally{
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene,true);
}
