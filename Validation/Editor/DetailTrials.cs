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
var dir=Path.GetFullPath("Builds/Detail-"+Guid.NewGuid().ToString("N"));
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
    var probe=new GameObject("Probe").AddComponent<DetailProbe>();
    var cam=probe.screen=new GameObject("Main").AddComponent<Camera>();
    cam.tag="MainCamera";cam.gameObject.AddComponent<PolyScreen>().aspectRatio=2;
    cam.orthographic=true;cam.fieldOfView=60;cam.aspect=2;cam.cullingMask=1<<28;
    cam.allowMSAA=false;cam.allowHDR=false;
    cam.clearFlags=CameraClearFlags.SolidColor;cam.backgroundColor=Color.black;
    var group=probe.group=new GameObject("Detail").AddComponent<LODGroup>();
    probe.high=Tile("Fine",28,0,0,0,1,1,Color.red);
    probe.medium=Tile("Medium",28,0,0,0,1,1,Color.green);
    probe.low=Tile("Coarse",28,0,0,0,1,1,Color.blue);
    foreach(var renderer in new[]{probe.high,probe.medium,probe.low})renderer.transform.SetParent(group.transform,false);
    group.SetLODs(new[]{new LOD(.6f,new[]{probe.high}),new LOD(.24f,new[]{probe.medium}),new LOD(.10f,new[]{probe.low})});
    var target=new RenderTexture(200,100,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
    var reader=new Texture2D(200,100,TextureFormat.RGBA32,false,true);
    var codes=new List<string>();
    try{
        cam.targetTexture=target;
        probe.Begin();
        for(int k=0;k<12;k++){
            cam.Render();
            RenderTexture.active=target;
            reader.ReadPixels(new Rect(0,0,200,100),0,0,false);
            var c=reader.GetPixel(100,50);
            codes.Add(c.r>.7f?"R":c.g>.7f?"G":c.b>.7f?"B":"-");
            probe.Next();
        }
    }finally{
        cam.targetTexture=null;
        RenderTexture.active=before;
        Object.DestroyImmediate(target);Object.DestroyImmediate(reader);
    }
    if(probe.checks!=8||codes.Distinct().Count()!=4)
        throw new InvalidOperationException("Three LODs and a cull are required. Observed "+string.Join(",",codes));
    probe.BeginView();
    var json=JsonConvert.SerializeObject(codes);
    probe.phase=probe.checks=0;
    var trace=Path.GetFullPath("Builds/detail-proof.js");
    File.WriteAllText(trace,"const detailReference="+json+";\n"+File.ReadAllText("Inputs/DetailTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.detail",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-detail.txt",dir);
    return new{dir,report.accepted,report.packageBytes,report.methods,codes,report.issues};
}finally{
    RenderTexture.active=before;
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    foreach(var material in mats)Object.DestroyImmediate(material);
}
