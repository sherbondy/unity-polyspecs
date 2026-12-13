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
var dir=Path.GetFullPath("Builds/Tests/shadows-"+Guid.NewGuid().ToString("N"));

try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.shadows",includeAudio=false};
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
    var caps=new List<Sprite>();
    var front=new Material(lit);
    var back=new Material(flat);
    var shape=Sprite.Create(map,new Rect(0,0,8,8),Vector2.one*.5f,8,0,SpriteMeshType.FullRect);
    shape.name="White patch";
    var plane=new GameObject("Chart").AddComponent<SpriteRenderer>();
    plane.gameObject.layer=30;plane.transform.localScale=new Vector3(12,8,1);
    plane.sprite=shape;plane.color=Color.white;plane.sharedMaterial=front;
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
    for(int i=0;i<4;i++)foreach(int sign in new[]{1,-1}){
        float y=3-2*i;
        var p=Make("Light "+i+" "+sign,Light2D.LightType.Point,Color.white,.75f,-2.5f*sign,y);
        p.pointLightOuterRadius=1.9f;p.pointLightInnerRadius=1.7f;
        p.shadowsEnabled=sign==1||i!=3;p.shadowIntensity=sign==1?1:.5f;
        p.shadowSoftness=0;
        if(i==3){
            var settings=new SerializedObject(p);
            settings.FindProperty("m_NormalMapQuality").intValue=(int)Light2D.NormalMapQuality.Accurate;
            settings.FindProperty("m_NormalMapDistance").floatValue=2;
            settings.ApplyModifiedPropertiesWithoutUndo();
        }
        var post=new GameObject("Post "+i+" "+sign);
        post.layer=30;post.transform.position=new Vector3(-1.78f*sign,y,0);
        if(i<3){
            var cover=post.AddComponent<SpriteRenderer>();
            var square=Sprite.Create(map,new Rect(0,0,8,8),Vector2.one*.5f,20,0,SpriteMeshType.FullRect);
            cover.sprite=square;cover.sharedMaterial=front;cover.sortingOrder=1;
            caps.Add(square);
        }
        if(i==3&&sign==1)post.AddComponent<BoxCollider2D>().size=new Vector2(.4f,.56f);
        var caster=post.AddComponent<ShadowCaster2D>();
        caster.castingOption=i==1?ShadowCaster2D.ShadowCastingOptions.CastAndSelfShadow:
            i==2?ShadowCaster2D.ShadowCastingOptions.SelfShadow:ShadowCaster2D.ShadowCastingOptions.CastShadow;
        var so=new SerializedObject(caster);
        var a=so.FindProperty("m_ApplyToSortingLayers");
        a.arraySize=1;a.GetArrayElementAtIndex(0).intValue=0;
        if(i<3&&sign==1||i==3&&sign==-1)so.FindProperty("m_ShadowCastingSource").intValue=1;
        else if(so.FindProperty("m_ShadowCastingSource").intValue!=2)throw new Exception("Expected sprite or collider shadow source");
        var path=so.FindProperty("m_ShapePath");
        path.arraySize=4;
        for(int index=0;index<4;index++)
            path.GetArrayElementAtIndex(index).vector3Value=new Vector3(index<2?-.18f:.18f,index==1||index==2?.28f:-.28f,0);
        so.FindProperty("m_ShapePathHash").intValue=56;
        so.ApplyModifiedPropertiesWithoutUndo();
        caster.Update();
    }
    Physics2D.SyncTransforms();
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
        foreach(int y in new[]{3,1,-1,-3})foreach(float x in new[]{-3.5f,-2.5f,-2.1f,-1.78f,-1.3f,-1,1,1.3f,1.78f,2.1f,2.5f,3.5f}){
            Color32 pixel=image.GetPixel(Mathf.RoundToInt((x+6)*64),(y+4)*64);
            result.Add(new{x,y,r=pixel.r,g=pixel.g,b=pixel.b});
        }
        File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(result));
    }finally{
        foreach(var cap in caps)UnityEngine.Object.DestroyImmediate(cap);
        UnityEngine.Object.DestroyImmediate(shape);
        cam.targetTexture=null;RenderTexture.active=previousRT;rt.Release();
        foreach(UnityEngine.Object obj in new UnityEngine.Object[]{image,rt,map,front,back})UnityEngine.Object.DestroyImmediate(obj);
    }
    File.WriteAllText("Builds/latest-shadows.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);

}
