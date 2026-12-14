using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEngine;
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
var dir=Path.GetFullPath("Builds/Aperture-"+Guid.NewGuid().ToString("N"));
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
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.orthographic=true;cam.orthographicSize=2.2f;
    cam.transform.position=new Vector3(0,0,-8);
    cam.cullingMask=1<<27;
    cam.clearFlags=CameraClearFlags.SolidColor;
    cam.backgroundColor=new Color(.018f,.035f,.1f);
    cam.gameObject.AddComponent<PolyScreen>().aspectRatio=2;
    var probe=new GameObject("Probe").AddComponent<ApertureProbe>();
    var view=probe.view=new GameObject("View").AddComponent<Camera>();
    view.depth=-1;
    view.transform.position=new Vector3(0,0,-5);
    view.orthographic=true;view.orthographicSize=1.5f;
    view.enabled=false;view.allowHDR=false;view.allowMSAA=false;
    view.cullingMask=1<<29;view.clearFlags=CameraClearFlags.SolidColor;view.backgroundColor=Color.blue;
    probe.liveMonitor=Tile("Live",27,-2.1f,0,2,4,3,Color.white);
    probe.frozenMonitor=Tile("Copy",27,2.1f,0,2,4,3,Color.white);
    Tile("Back",29,0,0,0,2.5f,2.55f,Color.green);
    Tile("Stripe",29,-1.5f,1,-.2f,.53f,.53f,new Color(1,1,0));
    probe.nearTile=Tile("Front",29,0,0,-.4f,1.4f,1.4f,Color.red).transform;
    Tile("Masked",28,-1,-.5f,-.85f,.62f,1.7f,Color.magenta);
    probe.Begin();probe.Advance();probe.Advance();probe.Advance();
    var json=JsonConvert.SerializeObject(probe.results);
    var count=probe.results.Count;
    var colors=Enumerable.Range(0,count/3).Select(i=>string.Join(",",probe.results.Skip(i*3).Take(3))).Distinct().ToArray();
    if(count!=525||colors.Length<5)throw new InvalidOperationException("Insufficient reference colors "+string.Join(" / ",colors));
    // Compare the final game camera separately from raw texture reads.
    var finalTarget=new RenderTexture(1024,512,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
    var screen=new Texture2D(1024,512,TextureFormat.RGBA32,false,true);
    var panel=new List<float>();
    try{
        cam.enabled=false;cam.allowHDR=false;cam.allowMSAA=false;
        cam.targetTexture=finalTarget;
        cam.Render();RenderTexture.active=finalTarget;
        screen.ReadPixels(new Rect(0,0,1024,512),0,0,false);
        var png=screen.EncodeToPNG();
        Directory.CreateDirectory("Builds");
        File.WriteAllBytes("Builds/aperture-reference.png",png);
        for(int k=0;k<2;k++)for(int j=-2;j<=2;j++)for(int i=-3;i<=3;i++){
            var point=cam.WorldToViewportPoint(new Vector3((k==0?-2.1f:2.1f)+i*.5f,j*.5f,2));
            var color=screen.GetPixel((int)(1024*point.x),(int)(512*point.y));
            panel.Add(color.r);panel.Add(color.g);panel.Add(color.b);
        }
    }finally{
        cam.targetTexture=null;cam.enabled=true;
        RenderTexture.active=before;
        finalTarget.Release();
        Object.DestroyImmediate(finalTarget);Object.DestroyImmediate(screen);
    }
    probe.Clean();
    probe.results=null;probe.phase=0;
    probe.nearTile.localPosition=new Vector3(0,0,-.4f);
    view.transform.position=new Vector3(0,0,-5);
    view.orthographic=true;view.cullingMask=1<<29;view.enabled=false;
    var trace=Path.GetFullPath("Builds/aperture-proof.js");
    File.WriteAllText(trace,"const apertureReference="+json+",panelReference="+JsonConvert.SerializeObject(panel)+";\n"+File.ReadAllText("Inputs/ApertureTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.aperture",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText(dir+"/panel.json",JsonConvert.SerializeObject(panel));
    File.WriteAllText("Builds/latest-aperture.txt",dir);
    return new{dir,report.accepted,report.packageBytes,report.methods,count,colors,report.issues};
}finally{
    RenderTexture.active=before;
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    foreach(var material in mats)Object.DestroyImmediate(material);
}
