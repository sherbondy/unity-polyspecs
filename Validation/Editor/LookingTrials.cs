using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using Newtonsoft.Json;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using Gamekit3D;
using PolySpecs.Editor;
using Object=UnityEngine.Object;

var previous=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||
    Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Use a clean saved scene in SampleLab.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Looking-"+Guid.NewGuid().ToString("N"));
var oldTarget=RenderTexture.active;
var oldCamera=Camera.current;
var oldFlip=GL.invertCulling;
var mats=new List<Material>();
var read=new Texture2D(128,128,TextureFormat.RGBA32,false,true);
const int layer=29,reflector=28;
GameObject Box(string name,int index,Vector3 p,Vector3 size,Color color)
{
    var go=GameObject.CreatePrimitive(PrimitiveType.Cube);
    go.name=name;go.layer=index;
    go.transform.position=p;go.transform.localScale=size;
    Object.DestroyImmediate(go.GetComponent<BoxCollider>());
    var mat=new Material(Shader.Find("Universal Render Pipeline/Unlit")){name=name};
    mat.SetColor("_BaseColor",color);mats.Add(mat);
    go.GetComponent<Renderer>().sharedMaterial=mat;return go;
}
Camera Make(string name,int mask)
{
    var c=new GameObject(name).AddComponent<Camera>();
    c.cullingMask=mask;c.allowHDR=false;c.allowMSAA=false;
    c.backgroundColor=Color.black;c.clearFlags=CameraClearFlags.SolidColor;
    c.aspect=1;c.fieldOfView=54;c.farClipPlane=24;c.nearClipPlane=.25f;
    return c;
}
try{
    var cam=Make("Viewer",(1<<layer)|(1<<reflector));cam.tag="MainCamera";
    cam.transform.position=new Vector3(0,1.8f,-4);cam.transform.LookAt(Vector3.zero);
    var capture=Make("Reflected view",1<<layer);
    capture.enabled=false;
    var plane=Box("Reflector",reflector,Vector3.zero,new Vector3(4,.04f,4),Color.gray);
    plane.SetActive(false);
    var mirror=plane.AddComponent<MirrorReflection>();
    mirror.mainCamera=cam;mirror.reflectionCamera=capture;mirror.textureSize=128;
    var a=Box("Red",layer,new Vector3(-.87f,1,0),Vector3.one*.7f,Color.red);
    var b=Box("Green",layer,new Vector3(.87f,1,0),Vector3.one*.7f,Color.green);
    var hidden=Box("Clipped",layer,new Vector3(0,-.54f,0),Vector3.one*.6f,Color.blue);
    var split=Box("Split",layer,new Vector3(1.42f,.07f,1),new Vector3(.5f,1.3f,.18f),Color.magenta);
    plane.SetActive(true);
    Camera.SetupCurrent(cam);
    mirror.OnWillRenderObject();
    Camera.SetupCurrent(oldCamera);
    if(!capture.targetTexture)throw new InvalidOperationException("Missing mirror target");
    var coords=new List<float>();
    RenderTexture.active=capture.targetTexture;
    read.ReadPixels(new Rect(0,0,128,128),0,0,false);
    RenderTexture.active=oldTarget;
    var points=new[]{a.transform.position,b.transform.position,hidden.transform.position,
        split.transform.position+Vector3.up*.32f,split.transform.position-Vector3.up*.32f};
    foreach(var point in points){
        var p=capture.WorldToViewportPoint(point);
        var c=read.GetPixel((int)(128*p.x),(int)(128*p.y));
        coords.AddRange(new[]{p.x,p.y,p.z,c.r,c.g,c.b});
    }
    var matrices=new[]{capture.worldToCameraMatrix,capture.projectionMatrix};
    var reference=new{coords,matrices=matrices.Select(m=>Enumerable.Range(0,16).Select(i=>m[i]).ToArray())};
    var json=JsonConvert.SerializeObject(reference);
    // Give the compiled script a fresh, inactive camera at launch.
    plane.SetActive(false);
    capture.ResetWorldToCameraMatrix();capture.ResetProjectionMatrix();
    capture.transform.SetPositionAndRotation(Vector3.zero,Quaternion.identity);
    plane.SetActive(true);
    var trace=Path.GetFullPath("Builds/looking-proof.js");
    File.WriteAllText(trace,"const lookingReference="+json+";\n"+File.ReadAllText("Inputs/LookingTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.looking",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,coords,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-looking.txt",dir);
    return new{dir,report.accepted,report.packageBytes,report.methods,coords,report.issues};
}finally{
    Camera.SetupCurrent(oldCamera);RenderTexture.active=oldTarget;GL.invertCulling=oldFlip;
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    foreach(var m in mats)Object.DestroyImmediate(m);
    Object.DestroyImmediate(read);
}
