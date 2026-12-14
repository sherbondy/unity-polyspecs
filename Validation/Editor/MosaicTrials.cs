using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;
using PolySpecs;
using PolySpecs.Editor;
using Object=UnityEngine.Object;

var previous=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||
   Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Use a clean saved scene in SampleLab.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Mosaic-"+Guid.NewGuid().ToString("N"));
var mats=new List<Material>();
var cams=new List<Camera>();
var keep=Shader.GetGlobalInt("_UnevenResolution");
var oldTarget=RenderTexture.active;
GameObject Tile(string name,int layer,float x,float y,float sx,float sy,Color color)
{
    var tile=GameObject.CreatePrimitive(PrimitiveType.Cube);
    Object.DestroyImmediate(tile.GetComponent<BoxCollider>());
    tile.name=name;tile.layer=layer;
    tile.transform.position=new Vector3(x,y,0);
    tile.transform.localScale=new Vector3(sx,sy,.1f);
    var paint=new Material(Shader.Find("Universal Render Pipeline/Unlit")){name=name};
    paint.SetColor("_BaseColor",color);tile.GetComponent<Renderer>().sharedMaterial=paint;
    mats.Add(paint);return tile;
}
Camera Make(string name,Transform parent,int mask,Color clear)
{
    var cam=new GameObject(name).AddComponent<Camera>();
    cams.Add(cam);cam.transform.SetParent(parent,false);
    cam.orthographic=true;cam.cullingMask=mask;cam.clearFlags=CameraClearFlags.SolidColor;
    cam.backgroundColor=clear;cam.transform.localPosition=new Vector3(0,0,-10);
    cam.allowMSAA=false;cam.allowHDR=false;return cam;
}
try{
    var camera=Make("Panel",null,1<<27,Color.black);
    camera.tag="MainCamera";
    camera.gameObject.AddComponent<PolyScreen>().aspectRatio=2;
    var composite=camera.gameObject.AddComponent<RenderTextureCompositor>();
    var pass=camera.gameObject.AddComponent<PolyImagePass>();
    composite.shader=pass.shader=Shader.Find("Hidden/PolySpecs/PairedViews");
    pass.background="_LowResTexture";pass.overlay="_UITexture";
    pass.sampling=PolyImagePass.Sampling.MatchWidth;
    var world=Make("World",camera.transform,1<<29,Color.blue);
    world.gameObject.AddComponent<RenderTextureCamera>();
    var hud=Make("HUD",camera.transform,1<<28,Color.clear);
    hud.gameObject.AddComponent<UIRenderTextureCamera>();
    var tile=Tile("Snap",29,-2.013f,0,4,5,Color.green);
    var anchor=new GameObject("Moving parent");
    anchor.transform.position=tile.transform.position;
    tile.transform.SetParent(anchor.transform,true);
    // Another private suite can have a copy in Assembly-CSharp.
    tile.AddComponent(typeof(RenderTextureCamera).Assembly.GetType("SnapToPixelPerfect",true));
    Tile("Overlay",28,0,0,2,2,Color.red);
    Tile("Crop",28,2.6f,2,1,1,new Color(1,1,0));
    var size=new GameObject("Fitter",typeof(RectTransform),typeof(AspectRatioFitter),typeof(AspectRatioRectTransform));
    var trace=Path.GetFullPath("Inputs/MosaicTrace.js");
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.mosaic",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText("Builds/latest-mosaic.txt",dir);
    return new{dir,report.accepted,report.packageBytes,report.methods,report.issues};
}finally{
    Shader.SetGlobalInt("_UnevenResolution",keep);RenderTexture.active=oldTarget;
    foreach(var cam in cams)if(cam&&cam.targetTexture&&!EditorUtility.IsPersistent(cam.targetTexture)){
        var t=cam.targetTexture;cam.targetTexture=null;Object.DestroyImmediate(t);
    }
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    foreach(var mat in mats)Object.DestroyImmediate(mat);
}
