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
var dir=Path.GetFullPath("Builds/Highland-"+Guid.NewGuid().ToString("N"));
var assets=new List<Object>();
float[] V(Vector3 p)=>new[]{p.x,p.y,p.z};
TerrainLayer Ground(string name,Color tint)
{
    var image=new Texture2D(4,4,TextureFormat.RGBA32,false,false){name=name};
    assets.Add(image);image.SetPixels(Enumerable.Repeat(tint,16).ToArray());image.Apply();
    var layer=new TerrainLayer{name=name,diffuseTexture=image,tileSize=new Vector2(2,2)};
    assets.Add(layer);
    return layer;
}
try{
    var probe=new GameObject("Probe").AddComponent<HighlandProbe>();
    var cam=new GameObject("Main").AddComponent<Camera>();
    cam.tag="MainCamera";cam.gameObject.AddComponent<PolyScreen>().aspectRatio=4f/3;
    cam.transform.position=new Vector3(0,15,0);
    cam.transform.rotation=Quaternion.Euler(90,0,0);
    cam.orthographic=true;cam.orthographicSize=3.75f;cam.aspect=4f/3;
    cam.allowMSAA=false;cam.allowHDR=false;
    cam.clearFlags=CameraClearFlags.SolidColor;cam.backgroundColor=Color.black;
    var light=new GameObject("Sun").AddComponent<Light>();
    light.type=LightType.Directional;light.transform.rotation=Quaternion.Euler(70,5,0);
    var td=probe.data=new TerrainData{name="Hills",heightmapResolution=33,size=new Vector3(8,2,6),
        alphamapResolution=16,baseMapResolution=32};
    assets.Add(td);
    var h=new float[33,33];
    for(int z=0;z<33;++z)for(int x=0;x<33;++x)
        h[z,x]=.3f+.17f*Mathf.Sin(x*.37f)*Mathf.Cos(z*.23f)+.002f*x;
    td.SetHeights(0,0,h);
    td.SetHoles(14,14,new bool[4,4]);
    td.terrainLayers=new[]{Ground("Moss",new Color(.05f,.95f,.19f)),probe.layer=Ground("Clay",new Color(.95f,.12f,.04f))};
    var a=new float[16,16,2];
    for(int z=0;z<16;z++)for(int x=0;x<16;x++){
        float red=Mathf.Clamp01((x-5+z*.07f)/5f);
        a[z,x,0]=1-red;a[z,x,1]=red;
    }
    td.SetAlphamaps(0,0,a);
    var root=Terrain.CreateTerrainGameObject(td);
    root.name="Hills";root.layer=28;root.transform.position=new Vector3(-4,.75f,-3);
    var tile=probe.tile=root.GetComponent<Terrain>();
    var ground=probe.ground=root.GetComponent<TerrainCollider>();
    tile.allowAutoConnect=false;
    Physics.SyncTransforms();
    var samples=new List<object>();
    for(int j=0;j<13;j++)for(int i=0;i<15;i++){
        float u=i==0?0:i==14?1:(i-.15f)/14f,w=j==0?0:j==12?1:(j+.11f)/12f;
        var p=root.transform.position+new Vector3(u*8,5,w*6);
        bool yes=ground.Raycast(new Ray(p,Vector3.down),out var hit,10);
        samples.Add(new{u,w,height=td.GetInterpolatedHeight(u,w),sample=tile.SampleHeight(p),
            normal=V(td.GetInterpolatedNormal(u,w)),steep=td.GetSteepness(u,w),
            yes,point=V(hit.point),face=V(hit.normal),index=hit.triangleIndex,weights=V(hit.barycentricCoordinate),
            uv=V(hit.textureCoord),uv2=V(hit.textureCoord2)});
    }
    var checks=new List<int>();
    try{
        probe.Inspect();checks.Add(probe.passed);
        probe.Raise();checks.Add(probe.passed);
        probe.Place();checks.Add(probe.passed);
    }finally{
        if(probe.next){
            assets.Add(probe.next.terrainData);Object.DestroyImmediate(probe.next.gameObject);
        }
        if(probe.copy)assets.Add(probe.copy);
        tile.terrainData=td;ground.terrainData=td;
        tile.SetNeighbors(null,null,null,null);tile.drawHeightmap=true;
        probe.next=null;probe.copy=null;
    }
    probe.passed=probe.phase=0;probe.start=Vector3.zero;probe.error=0;
    var json=JsonConvert.SerializeObject(new{checks,samples});
    var trace=Path.GetFullPath("Builds/highland-proof.js");
    File.WriteAllText(trace,"const highlandReference="+json+";\n"+File.ReadAllText("Inputs/HighlandTrace.js"));
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.highland",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,checks,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-highland.txt",dir);
    return new{dir,report.accepted,report.packageBytes,report.methods,checks,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    foreach(var obj in assets)if(obj)Object.DestroyImmediate(obj);
}
