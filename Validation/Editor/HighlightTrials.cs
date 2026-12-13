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
var dir=Path.GetFullPath("Builds/Tests/highlights-"+Guid.NewGuid().ToString("N"));
Texture2D mask=null;
Material ink=null,depth=null;
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.highlights",includeAudio=false};
    var panel=GameObject.CreatePrimitive(PrimitiveType.Quad);
    panel.name="Hand mask";
    UnityEngine.Object.DestroyImmediate(panel.GetComponent<Collider>());
    panel.transform.localScale=new Vector3(1.55f,.64f,1);
    mask=new Texture2D(100,12,TextureFormat.RGBA32,false,true) {
        filterMode=FilterMode.Point,wrapMode=TextureWrapMode.Clamp,name="Digit bits"
    };
    mask.SetPixels32(Enumerable.Range(0,1200).Select(i=>new Color32((byte)(1<<((i%100)/20)),255,0,255)).ToArray());
    mask.Apply();
    depth=new Material(Shader.Find("PolySpecs/Depth Mask"));
    ink=new Material(Shader.Find("PolySpecs/Hand Highlights"));
    ink.SetTexture("_CombinedFingerIndexHighlightMask",mask);
    ink.SetColor("_MainColor",new Color(.04f,.05f,.06f,1));
    ink.SetColor("_EdgeColor",Color.cyan);
    ink.SetFloat("_EdgeHighlightPower",4);
    ink.SetColor("_ThumbColor",Color.red);
    ink.SetColor("_FingerColor_1",Color.green);
    ink.SetColor("_FingerColor_2",Color.blue);
    ink.SetColor("_FingerColor_3",new Color(1,1,0,1));
    ink.SetColor("_FingerColor_4",Color.magenta);
    panel.GetComponent<MeshRenderer>().sharedMaterials=new[]{depth,ink};
    opts.extension=Path.GetFullPath("../Validation/Interop/HighlightTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    File.WriteAllText("Builds/latest-highlights.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    if(mask)UnityEngine.Object.DestroyImmediate(mask);
    if(depth)UnityEngine.Object.DestroyImmediate(depth);
    if(ink)UnityEngine.Object.DestroyImmediate(ink);
}
