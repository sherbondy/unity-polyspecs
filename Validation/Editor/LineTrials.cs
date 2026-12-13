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
var dir=Path.GetFullPath("Builds/Tests/lines-"+Guid.NewGuid().ToString("N"));
var mesh=new Mesh();
var tex=new Texture2D(32,16,TextureFormat.RGBA32,false);
var material=new Material(Shader.Find("Unlit/Texture"));var plain=new Material(Shader.Find("Unlit/Color"));
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.lines",includeAudio=false};
    cam.orthographic=true;cam.orthographicSize=2.4f;
    var probe=new GameObject("Strokes").AddComponent<LineProbe>();
    var lines=new LineRenderer[7];
    for(int j=0;j<16;j++)for(int i=0;i<32;i++)
        tex.SetPixel(i,j,j<3?new Color(.35f,.45f,.5f):i<22?Color.white:new Color(.55f,.61f,.7f));
    tex.wrapMode=TextureWrapMode.Repeat;tex.Apply();
    material.mainTexture=tex;
    for(int i=0;i<lines.Length;i++){
        var l=lines[i]=new GameObject("Path "+i).AddComponent<LineRenderer>();
        l.sharedMaterial=i==5?plain:material;
        l.useWorldSpace=i==1;
        l.alignment=i==0?LineAlignment.View:LineAlignment.TransformZ;
        l.transform.position=Vector3.up*(1.75f-i*.58f);
        var points=new[]{new Vector3(-1.85f,-.14f,0),new Vector3(-.72f,.16f,0),
            new Vector3(-.33f,-.14f,0),new Vector3(.43f,.12f,0),new Vector3(1.85f,-.06f,0)};
        if(i==4)points=new[]{new Vector3(-1.75f,-.17f,0),new Vector3(-1.75f,.17f,0),
            new Vector3(1.75f,.17f,0),new Vector3(1.75f,-.17f,0)};
        if(i==6)points=points.Take(1).Concat(new[]{(points[0]+points[1])*.5f}).Concat(points.Skip(1)).ToArray();
        if(l.useWorldSpace)points=points.Select(p=>p+l.transform.position).ToArray();
        l.positionCount=points.Length;l.SetPositions(points);
        l.loop=i==4;l.numCornerVertices=i==0?0:i;l.numCapVertices=i==0?0:i+1;
        l.widthMultiplier=.155f;
        l.widthCurve=new AnimationCurve(new Keyframe(0,.5f),new Keyframe(.4f,1.1f),new Keyframe(1,.7f));
        var gradient=new Gradient();
        gradient.SetKeys(new[]{new GradientColorKey(new Color(.28f,.76f,1),0),
            new GradientColorKey(new Color(.98f,.79f,.18f),.36f),
            new GradientColorKey(new Color(.9f,.37f,.28f),1)},
            new[]{new GradientAlphaKey(.7f,0),new GradientAlphaKey(1,1)});
        l.colorGradient=gradient;
#if UNITY_6000_2_OR_NEWER
        l.applyActiveColorSpace=i%2==0;
#endif
        l.textureMode=(LineTextureMode)(i%5);
        l.textureScale=new Vector2(i==0?3:1,i==2?1.5f:1);
    }
    probe.stroke=lines.Last();
    opts.extension=Path.GetFullPath("../Validation/Interop/LineTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    probe.Check();
    object Bake(LineRenderer l){
        l.BakeMesh(mesh,cam,false);
        var uv=mesh.uv;var ink=mesh.colors;
        var rows=mesh.vertices.Select((v,i)=>new[]{v.x,v.y,v.z,uv[i].x,uv[i].y,ink[i].r,ink[i].g,ink[i].b,ink[i].a}).ToArray();
        return new{l.name,rows,ix=mesh.triangles};
    }
    var reference=new{probe.independent,probe.steady,probe.pointCount,probe.red,probe.green,probe.width,strokes=lines.Select(Bake).ToArray()};
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(reference));
    File.WriteAllText("Builds/latest-lines.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    UnityEngine.Object.DestroyImmediate(mesh);UnityEngine.Object.DestroyImmediate(tex);
    UnityEngine.Object.DestroyImmediate(material);UnityEngine.Object.DestroyImmediate(plain);
}
