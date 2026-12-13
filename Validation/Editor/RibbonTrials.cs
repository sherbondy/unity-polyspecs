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

var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/ribbons-"+Guid.NewGuid().ToString("N"));
var keep=new System.Collections.Generic.List<UnityEngine.Object>();
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.ribbons",includeAudio=false,linearTransparency=true};
    var holder=new GameObject("Ribbon chart");
    const string shaderName="Legacy Shaders/Particles/Alpha Blended Premultiply";
    var shader=Shader.Find(shaderName);
    if(!shader||!shader.isSupported||ShaderUtil.ShaderHasError(shader))throw new Exception("Missing Unity line shader.");
    var plain=new Material(shader){name="Plain"};
    var stripes=new Material(shader){name="Stripes"};
    var map=new Texture2D(4,1,TextureFormat.RGBA32,false,false){name="Ribbon alpha",filterMode=FilterMode.Point};
    keep.Add(plain);keep.Add(stripes);keep.Add(map);
    map.SetPixels(new[]{
        new Color(1,.5f,.25f,1),new Color(.55f,.65f,.35f,.8f),
        new Color(.4f,.35f,.23f,.5f),new Color(.22f,.1f,.28f,.26f)});
    map.Apply();
    stripes.mainTexture=map;
    for(int i=0;i<8;i++){
        var go=new GameObject("Ray "+i);
        go.transform.SetParent(holder.transform,false);
        go.transform.localPosition=new Vector3(0,(i-3.5f)/16f,0);
        var line=go.AddComponent<LineRenderer>();
        line.sharedMaterial=i>=6?stripes:plain;
        line.useWorldSpace=false;line.positionCount=2;
        line.SetPositions(new[]{Vector3.left*.5f,Vector3.right*.5f});
        line.widthMultiplier=.045f;
        line.alignment=LineAlignment.TransformZ;
        line.applyActiveColorSpace=(i&1)!=0;
        var left=i<2?new Color(.6f,.32f,.84f):i<4?new Color(.92f,1,.55f,.06f):
            new Color(.4f,.25f,.9f,.35f);
        var right=i<2?left:i<4?new Color(.92f,1,.55f,.98f):new Color(.78f,.94f,.15f,.9f);
        line.startColor=left;line.endColor=right;
    }
    const int w=512,h=256;
    var old=RenderTexture.active;
    var target=new RenderTexture(w,h,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.sRGB);
    var tex=new Texture2D(w,h,TextureFormat.RGBA32,false);
    keep.Add(target);keep.Add(tex);
    const ulong mask=1UL<<46;
    EditorSceneManager.SetSceneCullingMask(trial,mask);cam.overrideSceneCullingMask=mask;
    cam.fieldOfView=2*Mathf.Atan(.125f)*Mathf.Rad2Deg;cam.aspect=2;
    cam.clearFlags=CameraClearFlags.SolidColor;
    var pixels=new System.Collections.Generic.List<byte>();
    try{
        cam.targetTexture=target;
        for(int phase=0;phase<2;phase++){
            cam.backgroundColor=phase==0?Color.black:new Color(.08f,.18f,.25f,1);
            cam.Render();cam.Render();RenderTexture.active=target;
            tex.ReadPixels(new Rect(0,0,w,h),0,0);tex.Apply();
            var bytes=tex.GetPixels32();
            for(int y=16;y<h;y+=32)for(int x=4;x<w;x+=8){
                var p=bytes[y*w+x];
                pixels.Add(p.r);pixels.Add(p.g);pixels.Add(p.b);
            }
        }
    }finally{cam.targetTexture=null;RenderTexture.active=old;target.Release();}
    string samples=Convert.ToBase64String(pixels.ToArray());
    opts.extension=Path.GetFullPath("Temp/PolySpecsRibbonTrace.js");
    File.WriteAllText(opts.extension,File.ReadAllText("../Validation/Interop/RibbonTrace.js").Replace("UNITY_RIBBON_VALUES",samples));
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(new{shader=shaderName,width=w,height=h,samples}));
    File.WriteAllText("Builds/latest-ribbons.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    foreach(var item in keep)if(item)UnityEngine.Object.DestroyImmediate(item);
}
