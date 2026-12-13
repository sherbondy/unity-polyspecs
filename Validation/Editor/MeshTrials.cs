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
using System.Collections.Generic;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/meshes-"+Guid.NewGuid().ToString("N"));
var keep=new List<UnityEngine.Object>();
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.meshes",includeAudio=false};
    var material=new Material(Shader.Find("Unlit/Color"));
    keep.Add(material);
    material.color=new Color(.16f,.83f,.76f);
    MeshFilter Filter(string label,Mesh m,float y){
        var go=new GameObject(label);
        go.transform.position=new Vector3(0,y,0);
        var filter=go.AddComponent<MeshFilter>();
        filter.sharedMesh=m;
        go.AddComponent<MeshRenderer>().sharedMaterial=material;
        return filter;
    }
    var source=new Mesh{name="Editable quad"};
    keep.Add(source);
    source.vertices=new[]{new Vector3(-.15f,-.02f),new Vector3(.15f,-.02f),new Vector3(-.15f,.02f),new Vector3(.15f,.02f)};
    source.triangles=new[]{0,2,1,1,2,3};
    source.RecalculateNormals();
    var probe=new GameObject("Mesh tests").AddComponent<MeshProbe>();
    probe.source=source;probe.shared=Filter("Shared",source,.35f);
    probe.editable=Filter("Ribbon",source,0);
    probe.outline=Filter("Contour",null,-.28f);
    var rb=probe.outline.gameObject.AddComponent<Rigidbody2D>();
    rb.bodyType=RigidbodyType2D.Static;
    probe.custom=rb.gameObject.AddComponent<CustomCollider2D>();
    var initial=new PhysicsShapeGroup2D();
    initial.AddCircle(Vector2.zero,.25f);
    probe.custom.SetCustomShapes(initial);
    Physics2D.SyncTransforms();
    probe.trace=true;
    opts.extension=Path.GetFullPath("../Validation/Interop/MeshTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{report.issues};
    probe.trace=false;
    var old=new HashSet<int>(Resources.FindObjectsOfTypeAll<Mesh>().Select(m=>m.GetInstanceID()));
    try{
        typeof(MeshProbe).GetMethod("Start",BindingFlags.Instance|BindingFlags.NonPublic).Invoke(probe,null);
        var contour=probe.outline.sharedMesh;
        var wave=probe.editable.sharedMesh;
        var p=contour.vertices;
        var ix=contour.triangles;
        float area=0;
        for(int j=0;j<ix.Length;j+=3)area+=Vector3.Cross(p[ix[j+1]]-p[ix[j]],p[ix[j+2]]-p[ix[j]]).z*.5f;
        float[] V(Vector3 x)=>new[]{x.x,x.y,x.z};
        var reference=new{probe.passed,area,size=V(contour.bounds.size),wave.vertexCount,
            samples=new[]{0,1,13,33,78,81}.Select(i=>new{i,point=V(wave.vertices[i]),normal=V(wave.normals[i]),uv=V(wave.uv[i]),
                tangent=V(wave.tangents[i]),color=new[]{wave.colors[i].r,wave.colors[i].g,wave.colors[i].b}})};
        File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(reference));
    }finally{
        foreach(var m in Resources.FindObjectsOfTypeAll<Mesh>())if(!old.Contains(m.GetInstanceID())&&!EditorUtility.IsPersistent(m)&&
            (m.name.StartsWith(source.name)||m==probe.outline.sharedMesh||m==probe.editable.sharedMesh))keep.Add(m);
    }
    File.WriteAllText("Builds/latest-meshes.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    foreach(var item in keep)if(item)UnityEngine.Object.DestroyImmediate(item);
}
