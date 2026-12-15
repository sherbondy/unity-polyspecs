using System;
using System.IO;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using Object=UnityEngine.Object;
var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||SceneManager.sceneCount!=1||
    Directory.GetParent(Application.dataPath).Name!="CompatLab")throw new Exception("Use the clean CompatLab project.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Integration-"+Guid.NewGuid().ToString("N"));
var target=new RenderTexture(192,128,24,RenderTextureFormat.ARGB32){name="Contact depth"};
var material=new Material(Shader.Find("Universal Render Pipeline/Lit")){color=Color.white,name="Chalk"};
try{
    material.SetFloat("_Smoothness",0f);
    var main=new GameObject("Viewer").AddComponent<Camera>();
    main.tag="MainCamera";main.cullingMask=1;
    var cam=new GameObject("Contact").AddComponent<Camera>();
    cam.targetTexture=target;cam.cullingMask=1<<21;cam.allowHDR=false;cam.allowMSAA=false;
    cam.aspect=1.5f;cam.nearClipPlane=.1f;cam.farClipPlane=8;
    cam.orthographic=true;cam.orthographicSize=1;cam.fieldOfView=36.8699f;
    cam.clearFlags=CameraClearFlags.SolidColor;cam.backgroundColor=Color.black;
    var lamp=new GameObject("Light").AddComponent<Light>();
    lamp.type=LightType.Directional;lamp.intensity=1;lamp.shadows=LightShadows.None;lamp.cullingMask=1<<21;
    GameObject Block(string name,float x,float z,float width){
        var go=GameObject.CreatePrimitive(PrimitiveType.Cube);
        go.name=name;go.layer=21;Object.DestroyImmediate(go.GetComponent<Collider>());
        go.transform.position=new Vector3(x,0,z);
        go.transform.localScale=new Vector3(width,4,.5f);
        go.GetComponent<MeshRenderer>().sharedMaterial=material;
        return go;
    }
    Block("Wall",0,3.25f,5);
    var step=Block("Ledge",-1.5f,3.1f,3);
    var opts=new PolySpecs.Editor.BuildOptions {packageId="dev.polyspecs.tests.obscurance",includeAudio=false,
        extension=Path.GetFullPath("Inputs/OcclusionTrace.js")};
    var result=LensBuild.Build(dir,opts);
    if(result.Failed)return new{result.issues};
    File.WriteAllText("Builds/latest-obscurance.txt",dir);
    return new{result.methods,result.packageBytes,result.signatureVerified,result.rendererFeatures,result.issues};
}finally{
    SceneManager.SetActiveScene(previous);EditorSceneManager.CloseScene(scene,true);
    Object.DestroyImmediate(material);Object.DestroyImmediate(target);
}
