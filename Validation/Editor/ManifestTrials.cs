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
var dir=Path.GetFullPath("Builds/Manifest-"+Guid.NewGuid().ToString("N"));
var settings=ScriptableObject.CreateInstance<PanelSettings>();
var target=new RenderTexture(960,540,0);
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";
    cam.transform.position=Vector3.back*4;
    cam.orthographic=true;
    cam.orthographicSize=3;
    cam.aspect=16f/9;
    var rootObject=new GameObject("Departures");
    rootObject.SetActive(false);
    var doc=rootObject.AddComponent<UIDocument>();
    settings.referenceResolution=new Vector2Int(960,540);
    settings.targetTexture=target;
    settings.scaleMode=PanelScaleMode.ConstantPixelSize;
    doc.panelSettings=settings;
    doc.visualTreeAsset=AssetDatabase.LoadAssetAtPath<VisualTreeAsset>("Assets/EntryLab/Manifest.uxml");
    if(!doc.visualTreeAsset)throw new InvalidOperationException("Stage Manifest.uxml.");
    var g=rootObject.AddComponent<ManifestTrial>();
    rootObject.SetActive(true);
    var root=doc.rootVisualElement;
    var flags=BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance;
    void Layout()=>root.panel.GetType().GetMethod("ValidateLayout",flags).Invoke(root.panel,null);
    Layout();
    g.Start();
    Layout();
    var r=g.routes;
    var opened=new {g.built,g.bound,g.notices,first=((Label)r.GetRootElementForIndex(0))?.text,
                    visible=Enumerable.Range(0,g.boats.Count).Where(i=>r.GetRootElementForIndex(i)!=null).ToArray()};
    r.selectedIndex=1;
    Layout();
    g.Go();
    Layout();
    var moved=new {g.built,g.bound,g.released,row=((Label)r.GetRootElementForIndex(20))?.text,
                    visible=Enumerable.Range(0,g.boats.Count).Where(i=>r.GetRootElementForIndex(i)!=null).ToArray()};
    r.selectedIndex=20;
    g.Pin();
    Layout();
    var chosen=new {g.built,g.bound,g.released,g.resolved,g.destroyed,r.selectedIndex,cell=((Label)r.GetRootElementForIndex(20))?.text,ticket=g.ticket.text};
    if(g.resolved!=1||chosen.cell!=g.boats[20]||opened.visible.Length>10||moved.visible.Length>10)
        throw new InvalidOperationException(JsonConvert.SerializeObject(new{opened,moved,chosen,g.log,mode=r.bindingSourceSelectionMode.ToString()}));
    var scroll=r.Q<ScrollView>();
    float before=g.rail.value;
    int count=g.scrollEvents;
    g.rail.ScrollPageDown();
    Layout();
    float down=g.rail.value;
    g.rail.ScrollPageUp();
    Layout();
    var rail=new {before,down,after=g.rail.value,viewport=scroll.contentViewport.layout.width,
        max=g.rail.highValue,page=g.rail.slider.pageSize,delta=g.scrollEvents-count,g.lastPosition};
    if(Math.Abs(rail.after-before)>.1f||rail.delta!=2||Math.Abs(down-before-r.fixedItemHeight)>.1f)
        throw new InvalidOperationException(JsonConvert.SerializeObject(rail));
    var reference=new{opened,moved,chosen,rail,g.log};
    var json=JsonConvert.SerializeObject(reference);
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.manifest",includeAudio=false};
    if(File.Exists("Inputs/ManifestTrace.js")){
        var trace=Path.GetFullPath("Builds/ManifestTrace.js");
        File.WriteAllText(trace,"const manifestReference="+json+";\n"+File.ReadAllText("Inputs/ManifestTrace.js"));
        options.extension=trace;
    }
    var report=LensBuild.Build(dir,options);
    if(!report.accepted||!report.signatureVerified)return new{dir,reference,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-manifest.txt",dir);
    return new{dir,reference,report.accepted,report.packageBytes,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene,true);
    Object.DestroyImmediate(settings);
    Object.DestroyImmediate(target);
}
