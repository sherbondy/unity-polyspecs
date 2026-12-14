using System;
using System.IO;
using System.Reflection;
using System.Collections.Generic;
using System.Linq;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using Newtonsoft.Json;
using PolySpecs.Measurements;
using PolySpecs.Editor;
using Object=UnityEngine.Object;

var previous=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||
    Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Use a clean saved scene in SampleLab.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Summit-"+Guid.NewGuid().ToString("N"));
var assets=new HashSet<Object>();
Mesh Plate(){
    var result=new Mesh{name="Plate"};
    var points=new Vector3[25];var indices=new List<int>();
    for(int z=0;z<=4;z++)for(int x=0;x<=4;x++){
        int i=x+z*5;
        points[i]=new Vector3((x-2)*.5f,.02f*x+.04f*z,(z-2)*.5f);
        if(z!=4&&x!=4)indices.AddRange(new[]{i,i+5,i+6,i,i+6,i+1});
    }
    result.vertices=points;result.triangles=indices.ToArray();result.RecalculateNormals();
    assets.Add(result);return result;
}
MeshTool Bed(string name,Mesh mesh,Vector3 origin){
    var go=new GameObject(name);go.transform.position=origin;go.layer=28;
    var filter=go.AddComponent<MeshFilter>();filter.sharedMesh=mesh;
    go.AddComponent<MeshCollider>().sharedMesh=mesh;
    var tool=go.AddComponent<MeshTool>();tool.m_Power=.36f;tool.m_Radius=.72f;
    tool.m_Filters.Add(filter);return tool;
}
try{
    var cam=new GameObject("Main").AddComponent<Camera>();cam.tag="MainCamera";
    cam.transform.position=new Vector3(.105f,3,-.13f);
    cam.transform.rotation=Quaternion.Euler(90,0,0);
    var preview=Bed("Unity measurement",Plate(),new Vector3(0,0,6));
    var mutate=typeof(MeshTool).GetMethod("ModifyMesh",BindingFlags.NonPublic|BindingFlags.Instance);
    var collider=preview.GetComponent<MeshCollider>();
    var schedule=new[]{1,1,-1,1,1,-1,1,1,1,-1};
    var rows=new List<object>();
    int count=0;
    foreach(int sign in schedule){
        Physics.SyncTransforms();
        var origin=cam.transform.position+preview.transform.position;
        if(!collider.Raycast(new Ray(origin,cam.transform.forward),out var hit,5))throw new InvalidOperationException("Missing plate");
        var axis=count++<5?Vector3.up:hit.normal;
        mutate.Invoke(preview,new object[]{axis*(sign*preview.m_Power),hit.point});
        assets.Add(collider.sharedMesh);
        assets.Add(preview.m_Filters[0].sharedMesh);
        rows.Add(new{sign,points=collider.sharedMesh.vertices.Select(v=>new[]{v.x,v.y,v.z}).ToArray()});
    }
    Object.DestroyImmediate(preview.gameObject);
    var rock=Bed("Rock",Plate(),Vector3.zero);
    rock.gameObject.AddComponent<NavMeshSourceTag>();
    var terrain=new TerrainData{name="Hill",heightmapResolution=33,size=new Vector3(2,1,2)};
    assets.Add(terrain);
    var group=Terrain.CreateTerrainGameObject(terrain);
    group.name="Hill";group.transform.position=new Vector3(2,0,0);
    group.AddComponent<NavMeshSourceTag>();
    var probe=new GameObject("Probe").AddComponent<SummitProbe>();
    probe.rock=rock.GetComponent<MeshCollider>();probe.filter=rock.m_Filters[0];
    probe.hills=group.GetComponent<Terrain>();
    var reference=JsonConvert.SerializeObject(rows);
    var trace=Path.GetFullPath("Builds/summit-proof.js");
    File.WriteAllText(trace,"const summitReference="+reference+";\n"+File.ReadAllText("Inputs/SummitTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.summit",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText("Builds/latest-summit.txt",dir);
    File.WriteAllText(dir+"/reference.json",reference);
    return new{dir,report.accepted,report.packageBytes,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    foreach(var item in assets)if(item)Object.DestroyImmediate(item);
}
