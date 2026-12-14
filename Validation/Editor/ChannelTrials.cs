using System;
using System.IO;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using Object=UnityEngine.Object;

var previous=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||Application.isPlaying||
    previous.isDirty||string.IsNullOrEmpty(previous.path)||SceneManager.sceneCount!=1)
    throw new InvalidOperationException("Use a clean saved scene in SampleLab.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Channel-"+Guid.NewGuid().ToString("N"));
var grid=new TerrainData{name="Waterway",heightmapResolution=33,size=new Vector3(2,1,2)};
try{
    var cam=new GameObject("Eye").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=new Vector3(0,1.4f,-2);
    cam.transform.rotation=Quaternion.Euler(27,0,0);
    var values=new float[33,33];
    for(int z=0;z<33;z++)for(int x=0;x<33;x++)values[z,x]=.5f;
    grid.SetHeights(0,0,values);
    var root=Terrain.CreateTerrainGameObject(grid);
    root.transform.position=new Vector3(-1,-.25f,-1);
    var tool=new GameObject("Brush").AddComponent<Channel>();
    var probe=new GameObject("Gauge").AddComponent<GuideChannelProbe>();
    probe.channel=tool;probe.original=grid;
    probe.tile=tool.shore=root.GetComponent<Terrain>();
    probe.floor=tool.bottom=root.GetComponent<TerrainCollider>();
    probe.tile.allowAutoConnect=false;
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.channel",includeAudio=false,
        warningsAsErrors=true,extension=Path.GetFullPath("Inputs/GuideChannelTrace.js")};
    var report=LensBuild.Build(dir,options);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText("Builds/latest-channel.txt",dir);
    return new{dir,report.accepted,report.packageBytes,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    Object.DestroyImmediate(grid);
}
