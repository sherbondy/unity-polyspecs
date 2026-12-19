using System;
using System.Linq;
using System.IO;
using Newtonsoft.Json;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using System.Collections.Generic;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||previous.isDirty||SceneManager.sceneCount!=1||Application.isPlaying)throw new InvalidOperationException("A clean batch project is required.");
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
var preview=EditorSceneManager.NewPreviewScene();
var dir=Path.GetFullPath("Builds/HingeFrames-"+Guid.NewGuid().ToString("N"));
try{
    SceneManager.SetActiveScene(trial);
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*3;
    var root=new GameObject("Rotors");
    var axes=new Vector3[]{Vector3.right,Vector3.up,Vector3.forward,Vector3.left,Vector3.down,Vector3.back,
        new Vector3(1,1,0),new Vector3(0,1,1),new Vector3(1,0,1),new Vector3(1,-1,0),new Vector3(0,1,-1),new Vector3(-1,0,1),
        new Vector3(1,2,3),new Vector3(3,2,1),new Vector3(3,-1,2),new Vector3(1,0,3),new Vector3(0,3,1),new Vector3(1,3,0),
        new Vector3(.0002f,1,.001f),new Vector3(0,-.001f,1),new Vector3(1,.006f,-.003f)};
    for(int set=0;set<3;set++)foreach(var axis in axes){
        var go=new GameObject("Hinge "+root.transform.childCount);
        go.transform.SetParent(root.transform,false);
        go.transform.position=new Vector3(root.transform.childCount,.25f,0);
        if(set==1)go.transform.rotation=Quaternion.Euler(23,-17,43);
        var b=go.AddComponent<Rigidbody>();
        b.mass=set==2?.43f:1;
        var shape=go.AddComponent<BoxCollider>();shape.size=new Vector3(.214f,.12f,.181f);
        var hinge=go.AddComponent<HingeJoint>();
        hinge.axis=axis.normalized;
        hinge.autoConfigureConnectedAnchor=false;
        hinge.anchor=set==2?new Vector3(0,.262f,0):new Vector3(.19f,.12f,-.07f);
        hinge.connectedAnchor=go.transform.TransformPoint(hinge.anchor);
    }
    root.AddComponent<HingeFramesTrial>();
    Physics.SyncTransforms();
    var report=LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.hingeframes",includeAudio=false,apiUsageFrame=-1,
        extension=Path.GetFullPath("AgentScripts/HingeFramesTrace.js")});
    if(report.Failed)return new{report.issues};
    var scene=preview.GetPhysicsScene();
    if(!scene.IsValid()||scene==Physics.defaultPhysicsScene)throw new Exception("Expected an isolated physics scene");
    var actual=(GameObject)UnityEngine.Object.Instantiate(root,preview);
    Physics.SyncTransforms();
    var bodies=actual.GetComponentsInChildren<Rigidbody>();
    float[] Pose(Rigidbody b){
        var p=b.position;var q=b.rotation;var v=b.linearVelocity;var w=b.angularVelocity;
        return new float[]{p.x,p.y,p.z,q.x,q.y,q.z,q.w,v.x,v.y,v.z,w.x,w.y,w.z};
    }
    actual.GetComponent<HingeFramesTrial>().Launch();
    var rows=new List<object>();
    var dt=Time.fixedDeltaTime;
    for(int step=0;step<=100;step++){
        if(step>0)scene.Simulate(dt);
        if(step<5||step%10==0)rows.Add(new{step,poses=bodies.Select(Pose).ToArray()});
    }
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(new{unity=Application.unityVersion,dt,axes=axes.Select(v=>new[]{v.x,v.y,v.z}).ToArray(),rows}));
    File.WriteAllText("Builds/latest-hingeframes.txt",dir);
    return new{dir,report.packageBytes,rows=rows.Count,rotors=bodies.Length,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    EditorSceneManager.ClosePreviewScene(preview);
}
