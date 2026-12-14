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
var dir=Path.GetFullPath("Builds/Shift-"+Guid.NewGuid().ToString("N"));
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
    var probe=new GameObject("Probe").AddComponent<ShiftProbe>();
    var view=probe.view=new GameObject("View").AddComponent<Camera>();
    view.depth=-1;
    view.transform.position=new Vector3(0,0,-5);
    view.orthographic=true;view.orthographicSize=1.5f;
    view.enabled=false;view.allowHDR=false;view.allowMSAA=false;
    view.cullingMask=1<<29;view.clearFlags=CameraClearFlags.SolidColor;view.backgroundColor=Color.blue;
    Tile("Green",29,.72f,.12f,0,1.43f,1.56f,Color.green);
    Tile("Red",29,-.87f,-.36f,0,1.22f,1.25f,Color.red);
    Tile("Stripe",29,.35f,1.15f,0,2.7f,.46f,new Color(1,1,0));
    probe.Begin();
    // Unity may shade a silhouette edge while the Lens bilinearly
    // resolves the off-axis crop. Require an exact interior, and keep
    // a one-texel cross of real reference colors for boundary samples.
    var edges=new Dictionary<int,float[]>();
    for(int k=0;k<4;k++){
        probe.Advance();
        for(int j=0;j<7;j++)for(int i=0;i<9;i++){
            var x=8+18*i;var y=6+18*j;
            var colorsAtPixel=new[]{probe.Reader.GetPixel(x,y),probe.Reader.GetPixel(x+1,y),
                probe.Reader.GetPixel(x-1,y),probe.Reader.GetPixel(x,y-1),probe.Reader.GetPixel(x,y+1)};
            if(colorsAtPixel.Any(c=>((Vector4)(c-colorsAtPixel[0])).sqrMagnitude>.005f))
                edges.Add(k*63+j*9+i,colorsAtPixel.SelectMany(c=>new[]{c.r,c.g,c.b}).ToArray());
        }
    }
    var json=JsonConvert.SerializeObject(probe.results);
    var count=probe.results.Count;
    var colors=Enumerable.Range(0,count/3).Select(i=>string.Join(",",probe.results.Skip(i*3).Take(3))).Distinct().ToArray();
    if(count!=756||colors.Length<4)throw new InvalidOperationException("Reference color chart is incomplete");
    probe.Clean();
    probe.results=null;probe.phase=0;
    view.ResetProjectionMatrix();
    var trace=Path.GetFullPath("Builds/shift-proof.js");
    File.WriteAllText(trace,"const shiftReference="+json+",shiftEdges="+JsonConvert.SerializeObject(edges)+";\n"+File.ReadAllText("Inputs/ShiftTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.shift",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-shift.txt",dir);
    return new{dir,report.accepted,report.packageBytes,report.methods,count,colors,edges=edges.Count,report.issues};
}finally{
    RenderTexture.active=before;
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    foreach(var material in mats)Object.DestroyImmediate(material);
}
