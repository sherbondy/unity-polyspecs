using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs;
using PolySpecs.Editor;
using UnityEngine.Rendering.Universal;
using System.Collections.Generic;
using Newtonsoft.Json;
using Object=UnityEngine.Object;

var active = SceneManager.GetActiveScene();
if (Path.GetFileName(Path.GetDirectoryName(Application.dataPath)) != "Rigs" || !Application.isBatchMode ||
    Application.isPlaying || active.isDirty || SceneManager.sceneCount != 1)
    throw new InvalidOperationException("Use a clean scene in the private vehicle project.");

string dir=Path.GetFullPath("Builds/Sky-"+Guid.NewGuid().ToString("N"));
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var previous=RenderTexture.active;
var before=new List<int[]>();
try{
    var test=new GameObject("Sky").AddComponent<SkyTrial>();
    var c=new GameObject("Sky Camera").AddComponent<Camera>();
    c.tag="MainCamera";
    c.gameObject.AddComponent<PolyScreen>().aspectRatio=2;
    c.backgroundColor=new Color(.2f,.1f,.7f,1);c.orthographicSize=1.5f;c.fieldOfView=60;
    c.allowHDR=false;c.allowMSAA=false;c.cullingMask=0;
    c.GetUniversalAdditionalCameraData().renderType=CameraRenderType.Base;
    if(!RenderSettings.skybox)return new{missing=true};
    test.view=c;
    const int w=1024,h=512;
    var target=new RenderTexture(w,h,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.sRGB);
    var reader=new Texture2D(w,h,TextureFormat.RGBA32,false);
    try{
        c.targetTexture=target;
        for(int i=0;i<10;i++){
            test.Show(i);
            c.Render();
            RenderTexture.active=target;
            reader.ReadPixels(new Rect(0,0,w,h),0,0,false);
            var pixels=reader.GetPixels32();var list=new List<int>();
            for(int y=0;y<5;y++)
                for(int x=0;x<5;x++){
                    var p=pixels[(2*y+1)*h/10*w+(2*x+1)*w/10];
                    list.Add(p.r);list.Add(p.g);list.Add(p.b);
                }
            before.Add(list.ToArray());
        }
    }finally{
        c.targetTexture=null;
        RenderTexture.active=previous;
        Object.DestroyImmediate(reader);
        Object.DestroyImmediate(target);
    }
    var json=JsonConvert.SerializeObject(before);
    test.Show(0);
    var trace=Path.GetFullPath("Builds/sky-proof.js");
    File.WriteAllText(trace,"const skyReference="+json+";\n"+File.ReadAllText("Inputs/SkyTrace.js"));
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.sky",includeAudio=false,
        gameView=true,apiUsageFrame=-1,extension=trace};
    var report=LensBuild.Build(dir,options);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-sky.txt",dir);
    return new {dir,report.packageBytes,report.methods,values=before.Select(a=>a[36]).ToArray(),src=RenderSettings.skybox.name};
}finally{
    RenderTexture.active=previous;
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene,true);
}
