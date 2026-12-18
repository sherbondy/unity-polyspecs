using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using Newtonsoft.Json;
using PolySpecs;
using PolySpecs.Checks;
using PolySpecs.Editor;
using Object=UnityEngine.Object;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path)||
    SceneManager.sceneCount!=1||EditorUtility.scriptCompilationFailed)
    throw new InvalidOperationException("Start from a clean saved URP scene in batch mode.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Enamel-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(dir);
var keep=new List<Object>();
var before=RenderTexture.active;
try{
    var camera=new GameObject("Gallery").AddComponent<Camera>();
    camera.tag="MainCamera";
    camera.gameObject.AddComponent<PolyScreen>().aspectRatio=4f/3;
    camera.orthographic=true;camera.orthographicSize=1.5f;camera.aspect=4f/3;camera.allowHDR=false;
    camera.transform.position=Vector3.back*3;
    camera.clearFlags=CameraClearFlags.SolidColor;
    camera.backgroundColor=new Color(.035f,.04f,.05f,1);
    camera.cullingMask=1<<28;
    var probe=new GameObject("Kiln").AddComponent<EnamelProbe>();
    var key=probe.key=new GameObject("Sun").AddComponent<Light>();
    key.type=LightType.Directional;key.intensity=1.2f;key.color=Color.white;
    key.transform.rotation=Quaternion.Euler(10,-25,0);
    RenderSettings.sun=key;
    RenderSettings.fog=false;
    RenderSettings.ambientMode=UnityEngine.Rendering.AmbientMode.Flat;
    RenderSettings.ambientLight=new Color(.15f,.15f,.15f,1);
    var swatch=new Texture2D(16,8,TextureFormat.RGBA32,false,false){name="Stripe",wrapMode=TextureWrapMode.Repeat,filterMode=FilterMode.Point};
    keep.Add(swatch);
    var pattern=new Color32[128];
    for(int j=0;j<pattern.Length;j++)pattern[j]=(j%16)<4?new Color32(142,142,142,255):new Color32(255,255,255,255);
    swatch.SetPixels32(pattern);swatch.Apply();
    var grain=new Texture2D(8,8,TextureFormat.RGBA32,false,true){name="Brush",wrapMode=TextureWrapMode.Repeat};
    keep.Add(grain);
    grain.SetPixels32(Enumerable.Range(0,64).Select(i=>new Color32((byte)((i%8)<4?98:157),128,248,255)).ToArray());grain.Apply();
    const string root="Assets/BridgeChecks/Surface Studies/";
    Material Make(string asset,string name,Color tint)
    {
        var shader=AssetDatabase.LoadAssetAtPath<Shader>(root+asset+".shadergraph");
        if(!shader||ShaderUtil.ShaderHasError(shader))throw new InvalidOperationException("Cannot load "+asset);
        var m=new Material(shader){name=name};
        keep.Add(m);m.color=tint;m.mainTexture=swatch;
        m.SetVector("_Slide",Vector4.zero);
        return m;
    }
    var ink=Make("Stencil Ink","Ink",new Color(.02f,.82f,.81f,1));
    probe.replacement=Make("Stencil Ink","Vermilion",new Color(.97f,.12f,.045f,1));
    var clay=Make("Clay","Clay",new Color(.88f,.44f,.09f,1));
    clay.SetTexture("_BumpMap",grain);
    clay.SetFloat("_Smoothness",.36f);
    var mesh=new Mesh{name="Panel"};
    keep.Add(mesh);
    mesh.vertices=new[]{new Vector3(-.48f,-.73f,0),new Vector3(-.48f,.73f,0),new Vector3(.48f,.73f,0),new Vector3(.48f,-.73f,0)};
    mesh.uv=new[]{Vector2.zero,Vector2.up,Vector2.one,Vector2.right};
    mesh.normals=Enumerable.Repeat(Vector3.back,4).ToArray();
    mesh.tangents=Enumerable.Repeat(new Vector4(1,0,0,-1),4).ToArray();
    mesh.colors32=new[]{new Color32(64,64,64,255),new Color32(255,255,255,255),new Color32(255,255,255,255),new Color32(64,64,64,255)};
    mesh.triangles=new[]{0,1,2,0,2,3};mesh.RecalculateBounds();
    MeshRenderer Card(string label,float x,Material m)
    {
        var go=new GameObject(label){layer=28};
        go.transform.position=new Vector3(x,0,0);
        go.AddComponent<MeshFilter>().sharedMesh=mesh;
        var r=go.AddComponent<MeshRenderer>();
        r.sharedMaterial=m;
        return r;
    }
    probe.patterned=Card("Left",-1.26f,ink);
    probe.masked=Card("Middle",0,ink);
    probe.fired=Card("Right",1.26f,clay);
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.enamel",includeAudio=false,extension=Path.GetFullPath("AgentScripts/EnamelTrace.js")};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    const ulong mask=1UL<<45;
    EditorSceneManager.SetSceneCullingMask(scene,mask);
    camera.overrideSceneCullingMask=mask;
    var rt=new RenderTexture(768,576,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.sRGB){antiAliasing=1};
    var pixels=new Texture2D(768,576,TextureFormat.RGBA32,false,false);
    keep.Add(rt);keep.Add(pixels);
    camera.targetTexture=rt;
    var snapshots=new List<object>();
    int[][] Samples()
    {
        var rgb=new List<int[]>();
        void At(float x,float y){
            var p=(Color32)pixels.GetPixel(Mathf.FloorToInt((x+2)*192),Mathf.FloorToInt((y+1.5f)*192));
            rgb.Add(new[]{(int)p.r,(int)p.g,(int)p.b});
        }
        foreach(float center in new[]{-1.26f,0f,1.26f}){
            At(center+.06f,0);At(center-.34f,0);At(center+.22f,.5f);At(center+.22f,-.5f);
        }
        At(-1.70f,0);At(-.51f,0);
        return rgb.ToArray();
    }
    void Invoke(string name)=>typeof(EnamelProbe).GetMethod(name,BindingFlags.NonPublic|BindingFlags.Instance).Invoke(probe,null);
    Invoke("Start");
    keep.Add(probe.patterned.sharedMaterial);
    foreach(int frame in new[]{36,85,130}){
        while(probe.frame<frame)Invoke("Update");
        if(frame==130)keep.Add(probe.masked.sharedMaterial);
        camera.Render();camera.Render();RenderTexture.active=rt;
        pixels.ReadPixels(new Rect(0,0,rt.width,rt.height),0,0);pixels.Apply();
        File.WriteAllBytes(Path.Combine(dir,frame+"-unity.png"),pixels.EncodeToPNG());
        snapshots.Add(new{frame,probe.checks,pixels=Samples()});
    }
    camera.targetTexture=null;
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(new{unity=Application.unityVersion,snapshots},Formatting.Indented));
    File.WriteAllText("Builds/latest-enamel.txt",dir);
    return new{dir,report.methods,report.packageBytes,probe.checks,report.signatureVerified,report.issues};
}finally{
    RenderTexture.active=before;
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    foreach(var obj in keep)if(obj)Object.DestroyImmediate(obj);
}
