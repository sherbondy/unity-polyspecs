using System;
using System.IO;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UIElements;
using UnityEditor;
using UnityEditor.SceneManagement;
using PolySpecs;
using PolySpecs.Editor;
using PolySpecs.Checks;
using Object=UnityEngine.Object;

var previous=SceneManager.GetActiveScene();
if(Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Use a clean saved scene in the test project.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Views-"+Guid.NewGuid().ToString("N"));
PanelSettings settings=null;
RenderTexture target=null;
try{
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*3;
    cam.orthographic=true;cam.orthographicSize=1.2f;
    cam.gameObject.AddComponent<PolyScreen>().aspectRatio=960f/540f;
    var host=new GameObject("Measurement");host.SetActive(false);
    settings=ScriptableObject.CreateInstance<PanelSettings>();
    settings.referenceResolution=new Vector2Int(960,540);
    settings.scaleMode=PanelScaleMode.ConstantPixelSize;
    target=new RenderTexture(960,540,0);settings.targetTexture=target;
    var doc=host.AddComponent<UIDocument>();doc.panelSettings=settings;
    var probe=host.AddComponent<PanelDataProbe>();
    host.SetActive(true);
    var panel=doc.rootVisualElement.panel;
    var flags=BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance;
    var layout=panel.GetType().GetMethod("ValidateLayout",flags,null,Type.EmptyTypes,null);
    layout.Invoke(panel,null);
    var update=panel.GetType().GetMethod("UpdateDataBinding",flags,null,Type.EmptyTypes,null);
    var frames=new System.Collections.Generic.List<object>();
    probe.Start();
    for(int i=0;i<42;i++){
        probe.Update();
        update.Invoke(panel,null);
        layout.Invoke(panel,null);
        var p=probe;
        frames.Add(new{p.phase,p.path,p.successful,p.changes,dial=p.dial.value,
            first=p.model.channels[0].Level,last=p.model.channels[1].Level,
            armed=p.model.armed,arm=p.arm.value,meter=p.meter.text,title=p.title.text,
            once=p.once.text,manual=p.manual.text,always=p.always.text,
            bound=p.dial.HasBinding("value")});
    }
    Object.DestroyImmediate(host);
    var clean=new GameObject("Panel");
    clean.SetActive(false);
    clean.AddComponent<UIDocument>().panelSettings=settings;
    clean.AddComponent<PanelDataProbe>();
    clean.SetActive(true);
    var json=JsonConvert.SerializeObject(frames);
    var trace=Path.GetFullPath("Builds/data-proof.js");
    File.WriteAllText(trace,"const viewsReference="+json+";\n"+File.ReadAllText("../Validation/Interop/ViewsTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.views",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-views.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues,frames=frames.Count};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    if(settings)Object.DestroyImmediate(settings);
    if(target)Object.DestroyImmediate(target);
}
