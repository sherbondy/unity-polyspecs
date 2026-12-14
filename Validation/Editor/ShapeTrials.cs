using System;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Lab;
using PolySpecs.Editor;

// Run only in SampleLab after the source digest check in tools/shape-lab.py.
var old=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Workshop-"+Guid.NewGuid().ToString("N"));
try
{
    var camera=new GameObject("Eye").AddComponent<Camera>();
    camera.tag="MainCamera";camera.transform.position=Vector3.back*3;
    var root=new GameObject("Workshop");
    var entry=root.AddComponent<ShapeWorkshop>();
    string json;
    float[] Pack(params Vector3[] values)=>values.SelectMany(v=>new[]{v.x,v.y,v.z}).ToArray();
    try{
        entry.Generate();
        if(entry.complete!=12)throw new InvalidDataException("A Unity fixture lost a renderer or retained a script.");
        var data=root.GetComponentsInChildren<MeshFilter>().Select(f=>{
            var mesh=f.sharedMesh;
            return new{vertices=Pack(mesh.vertices),normals=Pack(mesh.normals),indices=mesh.triangles,
                bounds=Pack(mesh.bounds.center,mesh.bounds.size)};
        }).ToArray();
        if(data.Length!=12||data.Any(d=>d.vertices.Length<9||d.vertices.Length!=d.normals.Length||d.indices.Length<3))
            throw new InvalidDataException("The reference contains an incomplete mesh.");
        json=JsonConvert.SerializeObject(data);
    }finally{
        foreach(var filter in root.GetComponentsInChildren<MeshFilter>()){
            var mesh=filter.sharedMesh;
            if(mesh&&!EditorUtility.IsPersistent(mesh))UnityEngine.Object.DestroyImmediate(mesh);
        }
        while(root.transform.childCount>0)UnityEngine.Object.DestroyImmediate(root.transform.GetChild(0).gameObject);
        entry.complete=0;
    }
    var extension=Path.GetFullPath("Inputs/Workshop-proof.js");
    File.WriteAllText(extension,"const shapeWorkshop="+json+";\n"+File.ReadAllText("Inputs/ShapeWorkshop.js"));
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.workshop",includeAudio=false,extension=extension};
    var result=LensBuild.Build(dir,options);
    if(!result.accepted)return new{dir,result.Failed,result.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-workshop.txt",dir);
    return new{dir,result.Failed,result.packageBytes,result.issues};
}
finally
{
    SceneManager.SetActiveScene(old);
    EditorSceneManager.CloseScene(trial,true);
}
