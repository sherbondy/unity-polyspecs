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
using Newtonsoft.Json.Linq;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/graphics-"+Guid.NewGuid().ToString("N"));

try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.graphics",includeAudio=false};
    var root=new GameObject("Nested opacity",typeof(RectTransform),typeof(Canvas),typeof(CanvasGroup));
    var probe=root.AddComponent<GraphicProbe>();
    var canvas=probe.surface=root.GetComponent<Canvas>();
    canvas.renderMode=RenderMode.WorldSpace;
    canvas.worldCamera=cam;
    root.transform.localScale=Vector3.one*.002f;
    root.GetComponent<RectTransform>().sizeDelta=new Vector2(620,350);
    probe.outer=root.GetComponent<CanvasGroup>();
    probe.outer.alpha=.6f;
    var rows=new JArray();
    var rng=new System.Random(23893);
    for(int i=0;i<3;i++){
        var panel=new GameObject("Panel "+i,typeof(RectTransform),typeof(CanvasGroup));
        panel.transform.SetParent(root.transform,false);
        panel.transform.localPosition=new Vector3((i-1)*180,i*10,0);
        var group=panel.GetComponent<CanvasGroup>();
        group.alpha=.25f;
        var image=new GameObject("Paint "+i,typeof(RectTransform),typeof(Image)).GetComponent<Image>();
        image.transform.SetParent(panel.transform,false);
        var rect=image.rectTransform;
        if(i==0){
            probe.inner=group;
            probe.image=image;
            image.raycastPadding=new Vector4(10,20,15,25);
        }else{
            panel.transform.localRotation=Quaternion.Euler(i*8,-10,13*i);
            panel.transform.localScale=i==1?Vector3.one:new Vector3(.68f,1.3f,1);
            rect.localRotation=Quaternion.Euler(0,0,-30*i);
            rect.sizeDelta=new Vector2(80,105);
            rect.pivot=new Vector2(.33f,.48f);
            image.raycastPadding=i==1?new Vector4(-4,-8,-9,-6):new Vector4(13,-5,12,14);
        }
        Canvas.ForceUpdateCanvases();
        for(int j=0;j<250;j++){
            var point=rect.TransformPoint(new Vector3((float)rng.NextDouble()*155-68,(float)rng.NextDouble()*144-72,0));
            var screen=cam.WorldToScreenPoint(point);
            var ray=cam.ScreenPointToRay(screen);
            var expected=RectTransformUtility.RectangleContainsScreenPoint(rect,screen,cam,image.raycastPadding);
            rows.Add(new JArray(i,expected,point.x,point.y,point.z,ray.origin.x,ray.origin.y,ray.origin.z,
                ray.direction.x,ray.direction.y,ray.direction.z));
        }
    }
    probe.trace=true;
    opts.extension=Path.GetFullPath("../Validation/Interop/GraphicTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{report.issues};
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(rows));
    File.WriteAllText("Builds/latest-graphics.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);

}
