using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using Newtonsoft.Json;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.SceneManagement;
using UnityEditor;
using UnityEditor.SceneManagement;
using PolySpecs;
using PolySpecs.Editor;
using PolySpecs.Lab;
using Object=UnityEngine.Object;

var previous=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||
    Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Use a clean saved scene in SampleLab.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Mix-"+Guid.NewGuid().ToString("N"));
var clip=new AnimationClip{name="Sweep"};
var saved=Time.timeScale;
try{
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    AnimationUtility.SetEditorCurve(clip,EditorCurveBinding.FloatCurve("",typeof(Transform),"m_LocalPosition.x"),
        AnimationCurve.Linear(0,-.18f,2,.18f));
    GraphLabDriver Setup(string name){
        var host=new GameObject(name);
        var driver=host.AddComponent<GraphLabDriver>();
        var light=new GameObject("Lamp").AddComponent<Light>();
        light.transform.SetParent(host.transform,false);
        light.transform.localPosition=new Vector3(.1f,.1f,-.4f);
        light.type=LightType.Point;
        light.intensity=.6f;
        light.bounceIntensity=.75f;
        light.range=2;
        light.color=new Color(.1f,.5f,.8f);
        var ui=new GameObject("Sky",typeof(RectTransform),typeof(Canvas));
        ui.transform.SetParent(host.transform,false);
        var canvas=ui.GetComponent<Canvas>();canvas.renderMode=RenderMode.WorldSpace;
        canvas.worldCamera=cam;
        var rect=(RectTransform)ui.transform;
        rect.sizeDelta=new Vector2(500,250);
        rect.localScale=Vector3.one*.001f;
        rect.localPosition=Vector3.forward*.1f;
        var image=new GameObject("Tint",typeof(RectTransform),typeof(CanvasRenderer),typeof(Image)).GetComponent<Image>();
        image.transform.SetParent(ui.transform,false);
        image.rectTransform.sizeDelta=rect.sizeDelta;
        image.color=new Color(.2f,.3f,.9f,.5f);
        var shape=GameObject.CreatePrimitive(PrimitiveType.Cube);
        shape.name="Glider";
        shape.transform.SetParent(host.transform,false);
        shape.transform.localScale=Vector3.one*.07f;
        shape.AddComponent<Animator>();
        var starter=shape.AddComponent<DefaultAnimationStarter>();
        starter.DefaultClip=clip;
        driver.guided=shape.transform;
        driver.starter=starter;
        driver.lamp=light;
        driver.panel=image;
        return driver;
    }
    var sample=Setup("Measurement");
    Time.timeScale=1;
    var frames=new List<float[]>();
    try{
        sample.Start();
        for(int i=0;i<80;i++){sample.Update();frames.Add((float[])sample.row.Clone());}
    }finally{sample.OnDestroy();}
    Object.DestroyImmediate(sample.gameObject);
    Time.timeScale=saved;
    Setup("Mix");
    var json=JsonConvert.SerializeObject(frames);
    var trace=Path.GetFullPath("Builds/mix-proof.js");
    File.WriteAllText("Builds/mix-reference.json",json);
    File.WriteAllText(trace,"const mixReference="+json+";\n"+File.ReadAllText("Inputs/MixTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.mix",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-mix.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues,frames=frames.Count};
}finally{
    Time.timeScale=saved;
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    if(clip)Object.DestroyImmediate(clip);
}
