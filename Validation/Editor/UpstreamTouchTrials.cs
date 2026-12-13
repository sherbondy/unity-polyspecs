using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;
using PolySpecs.Editor;

// Run from SampleLab with the five pinned behaviours. All test objects and
// visuals below are made here. The private export is never distributed.
var old=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/TouchLab-"+Guid.NewGuid().ToString("N"));
var mat=new Material(Shader.Find("Universal Render Pipeline/Unlit"));
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    cam.orthographic=true;cam.orthographicSize=1;cam.aspect=2;
    var font=Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
    RectTransform Child(Transform parent,string name,int w,int h)
    {
        var rect=(RectTransform)new GameObject(name,typeof(RectTransform)).transform;
        rect.SetParent(parent,false);rect.sizeDelta=new Vector2(w,h);
        return rect;
    }
    Text Label(RectTransform rect,string value)
    {
        var text=rect.gameObject.AddComponent<Text>();
        text.font=font;text.fontSize=12;text.alignment=TextAnchor.MiddleCenter;
        text.text=value;text.raycastTarget=false;
        return text;
    }
    Transform Table(Transform owner,string name,int y)
    {
        var root=Child(owner,name,940,112);
        root.anchoredPosition=new Vector2(0,y);
        for(int i=0;i<10;i++){
            var cell=Child(root,name+i,94,112);cell.anchoredPosition=new Vector2((i-4.5f)*94,0);
            Label(cell,"");
        }
        return root;
    }
    Transform Pool(string name)
    {
        var parent=new GameObject(name).transform;
        for(int i=0;i<10;i++){
            var marker=GameObject.CreatePrimitive(PrimitiveType.Sphere);
            marker.name=name+i;
            UnityEngine.Object.DestroyImmediate(marker.GetComponent<Collider>());
            marker.GetComponent<Renderer>().sharedMaterial=mat;
            marker.transform.SetParent(parent,false);marker.transform.localScale=Vector3.one*.06f;
            foreach(var key in new[]{"ID","Pos"}){
                var text=new GameObject(key).AddComponent<TextMesh>();text.font=font;text.text=" ";
                text.fontSize=24;text.characterSize=.1f;text.anchor=TextAnchor.MiddleCenter;
                text.transform.SetParent(marker.transform,false);
                text.transform.localPosition=Vector3.up*(key=="ID"?1:-1);
            }
            marker.SetActive(false);
        }
        return parent;
    }
    var canvas=Child(null,"Screen",1120,540).gameObject.AddComponent<Canvas>();
    canvas.renderMode=RenderMode.WorldSpace;
    canvas.transform.localScale=Vector3.one*.002f;
    canvas.worldCamera=cam;
    var info=Child(canvas.transform,"Contacts",940,220).gameObject.AddComponent<TouchDebugInfo>();
    info.m_info=(RectTransform)info.transform;
    info.m_arrowUI=Child(info.transform,"Arrow",32,32);
    info.m_oldInputInfoPool=Table(info.transform,"Previous",90);
    info.m_ISXInfoPool=Table(info.transform,"Current",-90);
    var log=Child(canvas.transform,"Log",940,42).gameObject.AddComponent<InputField>();
    log.textComponent=Label(Child(log.transform,"Message",940,42),"");
    log.readOnly=true;
    var legacy=new GameObject("Legacy").AddComponent<TouchOldInput>();
    legacy.m_HighlightPool=Pool("PoolA");legacy.m_MessageWindow=log;legacy.m_touchInfo=info;
    var modern=new GameObject("Modern").AddComponent<TouchISX>();
    modern.m_HighlightPool=Pool("PoolB");modern.m_MessageWindow=log;modern.m_touchInfo=info;
    var tag=Child(null,"Control status",240,72);
    tag.localScale=Vector3.one*.002f;tag.position=Vector3.up*.65f;
    var panel=tag.gameObject.AddComponent<Canvas>();panel.renderMode=RenderMode.WorldSpace;panel.worldCamera=cam;
    Label(Child(tag,"Readout",240,72),"TOUCH");
    var show=tag.gameObject.AddComponent<TouchControlsVisibility>();
    var serialized=new SerializedObject(show);
    serialized.FindProperty("_showInEditor").boolValue=true;
    serialized.FindProperty("_hideAfterSeconds").floatValue=.2f;
    serialized.ApplyModifiedPropertiesWithoutUndo();
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.touchlab",includeAudio=false};
    var extension=Path.GetFullPath("Inputs/TouchLabTrace.js");
    if(File.Exists(extension))options.extension=extension;
    var result=LensBuild.Build(dir,options);
    if(!result.accepted)return new{dir,result.Failed,result.issues};
    File.WriteAllText("Builds/latest-touchlab.txt",dir);
    return new{dir,result.Failed,result.packageBytes,result.issues};
}finally{
    SceneManager.SetActiveScene(old);
    EditorSceneManager.CloseScene(trial,true);
    UnityEngine.Object.DestroyImmediate(mat);
}
