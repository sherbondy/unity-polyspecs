// Compare billboard corners by their UVs. BakeMesh and Lens may start the
// index buffer at different corners of the same rectangle.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using PolySpecs.Checks;
using Newtonsoft.Json;
using PS=UnityEngine.ParticleSystem;

var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/sheets-"+Guid.NewGuid().ToString("N"));
var mat=new Material(Shader.Find("Universal Render Pipeline/Unlit")){color=Color.white};
var mesh=new Mesh();
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*3;cam.fieldOfView=40;cam.aspect=1.5f;
    var rows=new List<object>();
    var systems=new List<PS>();
    foreach(var key in new[]{"View","Floor","Upright","Trail","Free","Rotate"}){
        var ps=new GameObject(key).AddComponent<PS>();
        ps.Stop(true,ParticleSystemStopBehavior.StopEmittingAndClear);
        var m=ps.main;m.loop=true;m.playOnAwake=false;m.startSize3D=true;m.startRotation3D=true;
        m.maxParticles=8;m.startSpeed=0;m.startLifetime=1;m.scalingMode=ParticleSystemScalingMode.Hierarchy;
        var s=ps.shape;s.enabled=false;var e=ps.emission;e.enabled=false;
        var r=ps.GetComponent<ParticleSystemRenderer>();
        r.sharedMaterial=mat;
        r.renderMode=key=="View"?ParticleSystemRenderMode.Billboard:key=="Floor"?ParticleSystemRenderMode.HorizontalBillboard:
            key=="Upright"?ParticleSystemRenderMode.VerticalBillboard:ParticleSystemRenderMode.Stretch;
        r.lengthScale=1.5f;r.velocityScale=.25f;r.maxParticleSize=1;
        r.freeformStretching=key=="Free"||key=="Rotate";r.rotateWithStretchDirection=key=="Rotate";
        r.alignment=ParticleSystemRenderSpace.View;
        systems.Add(ps);
        for(int indexIn=0;indexIn<48;indexIn++){
            SheetProbe.Pose(ps,indexIn);
            r.BakeMesh(mesh,cam,ParticleSystemBakeMeshOptions.Default);
            var vertices=mesh.vertices;var uv=mesh.uv;
            if(vertices.Length!=4||uv.Length!=4)throw new InvalidDataException(key+" missing a corner");
            var points=new float[12];
            for(int i=0;i<4;i++){
                int index=(uv[i].y>.5f?2:0)+(uv[i].x>.5f?1:0);
                points[index*3]=vertices[i].x;points[index*3+1]=vertices[i].y;points[index*3+2]=vertices[i].z;
            }
            rows.Add(new{name=key,points});
        }
        ps.Stop(true,ParticleSystemStopBehavior.StopEmittingAndClear);
    }
    var controller=new GameObject("Streaks").AddComponent<SheetProbe>();controller.emitters=systems.ToArray();
    var json=JsonConvert.SerializeObject(rows);
    var input=Path.GetFullPath("Builds/sheet-proof.js");
    File.WriteAllText(input,"const sheetSamples="+json+";\n"+File.ReadAllText("../Validation/Interop/SheetTrace.js"));
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.sheets",includeAudio=false,extension=input};
    var result=LensBuild.Build(dir,options);
    if(!result.accepted)return new{dir,result.Failed,result.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-sheets.txt",dir);
    return new{dir,rows=rows.Count,result.Failed,result.packageBytes,result.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    UnityEngine.Object.DestroyImmediate(mesh);UnityEngine.Object.DestroyImmediate(mat);
}
