using System;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UIElements;
using Newtonsoft.Json;
using PolySpecs.Editor;
using Object=UnityEngine.Object;

var active=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||Application.isPlaying||
    active.isDirty||string.IsNullOrEmpty(active.path)||SceneManager.sceneCount!=1)
    throw new InvalidOperationException("Use a saved private SampleLab scene.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Entry-"+Guid.NewGuid().ToString("N"));
var settings=ScriptableObject.CreateInstance<PanelSettings>();
var target=new RenderTexture(960,540,0);
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";
    cam.transform.position=Vector3.back*4;
    cam.orthographic=true;
    cam.orthographicSize=3;
    cam.aspect=16f/9;
    var rootObject=new GameObject("Crew");
    rootObject.SetActive(false);
    var doc=rootObject.AddComponent<UIDocument>();
    settings.referenceResolution=new Vector2Int(960,540);
    settings.targetTexture=target;
    settings.scaleMode=PanelScaleMode.ConstantPixelSize;
    doc.panelSettings=settings;
    doc.visualTreeAsset=AssetDatabase.LoadAssetAtPath<VisualTreeAsset>("Assets/EntryLab/Terminal.uxml");
    if(!doc.visualTreeAsset)throw new InvalidOperationException("Stage Terminal.uxml.");
    var g=rootObject.AddComponent<EntryTrial>();
    rootObject.SetActive(true);
    var root=doc.rootVisualElement;
    var flags=BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance;
    void Layout()=>root.panel.GetType().GetMethod("ValidateLayout",flags).Invoke(root.panel,null);
    void Type(VisualElement field,char c,KeyCode key){
        var text=field.Query<TextElement>().ToList().Last();
        using(var k=KeyDownEvent.GetPooled(c,key,EventModifiers.None)){
            k.target=text;
            text.SendEvent(k);
        }
        Layout();
    }
    Layout();
    g.Start();
    Layout();
    g.pilot.Focus();
    g.pilot.SelectRange(0,g.pilot.text.Length);
    foreach(char ch in "Fern")Type(g.pilot,ch,(KeyCode)(int)char.ToLowerInvariant(ch));
    var deferred=new{g.pilot.text,g.pilot.value,g.pilot.cursorIndex,g.pilot.selectIndex,g.words};
    g.deck.Focus();
    g.deck.SelectRange(0,g.deck.text.Length);
    Type(g.deck,'3',KeyCode.Alpha3);
    Type(g.deck,'1',KeyCode.Alpha1);
    g.deck.Blur();
    g.ready.value=true;
    using(var tap=NavigationSubmitEvent.GetPooled()){
        tap.target=g.board;
        g.board.SendEvent(tap);
    }
    Layout();
    if(g.pilot.value!="Fern"||g.deck.value!=31||g.ticket.text!="Fern / Deck 31")
        throw new InvalidOperationException(JsonConvert.SerializeObject(new{g.log,g.ticket.text,g.pilot.value,deck=g.deck.value}));
    var reference=new{deferred,g.words,g.numbers,g.toggles,g.boards,g.wordBubble,g.numberBubble,g.log,ticket=g.ticket.text};
    var json=JsonConvert.SerializeObject(reference);
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.entry",includeAudio=false};
    if(File.Exists("Inputs/EntryTrace.js")){
        var trace=Path.GetFullPath("Builds/EntryTrace.js");
        File.WriteAllText(trace,"const entryReference="+json+";\n"+File.ReadAllText("Inputs/EntryTrace.js"));
        options.extension=trace;
    }
    var report=LensBuild.Build(dir,options);
    if(!report.accepted||!report.signatureVerified)return new{dir,reference,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-entry.txt",dir);
    return new{dir,reference,report.accepted,report.packageBytes,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene,true);
    Object.DestroyImmediate(settings);
    Object.DestroyImmediate(target);
}
