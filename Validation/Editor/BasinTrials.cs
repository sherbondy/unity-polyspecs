// Put BasinTrial.cs under Assets and BasinTrace.js in AgentScripts.
// Run in a clean Unity 6.7 project with PolySpecs and no other 2D colliders.
using System;
using System.IO;
using System.Linq;
using System.Reflection;
using UnityEditor;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using BuildOptions = PolySpecs.Editor.BuildOptions;
using Newtonsoft.Json;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path)||
    SceneManager.sceneCount!=1||EditorUtility.scriptCompilationFailed)
    throw new InvalidOperationException("Use a clean batch project with one saved scene.");
if(UnityEngine.Object.FindObjectsByType<Collider2D>(FindObjectsSortMode.None).Length!=0)
    throw new InvalidOperationException("Open a saved scene without 2D colliders first.");
var triggers=Physics2D.queriesHitTriggers;
var overloads=typeof(Physics2D).GetMethods(BindingFlags.Public|BindingFlags.Static).Count(m=>m.Name.EndsWith("NonAlloc",StringComparison.Ordinal));
if(overloads!=47||!triggers)throw new InvalidOperationException("Check the overload inventory and Physics 2D settings");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var path=Path.GetFullPath("Builds/Basin-"+Guid.NewGuid().ToString("N"));
var extension=path+".js";
try
{
    BoxCollider2D Plate(string name,int layer,float x,float z,bool trigger)
    {
        var go=new GameObject(name);
        go.layer=layer;
        go.transform.position=new Vector3(x,0,z);
        var box=go.AddComponent<BoxCollider2D>();
        box.size=new Vector2(1,1);
        box.isTrigger=trigger;
        return box;
    }
    var marker=Plate("Near",8,-.24f,-.35f,false);
    Plate("Middle",31,.09f,.25f,true);
    Plate("Far",2,.28f,.85f,false);
    Physics2D.SyncTransforms();
    var probe=new GameObject("Reference").AddComponent<BasinTrial>();
    probe.marker=marker;
    probe.Start();
    if(probe.count!=56||probe.rows[0]!=2||probe.used<100||probe.tail!=2||probe.errors!=7)throw new InvalidOperationException("Incomplete Editor comparison");
    var reference=JsonConvert.SerializeObject(new{unity=Application.unityVersion,overloads,probe.count,probe.used,probe.tail,probe.errors,rows=probe.rows.Take(probe.used),distances=probe.distances.Take(probe.used)});
    UnityEngine.Object.DestroyImmediate(probe.gameObject);
    var camera=new GameObject("Viewer").AddComponent<Camera>();
    camera.tag="MainCamera";
    new GameObject("Basins").AddComponent<BasinTrial>().marker=marker;
    File.WriteAllText(extension,"const basinReference="+reference+";\n"+File.ReadAllText("AgentScripts/BasinTrace.js"));
    var settings=new BuildOptions{packageId="dev.polyspecs.tests.basin",includeBuildScenes=false,includeAudio=false,
        apiUsageFrame=15,extension=extension};
    var r=LensBuild.Build(path,settings);
    if(!r.accepted||!r.signatureVerified)
        return new{error="Lens",issues=r.issues.Where(i=>i.severity=="error").Select(i=>i.message).Take(9).ToArray()};
    File.WriteAllText(Path.Combine(path,"reference.json"),reference);
    File.WriteAllText("Builds/latest-basin.txt",path);
    return new{path,r.methods,r.packageBytes,r.signatureVerified};
}
finally
{
    Physics2D.queriesHitTriggers=triggers;
    if(File.Exists(extension))File.Delete(extension);
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
