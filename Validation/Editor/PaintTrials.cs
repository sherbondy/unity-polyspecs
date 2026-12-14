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
using PolySpecs.Lab;
using Object=UnityEngine.Object;

var previous=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||
    Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Use a clean saved scene in the private SampleLab project.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Paint-"+Guid.NewGuid().ToString("N"));
PanelSettings settings=null;
RenderTexture target=null;
try{
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*3;
    cam.orthographic=true;cam.orthographicSize=1.2f;
    cam.gameObject.AddComponent<PolyScreen>().aspectRatio=960f/540f;
    var host=new GameObject("Panel");host.SetActive(false);
    settings=ScriptableObject.CreateInstance<PanelSettings>();
    settings.referenceResolution=new Vector2Int(960,540);
    settings.scaleMode=PanelScaleMode.ConstantPixelSize;
    target=new RenderTexture(960,540,0);settings.targetTexture=target;
    var doc=host.AddComponent<UIDocument>();doc.panelSettings=settings;
    var probe=host.AddComponent<PanelInkDriver>();
    host.SetActive(true);
    var panel=doc.rootVisualElement.panel;
    var flags=BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance;
    var layout=panel.GetType().GetMethod("ValidateLayout",flags,null,Type.EmptyTypes,null);
    layout.Invoke(panel,null);
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.paint",includeAudio=false,
        extension=Path.GetFullPath("Inputs/PaintTrace.js")};
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    probe.Start();
    var frames=new System.Collections.Generic.List<object>();
    // Compare the generated mesh against Unity's own panel raster using the
    // same authored resolution. Nothing outside this private panel is read.
    void Capture(){
        var image=new Texture2D(960,540,TextureFormat.RGBA32,false);
        var prev=RenderTexture.active;
        try{
            var t=panel.GetType();
            RenderTexture.active=target;GL.Clear(true,true,Color.clear);
            t.GetMethod("Repaint",flags).Invoke(panel,new object[]{new Event{type=EventType.Repaint}});
            t.GetMethod("Render",flags).Invoke(panel,null);
            RenderTexture.active=target;image.ReadPixels(new Rect(0,0,960,540),0,0);image.Apply();
            File.WriteAllBytes(dir+"/frame-"+probe.phase+".rgba",image.GetRawTextureData());
        }finally{
            RenderTexture.active=prev;
            Object.DestroyImmediate(image);
        }
    }
    for(int i=0;i<150;i++){
        probe.Update();
        layout.Invoke(panel,null);
        if(i==0||i==5||i==33||i==45||i==149)Capture();
        var shape=probe.shape.contentRect;
        var graph=probe.graph.worldBound;
        frames.Add(new{probe.phase,probe.cursor,probe.graph.count,probe.graph.latest,
            graph=new[]{graph.x,graph.y,graph.width,graph.height},
            width=probe.shape.panel==null?0:shape.width});
    }
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(frames));
    File.WriteAllText("Builds/latest-paint.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues,frames=frames.Count};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    if(settings)Object.DestroyImmediate(settings);
    if(target)Object.DestroyImmediate(target);
}
