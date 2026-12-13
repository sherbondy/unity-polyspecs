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
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/slices-"+Guid.NewGuid().ToString("N"));
Texture2D tex=null;
Sprite sp=null,alt=null;
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.slices",includeAudio=false};
    cam.transform.position=Vector3.back*3;
    tex=new Texture2D(10,10,TextureFormat.RGBA32,false){name="Weave",filterMode=FilterMode.Point,wrapMode=TextureWrapMode.Clamp};
    for(int x=0;x<10;x++)for(int y=0;y<10;y++)
        tex.SetPixel(x,y,new Color32((byte)(15+23*x),(byte)(15+23*y),(byte)(((x+y)%2==0)?225:40),255));
    tex.Apply();
    var area=new Rect(0,0,10,10);
    sp=Sprite.Create(tex,area,new Vector2(.3f,.5f),10,0,SpriteMeshType.FullRect,new Vector4(2,2,3,3));
    sp.name="Band";
    alt=Sprite.Create(tex,area,new Vector2(.5f,.5f),10,0,SpriteMeshType.FullRect,new Vector4(1,1,1,1));
    alt.name="Thin band";
    SpriteRenderer Draw(string name,float y,int mode){
        var r=new GameObject(name).AddComponent<SpriteRenderer>();
        r.sprite=sp;r.drawMode=mode==0?SpriteDrawMode.Sliced:SpriteDrawMode.Tiled;
        r.tileMode=mode==1?SpriteTileMode.Continuous:SpriteTileMode.Adaptive;
        r.adaptiveModeThreshold=.5f;r.size=new Vector2(2.64f,.75f);
        r.transform.position=new Vector3(-.528f,y,0);
        return r;
    }
    Draw("Stretch",.93f,0);
    Draw("Repeat",0,1);
    var active=Draw("Adjust",-.93f,2);
    var p=active.gameObject.AddComponent<SliceProbe>();
    p.strip=active;p.alternate=alt;
    var button=new GameObject("Next",typeof(RectTransform)).AddComponent<Button>();
    UnityEditor.Events.UnityEventTools.AddPersistentListener(button.onClick,p.Change);
    opts.extension=Path.GetFullPath("../Validation/Interop/SliceTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    var records=new System.Collections.Generic.List<object>();
    var prev=RenderTexture.active;
    var rt=new RenderTexture(360,48,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.sRGB);
    var pixels=new Texture2D(360,48,TextureFormat.RGBA32,false);
    try{
        active.gameObject.layer=31;
        active.transform.localPosition=Vector3.zero;
        cam.cullingMask=1<<31;
        cam.backgroundColor=Color.black;cam.clearFlags=CameraClearFlags.SolidColor;
        cam.orthographic=true;cam.orthographicSize=.24f;cam.targetTexture=rt;
        foreach(var asset in new[]{sp,alt})foreach(int mode in new[]{0,1,2})
        foreach(float width in new[]{.3f,.7f,1.01f,1.1f,1.22f,1.28f,1.8f,2.64f}){
            active.sprite=asset;
            active.drawMode=mode==0?SpriteDrawMode.Sliced:SpriteDrawMode.Tiled;
            active.tileMode=mode==1?SpriteTileMode.Continuous:SpriteTileMode.Adaptive;
            active.size=new Vector2(width,1);
            cam.transform.position=new Vector3(active.bounds.min.x+1.8f,0,-2);
            cam.Render();RenderTexture.active=rt;
            pixels.ReadPixels(new Rect(0,0,360,48),0,0);pixels.Apply();
            var strip=Enumerable.Range(0,Mathf.RoundToInt(width*100)).Select(x=>{
                Color32 pixel=pixels.GetPixel(x,24);
                return Mathf.RoundToInt((pixel.r-15f)/23f);
            }).ToArray();
            records.Add(new{sprite=asset.name,mode,width,start=active.bounds.min.x,strip});
        }
        File.WriteAllText(Path.Combine(dir,"reference.json"),JsonConvert.SerializeObject(records));
    }finally{
        cam.targetTexture=null;RenderTexture.active=prev;rt.Release();
        UnityEngine.Object.DestroyImmediate(pixels);
        UnityEngine.Object.DestroyImmediate(rt);
    }
    File.WriteAllText("Builds/latest-slices.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    foreach(UnityEngine.Object item in new UnityEngine.Object[]{sp,alt,tex})
        if(item)UnityEngine.Object.DestroyImmediate(item);
}
