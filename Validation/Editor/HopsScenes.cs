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
var path="Assets/Compatibility/Hops.unity";
if(File.Exists(path))return "Scene already exists";
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
try{
    SceneManager.SetActiveScene(scene);
    var eye=new GameObject("Viewer").AddComponent<Camera>();
    eye.tag="MainCamera";
    eye.orthographic=true;
    eye.orthographicSize=.82f;
    eye.transform.position=new Vector3(0,0,-1.8f);
    var trial=new GameObject("Client").AddComponent<HopsTrial>();
    Rigidbody2D Make(string name,float x,float y,Color color){
        var o=new GameObject(name,typeof(SpriteRenderer),typeof(Rigidbody2D),typeof(BoxCollider2D));
        o.transform.position=new Vector3(x,y,0);
        var body=o.GetComponent<Rigidbody2D>();
        body.bodyType=RigidbodyType2D.Kinematic;
        o.GetComponent<BoxCollider2D>().size=new Vector2(.12f,.08f);
        var ink=o.GetComponent<SpriteRenderer>();
        ink.sprite=AssetDatabase.GetBuiltinExtraResource<Sprite>("UI/Skin/UISprite.psd");
        if(!ink.sprite)throw new Exception("Missing Unity sprite");
        ink.drawMode=SpriteDrawMode.Sliced;
        ink.size=new Vector2(.12f,.08f);
        ink.color=color;
        return body;
    }
    trial.slider=Make("Slider",-.65f,0,Color.yellow);
    trial.jumper=Make("Jumper",-.6f,-.2f,Color.cyan);
    trial.runner=Make("Runner",-.6f,.38f,Color.green);
    if(!EditorSceneManager.SaveScene(scene,path))throw new Exception("Scene save");
    return path;
}finally{
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene,true);
}
