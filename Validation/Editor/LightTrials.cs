using System;
using System.Linq;
using System.IO;
using Newtonsoft.Json;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;

using PolySpecs.Editor;
using System.Reflection;
using UnityEngine.Rendering.Universal;
using System.Collections.Generic;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/lights-"+Guid.NewGuid().ToString("N"));

try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.lights",includeAudio=false};
    const int w=768,h=512;
    opts.displayAspect=w/(float)h;
    cam.orthographic=true;cam.orthographicSize=4;cam.aspect=opts.displayAspect;
    cam.backgroundColor=Color.black;cam.clearFlags=CameraClearFlags.SolidColor;
    cam.cullingMask=1<<30;
    var lit=Shader.Find("Universal Render Pipeline/2D/Sprite-Lit-Default");
    var flat=Shader.Find("Universal Render Pipeline/2D/Sprite-Unlit-Default");
    if(!lit||!flat)throw new Exception("Install URP with a 2D renderer for this test");
    var map=new Texture2D(8,8,TextureFormat.RGBA32,false);
    map.SetPixels(Enumerable.Repeat(Color.white,64).ToArray());map.Apply();
    var mask=new Texture2D(8,8,TextureFormat.RGBA32,false,true);
    mask.filterMode=FilterMode.Point;
    mask.SetPixels(Enumerable.Range(0,64).Select(i=>(i%8) switch{
        0=>Color.black,1=>Color.white,6=>Color.gray,7=>Color.white,_=>Color.black}).ToArray());
    mask.Apply();
    var shape=Sprite.Create(map,new Rect(0,0,8,8),Vector2.one*.5f,8,0,SpriteMeshType.FullRect,
        Vector4.zero,false,new[]{new UnityEngine.SecondarySpriteTexture{name="_MaskTex",texture=mask}});
    var front=new Material(lit);
    var back=new Material(flat);
    var shades=new[]{Color.white,new Color(.5f,.5f,.5f),new Color(.25f,.625f,.875f),new Color(1,.25f,.5f)};
    for(int y=0;y<4;y++){
        var plane=new GameObject("Chart "+y).AddComponent<SpriteRenderer>();
        plane.gameObject.layer=30;plane.transform.position=new Vector3(0,3-y*2,0);
        plane.transform.localScale=new Vector3(9,2,1);
        plane.sprite=shape;plane.color=shades[y];plane.sharedMaterial=front;
        var bar=new GameObject("Unlit "+y).AddComponent<SpriteRenderer>();
        bar.gameObject.layer=30;bar.transform.position=new Vector3(5,3-y*2,0);
        bar.transform.localScale=new Vector3(1,2,1);
        bar.sprite=shape;bar.color=shades[y];bar.sharedMaterial=back;
    }
    Light2D Make(string name,Light2D.LightType type,Color tint,float power,float x,float y){
        var g=new GameObject(name);g.layer=30;
        g.transform.position=new Vector3(x,y,0);
        var l=g.AddComponent<Light2D>();l.lightType=type;
        l.blendStyleIndex=0;l.color=tint;l.intensity=power;
        var so=new SerializedObject(l);var a=so.FindProperty("m_ApplyToSortingLayers");
        a.arraySize=1;a.GetArrayElementAtIndex(0).intValue=0;so.ApplyModifiedPropertiesWithoutUndo();
        l.overlapOperation=Light2D.OverlapOperation.Additive;
        return l;
    }
    Make("Ambient",Light2D.LightType.Global,Color.white,.25f,0,0);
    for(int i=0;i<4;i++){
        var p=Make("Soft "+i,Light2D.LightType.Point,Color.white,.75f,-2,3-2*i);
        p.pointLightOuterRadius=2;p.pointLightInnerRadius=.5f;p.falloffIntensity=.5f;
        var q=Make("Tint "+i,Light2D.LightType.Point,new Color(.9f,.5f,.2f),1.5f,2,3-2*i);
        q.pointLightOuterRadius=1;q.pointLightInnerRadius=.25f;q.falloffIntensity=.5f;
    }
    var rim=Make("Secondary red channel",Light2D.LightType.Global,new Color(.1f,.45f,.6f),.5f,0,0);
    rim.blendStyleIndex=3;
    // The command runs between Editor frames. Refresh URP's light bounds
    // before rendering so this captures the lights created above.
    foreach(var lamp in trial.GetRootGameObjects().Select(g=>g.GetComponent<Light2D>()).Where(l=>l))
        typeof(Light2D).GetMethod("LateUpdate",BindingFlags.Instance|BindingFlags.NonPublic).Invoke(lamp,null);
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    var previousRT=RenderTexture.active;
    var rt=new RenderTexture(w,h,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.sRGB);
    var image=new Texture2D(w,h,TextureFormat.RGBA32,false);
    try{
        cam.targetTexture=rt;cam.Render();cam.Render();
        RenderTexture.active=rt;
        image.ReadPixels(new Rect(0,0,w,h),0,0);image.Apply();
        File.WriteAllBytes(dir+"/unity.png",image.EncodeToPNG());
        var result=new List<object>();
        foreach(int y in new[]{3,1,-1,-3})foreach(float x in new[]{-4.25f,-3.75f,-3.5f,-3.25f,-3,-2.75f,-2,0,2,3.1f,4,5}){
            Color32 pixel=image.GetPixel(Mathf.RoundToInt((x+6)*64),(y+4)*64);
            result.Add(new{x,y,r=pixel.r,g=pixel.g,b=pixel.b});
        }
        File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(result));
    }finally{
        cam.targetTexture=null;RenderTexture.active=previousRT;rt.Release();
        foreach(UnityEngine.Object obj in new UnityEngine.Object[]{image,rt,shape,map,mask,front,back})UnityEngine.Object.DestroyImmediate(obj);
    }
    File.WriteAllText("Builds/latest-lights.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);

}
