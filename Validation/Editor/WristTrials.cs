using System;
using System.Linq;
using System.IO;
using Newtonsoft.Json;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;

var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/wrist-"+Guid.NewGuid().ToString("N"));
var keep=new System.Collections.Generic.List<UnityEngine.Object>();
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.wrist",includeAudio=false,linearTransparency=true};
    var chart=new GameObject("Fade chart");
    // If the unmodified XRI Hands Interaction Demo is installed locally,
    // exercise its real material, including the original blend keywords.
    const string source="Assets/Samples/XR Interaction Toolkit/3.7.0/Hands Interaction Demo/Materials/Unity_Hand_Medium.mat";
    bool xri=File.Exists(source);
    var original=xri?AssetDatabase.LoadAssetAtPath<Material>(source):null;
    if(xri&&!original)throw new Exception("Cannot load the installed XRI wrist material");
    if(xri)opts.packageId="dev.polyspecs.tests.xriwrist";
    var shader=xri?original.shader:Shader.Find("PolySpecs/Hand Highlights");
    if(!shader||!shader.isSupported||ShaderUtil.ShaderHasError(shader))throw new Exception("Missing hand shader");
    var paint=xri?new Material(original):new Material(shader);
    paint.name="Silhouette";
    keep.Add(paint);
    paint.SetTexture("_CombinedFingerIndexHighlightMask",Texture2D.blackTexture);
    paint.SetColor("_MainColor",Color.white);paint.SetColor("_EdgeColor",Color.white);
    paint.SetVector("_FadeCenter",Vector4.zero);paint.SetVector("_FadeScale",Vector4.one);
    paint.SetFloat("_FadeStart",.12f);paint.SetFloat("_FadeSize",.24f);
    paint.SetFloat("_NoiseStrength",0);paint.SetFloat("_NoiseScale",23);
    for(int i=0;i<2;i++){
        var go=GameObject.CreatePrimitive(PrimitiveType.Quad);
        go.name=i==0?"Wrist":"Grain";
        go.transform.SetParent(chart.transform,false);
        go.transform.localPosition=Vector3.right*(i==0?-.25f:.25f);
        go.transform.localScale=Vector3.one*.5f;
        UnityEngine.Object.DestroyImmediate(go.GetComponent<Collider>());
        var r=go.GetComponent<MeshRenderer>();
        r.sharedMaterial=paint;
        if(i==1){
            var block=new MaterialPropertyBlock();
            block.SetFloat("_NoiseStrength",.55f);
            block.SetVector("_FadeCenter",new Vector4(.03f,0,.03f,0));
            block.SetVector("_FadeScale",new Vector4(.88f,1.1f,1,0));
            r.SetPropertyBlock(block);
        }
    }
    byte[] expected=new byte[2048*4];
    cam.fieldOfView=2*Mathf.Atan(.125f)*Mathf.Rad2Deg;cam.aspect=2;
    cam.clearFlags=CameraClearFlags.SolidColor;cam.backgroundColor=Color.black;
    const int w=512,h=256;
    var previousRT=RenderTexture.active;
    var target=new RenderTexture(w,h,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.sRGB);
    var tex=new Texture2D(w,h,TextureFormat.RGBA32,false);
    keep.Add(target);keep.Add(tex);
    const ulong layer=1UL<<47;
    EditorSceneManager.SetSceneCullingMask(trial,layer);
    cam.overrideSceneCullingMask=layer;
    try{
        cam.targetTexture=target;
        int index=0;
        for(int phase=0;phase<2;phase++){
            cam.backgroundColor=phase==0?Color.black:new Color(.08f,.18f,.25f,1);
            cam.Render();cam.Render();RenderTexture.active=target;
            tex.ReadPixels(new Rect(0,0,w,h),0,0);tex.Apply();
            var bytes=tex.GetPixels32();
            for(int y=4;y<h;y+=8)for(int x=4;x<w;x+=8){
                var p=bytes[y*w+x];
                expected[index++]=p.r;
                if(phase!=0){expected[index++]=p.g;expected[index++]=p.b;}
            }
        }
    }finally{cam.targetTexture=null;RenderTexture.active=previousRT;target.Release();}
    string samples=Convert.ToBase64String(expected);
    opts.extension=Path.GetFullPath("Temp/PolySpecsWristTrace.js");
    File.WriteAllText(opts.extension,File.ReadAllText("../Validation/Interop/WristTrace.js").Replace("UNITY_WRIST_VALUES",samples));
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    File.WriteAllBytes(dir+"/unity.png",tex.EncodeToPNG());
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(new{size=.24f,start=.12f,scale=23,strength=.55f,samples}));
    File.WriteAllText("Builds/latest-wrist.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    foreach(var item in keep)if(item)UnityEngine.Object.DestroyImmediate(item);
}
