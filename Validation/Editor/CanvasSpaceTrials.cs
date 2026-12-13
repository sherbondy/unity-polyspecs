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
using Newtonsoft.Json.Linq;
using UnityEngine.UI;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/canvas-space-"+Guid.NewGuid().ToString("N"));

try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.canvasspace",includeAudio=false};
    var root=new GameObject("Canvas",typeof(RectTransform),typeof(Canvas),typeof(GraphicRaycaster));
    var canvas=root.GetComponent<Canvas>();
    canvas.renderMode=RenderMode.WorldSpace;canvas.worldCamera=cam;canvas.sortingOrder=7;
    root.transform.localScale=Vector3.one*.003f;
    var canvasRect=(RectTransform)root.transform;
    canvasRect.sizeDelta=new Vector2(560,320);
    var image=new GameObject("Drag board",typeof(RectTransform),typeof(Image)).GetComponent<Image>();
    image.transform.SetParent(root.transform,false);
    image.color=new Color(.15f,.3f,.7f,1);
    var probe=image.gameObject.AddComponent<CanvasSpaceProbe>();
    probe.canvas=canvas;probe.view=cam;
    var rect=probe.target=image.rectTransform;
    rect.sizeDelta=new Vector2(140,90);
    var dot=new GameObject("Drag marker",typeof(RectTransform),typeof(Image)).GetComponent<Image>();
    dot.transform.SetParent(rect,false);
    dot.raycastTarget=false;
    var marker=probe.marker=dot.rectTransform;
    marker.sizeDelta=new Vector2(20,10);marker.anchoredPosition=new Vector2(14,9);
    var clear=new GameObject("No input",typeof(RectTransform));
    clear.transform.SetParent(rect,false);
    clear.transform.localPosition=new Vector3(40,-12,3);
    clear.transform.localRotation=Quaternion.Euler(15,-19,32);
    clear.transform.localScale=new Vector3(.83f,1.35f,1);
    var panel=(RectTransform)clear.transform;
    panel.sizeDelta=new Vector2(80,42);
    var text=new GameObject("Panel child",typeof(RectTransform));
    text.transform.SetParent(clear.transform,false);
    var child=(RectTransform)text.transform;
    child.localPosition=new Vector3(-40,9,0);
    child.localRotation=Quaternion.Euler(0,0,-39);
    child.sizeDelta=new Vector2(67,28);
    cam.nearClipPlane=.25f;
    Canvas.ForceUpdateCanvases();
    opts.extension=Path.GetFullPath("../Validation/Interop/CanvasSpaceTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{report.issues};
    var rows=new JArray();var boxes=new JArray();var flips=new JArray();
    JArray XYZ(Vector3 p)=>new JArray(p.x,p.y,p.z);
    void Box(RectTransform a,RectTransform b){
        var bounds=RectTransformUtility.CalculateRelativeRectTransformBounds(a,b);
        boxes.Add(new JArray(a.name,b.name,XYZ(bounds.center),XYZ(bounds.size)));
    }
    Box(canvasRect,rect);Box(panel,panel);Box(rect,child);Box(rect,panel);Box(rect,rect);
    var corners=new Vector3[4];child.GetWorldCorners(corners);
    var rng=new System.Random(1920);
    var pad=new Vector4(-2,9,5,-3);
    foreach(bool ortho in new[]{false,true}){
        cam.orthographic=ortho;
        cam.orthographicSize=.4f;
        foreach(var target in new[]{rect,panel,child}){
            for(int i=0;i<60;i++){
                var u=(float)rng.NextDouble()-.5f;var w=(float)rng.NextDouble()-.5f;
                var t=target.TransformPoint(new Vector3(u*target.rect.width*1.8f,w*target.rect.height*1.8f,0));
                var screen=RectTransformUtility.WorldToScreenPoint(cam,t);
                var viewport=cam.ScreenToViewportPoint(screen);
                var ray=RectTransformUtility.ScreenPointToRay(cam,screen);
                bool inside=RectTransformUtility.RectangleContainsScreenPoint(target,screen,cam,pad);
                bool ok=RectTransformUtility.ScreenPointToLocalPointInRectangle(target,screen,cam,out var at);
                bool okWorld=RectTransformUtility.ScreenPointToWorldPointInRectangle(target,screen,cam,out var point);
                rows.Add(new JArray(ortho,target.name,viewport.x,viewport.y,XYZ(ray.origin),XYZ(ray.direction),inside,ok,okWorld,at.x,at.y,XYZ(point)));
            }
        }
    }
    panel.pivot=new Vector2(.2f,.7f);
    panel.anchorMin=new Vector2(.1f,.3f);panel.anchorMax=new Vector2(.75f,.8f);
    child.pivot=new Vector2(.5f,.1f);
    child.anchorMin=new Vector2(.1f,.4f);child.anchorMax=new Vector2(.4f,.4f);
    void Snapshot(RectTransform r){
        flips.Add(new JArray(r.name,r.pivot.x,r.pivot.y,r.anchorMin.x,r.anchorMin.y,r.anchorMax.x,r.anchorMax.y,
            r.anchoredPosition.x,r.anchoredPosition.y,r.sizeDelta.x,r.sizeDelta.y,r.rect.width,r.rect.height));
    }
    Snapshot(panel);Snapshot(child);
    foreach(bool keep in new[]{false,true})foreach(int axis in new[]{0,1,2}){
        if(axis==2)RectTransformUtility.FlipLayoutAxes(panel,keep,true);
        else RectTransformUtility.FlipLayoutOnAxis(panel,axis,keep,true);
        Snapshot(panel);Snapshot(child);
    }
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(new{rows,boxes,flips,corners=corners.Select(XYZ)}));
    File.WriteAllText("Builds/latest-canvas-space.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);

}
