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
using System.Collections.Generic;
using UnityEngine.UI;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/canvas-masks-"+Guid.NewGuid().ToString("N"));
var keep=new List<UnityEngine.Object>();
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.canvasmasks",includeAudio=false};
    var parent=new GameObject("Masks",typeof(RectTransform),typeof(Canvas),typeof(GraphicRaycaster));
    var canvas=parent.GetComponent<Canvas>();
    canvas.renderMode=RenderMode.WorldSpace;canvas.worldCamera=cam;
    canvas.referencePixelsPerUnit=100;
    var board=parent.GetComponent<RectTransform>();
    board.sizeDelta=new Vector2(240,180);
    board.localScale=Vector3.one*.004f;
    var atlas=new Texture2D(32,32,TextureFormat.RGBA32,false){name="Round",wrapMode=TextureWrapMode.Clamp,filterMode=FilterMode.Point};
    keep.Add(atlas);
    for(int y=0;y<32;y++)for(int x=0;x<32;x++){
        float d=new Vector2(x-15.5f,y-15.5f).magnitude;
        atlas.SetPixel(x,y,new Color(1,1,1,d<6?.5f:d<14.9f?1:0));
    }
    atlas.Apply();
    var disc=Sprite.Create(atlas,new Rect(0,0,32,32),Vector2.one*.5f,100,0,SpriteMeshType.FullRect);
    disc.name="Circle";keep.Add(disc);
    RectTransform Item(Transform owner,string name,float x,float y,float w,float h){
        var item=new GameObject(name,typeof(RectTransform)).GetComponent<RectTransform>();
        item.SetParent(owner,false);item.anchoredPosition=new Vector2(x,y);item.sizeDelta=new Vector2(w,h);
        return item;
    }
    Image Tile(Transform owner,string name,float x,float y,float w,float h,Color color){
        var item=Item(owner,name,x,y,w,h).gameObject.AddComponent<Image>();
        item.color=color;return item;
    }
    Image Aperture(Transform owner,string name,float x,float y,float size){
        var image=Tile(owner,name,x,y,size,size,Color.white);
        image.sprite=disc;
        image.gameObject.AddComponent<Mask>().showMaskGraphic=false;
        return image;
    }
    var left=Aperture(board,"West",-75,32,60);
    var blue=Tile(left.transform,"Cyan",0,0,68,68,Color.cyan);
    var middle=Aperture(board,"Middle",0,32,60);
    var inset=Aperture(middle.transform,"Inset",15,7,48);
    var green=Tile(inset.transform,"Green",0,0,96,96,Color.green);
    var right=Aperture(board,"East",75,32,60);
    right.type=Image.Type.Filled;
    right.fillMethod=Image.FillMethod.Radial360;
    var red=Tile(right.transform,"Red",-75,0,240,68,Color.red);
    Text Label(Transform owner,string name){
        var label=Item(owner,name,0,0,128,32).gameObject.AddComponent<Text>();
        label.font=Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
        label.alignment=TextAnchor.MiddleCenter;
        label.fontSize=17;label.text="POLYSPECS";label.color=Color.white;
        label.horizontalOverflow=HorizontalWrapMode.Overflow;
        label.verticalOverflow=VerticalWrapMode.Overflow;
        return label;
    }
    var view=Item(board,"Viewport",-58,-42,56,16);
    var rectMask=view.gameObject.AddComponent<RectMask2D>();
    var words=Label(view,"Viewport label");
    var clip=Aperture(board,"Badge",58,-42,43);
    var letters=Label(clip.transform,"Badge label");
    Canvas.ForceUpdateCanvases();
    opts.extension=Path.GetFullPath("../Validation/Interop/CanvasMaskTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    var layers=Path.Combine(Path.GetDirectoryName(dir),"canvas-masks-layers-"+Guid.NewGuid().ToString("N"));
    opts.packageId="dev.polyspecs.tests.canvasmaskslayers";
    opts.linearTransparency=true;
    var second=LensBuild.Build(layers,opts);
    if(second.Failed)return new{layers,second.issues};
    File.WriteAllText("Builds/latest-canvas-masks-layers.txt",layers);
    // The same three presentations as the signed Lens. Capture only
    // virtual geometry on a detached test layer in the Mobile renderer.
    foreach(var g in trial.GetRootGameObjects())
        foreach(var t in g.GetComponentsInChildren<Transform>(true))t.gameObject.layer=30;
    const ulong testLayer=1UL<<47;
    EditorSceneManager.SetSceneCullingMask(trial,testLayer);
    cam.overrideSceneCullingMask=testLayer;cam.cullingMask=1<<30;
    cam.fieldOfView=2*Mathf.Atan(.18f)*Mathf.Rad2Deg;
    cam.aspect=4f/3;cam.clearFlags=CameraClearFlags.SolidColor;
    cam.backgroundColor=new Color(.035f,.06f,.105f,1);
    var oldRT=RenderTexture.active;
    var target=new RenderTexture(768,576,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.sRGB);
    var pixels=new Texture2D(768,576,TextureFormat.RGBA32,false);
    keep.Add(target);keep.Add(pixels);
    int quality=QualitySettings.GetQualityLevel();
    int mobile=Array.IndexOf(QualitySettings.names,"Mobile");
    try{
        if(mobile>=0)QualitySettings.SetQualityLevel(mobile);
        cam.targetTexture=target;
        void Snapshot(string name){
            Canvas.ForceUpdateCanvases();
            cam.Render();cam.Render();RenderTexture.active=target;
            pixels.ReadPixels(new Rect(0,0,768,576),0,0);pixels.Apply();
            File.WriteAllBytes(dir+"/"+name+"-unity.png",pixels.EncodeToPNG());
        }
        Snapshot("nested");
        left.GetComponent<Mask>().enabled=false;left.enabled=false;
        green.enabled=false;inset.GetComponent<Mask>().showMaskGraphic=true;
        right.fillAmount=.625f;
        words.maskable=false;letters.maskable=false;
        words.RecalculateClipping();letters.RecalculateMasking();
        Snapshot("visible");
        left.enabled=true;left.GetComponent<Mask>().enabled=true;
        green.enabled=true;inset.GetComponent<Mask>().showMaskGraphic=false;
        inset.rectTransform.SetParent(left.rectTransform,false);
        inset.rectTransform.SetAsLastSibling();
        left.rectTransform.localRotation=Quaternion.Euler(0,0,-25);
        right.fillAmount=.25f;
        rectMask.padding=new Vector4(12,2,0,0);
        words.maskable=true;letters.maskable=true;
        words.RecalculateClipping();letters.RecalculateMasking();
        Snapshot("moved");
    }finally{
        cam.targetTexture=null;RenderTexture.active=oldRT;target.Release();
        if(QualitySettings.GetQualityLevel()!=quality)QualitySettings.SetQualityLevel(quality);
    }
    File.WriteAllText("Builds/latest-canvas-masks.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    foreach(var item in keep)if(item)UnityEngine.Object.DestroyImmediate(item);
}
