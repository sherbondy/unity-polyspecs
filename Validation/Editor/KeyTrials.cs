using System;
using System.Linq;
using System.IO;
using Newtonsoft.Json;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Checks;
using PolySpecs.Editor;
using System.Reflection;
using UnityEngine.UI;
using TMPro;
using UnityEngine.EventSystems;
// Playground reads the repository. Standalone consumer labs stage the
// two observers inside the project along with their other test inputs.
var traces=Directory.Exists("../Validation/Interop")?"../Validation/Interop":"Inputs";
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/keycaps-"+Guid.NewGuid().ToString("N"));
Sprite normal=null,selected=null;
var texture=new Texture2D(8,4,TextureFormat.RGBA32,false);
var clip=new AnimationClip();
var observer=Path.GetTempFileName();
try{
    File.WriteAllText(observer,File.ReadAllText(Path.Combine(traces,"ManagedEntries.js"))+"\n"+
        File.ReadAllText(Path.Combine(traces,"KeyTrace.js")));
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{apiUsageFrame=56,packageId="dev.polyspecs.tests.keycaps",includeAudio=false};
    var root=new GameObject("Keyboard",typeof(RectTransform),typeof(Canvas),typeof(KeyProbe));
    root.GetComponent<Canvas>().renderMode=RenderMode.WorldSpace;
    root.transform.localScale=Vector3.one*.002f;
    root.GetComponent<RectTransform>().sizeDelta=new Vector2(600,350);
    var probe=root.GetComponent<KeyProbe>();
    new GameObject("Events",typeof(EventSystem));
    var face=new GameObject("Cap",typeof(RectTransform),typeof(Image),typeof(KeyButton));
    face.transform.SetParent(root.transform,false);
    face.GetComponent<RectTransform>().sizeDelta=new Vector2(145,116);
    var key=probe.key=face.GetComponent<KeyButton>();
    key.targetGraphic=face.GetComponent<Image>();
    key.caption="  ! ";
    for(int y=0;y<4;y++)for(int x=0;x<8;x++)
        texture.SetPixel(x,y,x<4?new Color(.16f,.32f,.98f):new Color(.32f,.96f,.68f));
    texture.Apply();
    normal=Sprite.Create(texture,new Rect(0,0,4,4),new Vector2(.5f,.5f),100,0,SpriteMeshType.FullRect);
    selected=Sprite.Create(texture,new Rect(4,0,4,4),new Vector2(.5f,.5f),100,0,SpriteMeshType.FullRect);
    normal.name="Rest";selected.name="Ink";
    key.image.sprite=normal;
    key.selected=selected;
    var input=new GameObject("Phrase",typeof(RectTransform),typeof(TMP_InputField));
    input.transform.SetParent(root.transform,false);
    var viewport=input.GetComponent<RectTransform>();
    viewport.sizeDelta=new Vector2(300,60);
    viewport.anchoredPosition=new Vector2(0,105);
    var label=new GameObject("Label",typeof(RectTransform),typeof(TextMeshProUGUI));
    label.transform.SetParent(input.transform,false);
    var field=probe.field=input.GetComponent<TMP_InputField>();
    field.textViewport=viewport;field.textComponent=label.GetComponent<TextMeshProUGUI>();
    field.textComponent.alignment=TextAlignmentOptions.Center;
    field.textComponent.fontSize=38;
    field.shouldHideSoftKeyboard=true;
    var marker=GameObject.CreatePrimitive(PrimitiveType.Cube);
    marker.name="Dial";marker.transform.position=new Vector3(.2f,0,0);marker.transform.localScale=.05f*Vector3.one;
    var dial=probe.dial=marker.AddComponent<Animation>();
    clip.legacy=true;clip.name="Fade";clip.wrapMode=WrapMode.Once;
    clip.SetCurve("",typeof(Transform),"localPosition.x",AnimationCurve.Constant(0,1,.2f));
    clip.SetCurve("",typeof(Transform),"localPosition.y",AnimationCurve.Linear(0,-.1f,1,.1f));
    dial.AddClip(clip,clip.name);dial.clip=clip;
    dial.playAutomatically=false;
    Canvas.ForceUpdateCanvases();
    opts.extension=observer;
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{report.Failed,errors=report.issues.Where(i=>i.severity=="error").Take(8).ToList()};
    File.WriteAllText("Builds/latest-keycaps.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    File.Delete(observer);
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    foreach(var item in new UnityEngine.Object[]{normal,selected,texture,clip})
        if(item)UnityEngine.Object.DestroyImmediate(item);
}
