using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using Newtonsoft.Json;
using PolySpecs;
using PolySpecs.Measurements;
using PolySpecs.Editor;
using Object=UnityEngine.Object;

var previous=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||
    Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Use a clean saved scene in SampleLab.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Stack-"+Guid.NewGuid().ToString("N"));
var before=RenderTexture.active;
var mats=new List<Material>();
Renderer Tile(string name,int layer,float x,float y,float z,float sizeX,float sizeY,Color c)
{
    var go=GameObject.CreatePrimitive(PrimitiveType.Cube);
    go.name=name;
    go.layer=layer;
    Object.DestroyImmediate(go.GetComponent<BoxCollider>());
    var mat=new Material(Shader.Find("Universal Render Pipeline/Unlit")){name=name,color=c};
    mat.SetColor("_BaseColor",c);
    mats.Add(mat);
    go.transform.localPosition=new Vector3(x,y,z);
    go.transform.localScale=new Vector3(sizeX,sizeY,.1f);
    var renderer=go.GetComponent<Renderer>();
    renderer.sharedMaterial=mat;return renderer;
}
try{
    Camera View(string name,int layer,bool overlay)
    {
        var cam=new GameObject(name).AddComponent<Camera>();
        cam.orthographic=true;cam.orthographicSize=1.5f;
        cam.transform.position=new Vector3(0,0,-6);
        cam.aspect=2;cam.cullingMask=1<<layer;
        cam.allowMSAA=false;cam.allowHDR=false;
        cam.clearFlags=CameraClearFlags.SolidColor;cam.backgroundColor=Color.black;
        cam.GetUniversalAdditionalCameraData().renderType=overlay?CameraRenderType.Overlay:CameraRenderType.Base;
        return cam;
    }
    var probe=new GameObject("Probe").AddComponent<StackProbe>();
    var cam=probe.screen=View("Main",28,false);
    cam.tag="MainCamera";cam.gameObject.AddComponent<PolyScreen>().aspectRatio=2;
    probe.green=View("Green overlay",29,true);
    probe.blue=View("Blue overlay",30,true);
    probe.behind=View("Behind overlay",27,true);
    // clearDepth is read-only. Author the serialized setting through the
    // same Unity property used by the URP Inspector in this temporary scene.
    using(var data=new UnityEditor.SerializedObject(probe.behind.GetUniversalAdditionalCameraData())){
        data.FindProperty("m_ClearDepth").boolValue=false;
        data.ApplyModifiedPropertiesWithoutUndo();
    }
    var stack=cam.GetUniversalAdditionalCameraData().cameraStack;
    stack.Add(probe.green);stack.Add(probe.blue);
    Tile("Red ground",28,0,0,0,6.4f,3.3f,Color.red);
    Tile("Green left",29,-.5f,0,1,2,2,Color.green);
    Tile("Blue right",30,.5f,0,2,2,2,Color.blue);
    Tile("Hidden",27,-1f,0,2,1.5f,2,Color.blue);
    Tile("Foreground",27,1f,0,-1,1.5f,2,Color.green);
    var target=new RenderTexture(200,100,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
    var reader=new Texture2D(200,100,TextureFormat.RGBA32,false,true);
    var codes=new List<string>();
    try{
        cam.targetTexture=target;
        probe.Begin();
        for(int k=0;k<6;k++){
            cam.Render();
            RenderTexture.active=target;
            reader.ReadPixels(new Rect(0,0,200,100),0,0,false);
            string code="";
            for(int x=32;x<=168;x+=34){
                var c=reader.GetPixel(x,50);
                code+=c.r>.7f?"R":c.g>.7f?"G":c.b>.7f?"B":"?";
            }
            codes.Add(code);probe.Advance();
        }
    }finally{
        cam.targetTexture=null;
        RenderTexture.active=before;
        Object.DestroyImmediate(target);Object.DestroyImmediate(reader);
    }
    if(probe.checks!=5||codes.Distinct().Count()!=5||codes[4]!="RRRGR")
        throw new InvalidOperationException("URP overlays on the base are required. Observed "+string.Join(",",codes)+" checks "+probe.checks);
    var json=JsonConvert.SerializeObject(codes);
    probe.phase=probe.checks=0;
    var trace=Path.GetFullPath("Builds/stack-proof.js");
    File.WriteAllText(trace,"const stackReference="+json+";\n"+File.ReadAllText("Inputs/StackTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.stack",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-stack.txt",dir);
    return new{dir,report.accepted,report.packageBytes,report.methods,codes,report.issues};
}finally{
    RenderTexture.active=before;
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    foreach(var material in mats)Object.DestroyImmediate(material);
}
