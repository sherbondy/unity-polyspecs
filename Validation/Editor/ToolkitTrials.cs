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
using UnityEngine.UIElements;
using UnityEditor.UIElements;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/toolkit-"+Guid.NewGuid().ToString("N"));
PanelSettings settings=null;RenderTexture render=null;
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.toolkit",includeAudio=false};
    var asset=AssetDatabase.LoadAssetAtPath<VisualTreeAsset>("Assets/BridgeChecks/Runtime/Toolkit.uxml");
    if(!asset)throw new Exception("Missing Toolkit.uxml");
    var host=new GameObject("Tide pool");host.SetActive(false);
    var doc=host.AddComponent<UIDocument>();
    settings=ScriptableObject.CreateInstance<PanelSettings>();
    settings.referenceResolution=new Vector2Int(960,540);
    settings.scaleMode=PanelScaleMode.ConstantPixelSize;
    render=new RenderTexture(960,540,0);
    settings.targetTexture=render;
    doc.panelSettings=settings;doc.visualTreeAsset=asset;
    var g=host.AddComponent<ToolkitProbe>();
    host.SetActive(true);
    var root=doc.rootVisualElement;
    var flags=BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance;
    void Layout()=>root.panel.GetType().GetMethod("ValidateLayout",flags).Invoke(root.panel,null);
    Layout();
    opts.extension=Path.GetFullPath("../Validation/Interop/ToolkitTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    typeof(ToolkitProbe).GetMethod("Start",flags).Invoke(g,null);
    float[] RectOf(string name){
        var r=root.Q(name).worldBound;
        return new[]{r.x,r.y,r.width,r.height};
    }
    root.Q<Slider>("Depth").value=7.5f;
    var button=root.Q<Button>("Cast");
    using(var click=NavigationSubmitEvent.GetPooled()){
        click.target=button;
        button.SendEvent(click);
    }
    Layout();
    var reference=new{g.actions,g.dives,g.changes,g.depth,g.summary,dive=RectOf("Cast"),meter=RectOf("Depth"),status=RectOf("Status"),report=RectOf("Report")};
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(reference));
    File.WriteAllText("Builds/latest-toolkit.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    if(settings)UnityEngine.Object.DestroyImmediate(settings);
    if(render)UnityEngine.Object.DestroyImmediate(render);
}
