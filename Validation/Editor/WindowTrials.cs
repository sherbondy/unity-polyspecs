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

string dir=Path.GetFullPath("Builds/Windows-"+Guid.NewGuid().ToString("N"));
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var previous=RenderTexture.active;
var materials=new List<Material>();
var before=new List<string>();
try{
    var test=new GameObject("Windows").AddComponent<WindowTrial>();
    test.views=new Camera[4];
    var tones=new[]{Color.red,Color.green,Color.blue,Color.yellow};
    for(int i=0;i<4;i++){
        var c=new GameObject("Window "+i).AddComponent<Camera>();
        test.views[i]=c;
        c.transform.position=new Vector3(i*10,0,-6);
        c.backgroundColor=Color.black;c.clearFlags=CameraClearFlags.SolidColor;
        c.allowMSAA=false;c.allowHDR=false;c.orthographic=i%2==0;c.orthographicSize=1.5f;c.fieldOfView=30;
        c.GetUniversalAdditionalCameraData().renderType=CameraRenderType.Base;
        c.cullingMask=1<<(20+i);
        var block=GameObject.CreatePrimitive(PrimitiveType.Cube);
        block.name="Stage "+i;
        Object.DestroyImmediate(block.GetComponent<BoxCollider>());
        block.transform.position=new Vector3(i*10,0,0);block.transform.localScale=new Vector3(18,5,.15f);
        block.layer=20+i;
        var m=new Material(Shader.Find("Universal Render Pipeline/Unlit")){name=block.name,color=tones[i]};
        m.SetColor("_BaseColor",tones[i]);materials.Add(m);
        block.GetComponent<Renderer>().sharedMaterial=m;
    }
    test.views[0].tag="MainCamera";
    test.views[0].gameObject.AddComponent<PolyScreen>().aspectRatio=2;
    const int w=320,h=160;
    var target=new RenderTexture(w,h,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
    var reader=new Texture2D(w,h,TextureFormat.RGBA32,false,true);
    try{
        foreach(var c in test.views)c.targetTexture=target;
        for(int i=0;i<8;i++){
            test.Show(i);
            foreach(var c in test.views.Where(v=>v.enabled).OrderBy(v=>v.depth))c.Render();
            RenderTexture.active=target;
            reader.ReadPixels(new Rect(0,0,w,h),0,0,false);
            string code="";
            for(int y=h/8;y<h;y+=h/4)
                for(int x=w/16;x<w;x+=w/8){
                    var p=reader.GetPixel(x,y);
                    code+=p.r>.7f?(p.g>.7f?"Y":"R"):p.g>.7f?"G":p.b>.7f?"B":"?";
                }
            before.Add(code);
        }
    }finally{
        foreach(var c in test.views)c.targetTexture=null;
        RenderTexture.active=previous;
        Object.DestroyImmediate(reader);
        Object.DestroyImmediate(target);
    }
    if(before.Distinct().Count()!=6||before[3]!="RRRRGGGGRRRRGGGGBBBBYYYYBBBBYYYY")return new {before};
    var json=JsonConvert.SerializeObject(before);
    test.Show(0);
    var trace=Path.GetFullPath("Builds/windows-proof.js");
    File.WriteAllText(trace,"const windowsReference="+json+";\n"+File.ReadAllText("Inputs/WindowTrace.js"));
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.windows",includeAudio=false,
        gameView=true,apiUsageFrame=-1,extension=trace};
    var report=LensBuild.Build(dir,options);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-windows.txt",dir);
    return new {dir,report.packageBytes,report.methods,before};
}finally{
    RenderTexture.active=previous;
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene,true);
    foreach(var m in materials)Object.DestroyImmediate(m);
}
