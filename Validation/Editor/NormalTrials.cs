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
var dir=Path.GetFullPath("Builds/Tests/normals-"+Guid.NewGuid().ToString("N"));

try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.normals",includeAudio=false};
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
    var normals=new List<Texture2D>();
    var sprites=new List<Sprite>();
    var front=new Material(lit);
    var back=new Material(flat);
    var axes=new[]{new Vector3(0,0,1),new Vector3(.8f,0,.6f),new Vector3(-.8f,0,.6f),new Vector3(0,.8f,.6f)};
    for(int y=0;y<4;y++){
        var normal=new Texture2D(8,8,TextureFormat.RGBA32,false,true);
        normal.name="Normal "+y;
        var axis=axes[y];
        normal.SetPixels(Enumerable.Repeat(new Color(axis.x*.5f+.5f,axis.y*.5f+.5f,axis.z*.5f+.5f,1),64).ToArray());normal.Apply();
        normals.Add(normal);
        var shape=Sprite.Create(map,new Rect(0,0,8,8),Vector2.one*.5f,8,0,SpriteMeshType.FullRect,
            Vector4.zero,false,new[]{new UnityEngine.SecondarySpriteTexture{name="_NormalMap",texture=normal}});
        shape.name="Normal patch "+y;sprites.Add(shape);
        var plane=new GameObject("Chart "+y).AddComponent<SpriteRenderer>();
        plane.gameObject.layer=30;plane.transform.position=new Vector3(0,3-y*2,0);
        plane.transform.localScale=new Vector3(10,2,1);
        plane.sprite=shape;plane.color=Color.white;plane.sharedMaterial=front;
        var bar=new GameObject("Unlit "+y).AddComponent<SpriteRenderer>();
        bar.gameObject.layer=30;bar.transform.position=new Vector3(5.5f,3-y*2,0);
        bar.transform.localScale=new Vector3(1,2,1);bar.sprite=shape;
        bar.color=new Color(.15f,.25f,.8f);bar.sharedMaterial=back;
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
    for(int i=0;i<4;i++){
        var p=Make("Light "+i,Light2D.LightType.Point,Color.white,.85f,-2,3-2*i+.33f);
        p.pointLightOuterRadius=1.58f;p.pointLightInnerRadius=1.3f;
        var settings=new SerializedObject(p);
        settings.FindProperty("m_NormalMapQuality").intValue=(int)Light2D.NormalMapQuality.Accurate;
        settings.FindProperty("m_NormalMapDistance").floatValue=.65f;
        settings.ApplyModifiedPropertiesWithoutUndo();
        var q=Make("Flat "+i,Light2D.LightType.Point,new Color(.4f,.66f,.88f),.85f,2,3-2*i);
        q.pointLightOuterRadius=1.58f;q.pointLightInnerRadius=1.3f;
        if(q.normalMapQuality!=Light2D.NormalMapQuality.Disabled)throw new Exception("Expected a flat control light");
    }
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
        foreach(int y in new[]{3,1,-1,-3})foreach(float x in new[]{-3,-2.75f,-2.5f,-2.25f,-2,-1.75f,-1.5f,-1.25f,-1,0,2,5.5f}){
            Color32 pixel=image.GetPixel(Mathf.RoundToInt((x+6)*64),(y+4)*64);
            result.Add(new{x,y,r=pixel.r,g=pixel.g,b=pixel.b});
        }
        File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(result));
    }finally{
        foreach(var sprite in sprites)UnityEngine.Object.DestroyImmediate(sprite);
        foreach(var normal in normals)UnityEngine.Object.DestroyImmediate(normal);
        cam.targetTexture=null;RenderTexture.active=previousRT;rt.Release();
        foreach(UnityEngine.Object obj in new UnityEngine.Object[]{image,rt,map,front,back})UnityEngine.Object.DestroyImmediate(obj);
    }
    File.WriteAllText("Builds/latest-normals.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);

}
