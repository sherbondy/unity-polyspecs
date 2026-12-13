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
using Newtonsoft.Json.Linq;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/impact-"+Guid.NewGuid().ToString("N"));
var preview=EditorSceneManager.NewPreviewScene();
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.impact",includeAudio=false};
    var root=new GameObject("Sensor gates");
    var control=root.AddComponent<ContactRulesProbe>();
    BoxCollider2D Box(string label,float x,float y){
        var go=new GameObject(label);
        go.transform.SetParent(root.transform);
        go.transform.position=new Vector3(x,y,0);
        return go.AddComponent<BoxCollider2D>();
    }
    ImpactProbe Block(string name,float x,CollisionDetectionMode2D mode){
        Box(name+" floor",x,-.5f).size=new Vector2(5,1);
        var go=Box(name,x,1).gameObject;
        var body=go.AddComponent<Rigidbody2D>();
        body.collisionDetectionMode=mode;
        body.angularVelocity=70;
        body.linearVelocity=new Vector2(.3f,-1);
        return go.AddComponent<ImpactProbe>();
    }
    control.discrete=Block("Discrete",0,CollisionDetectionMode2D.Discrete);
    control.continuous=Block("Continuous",6,CollisionDetectionMode2D.Continuous);
    control.sensor=Box("Sensor",12,0);control.sensor.isTrigger=true;
    control.block=Box("Visitor",12,0);
    control.sensor.gameObject.layer=8;control.block.gameObject.layer=9;
    foreach(var c in new[]{control.sensor,control.block})
        c.gameObject.AddComponent<Rigidbody2D>().gravityScale=0;
    Physics2D.SyncTransforms();
    control.trace=true;
    opts.extension=Path.GetFullPath("../Validation/Interop/ImpactTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{report.issues};
    var scene=preview.GetPhysicsScene2D();
    if(!scene.IsValid()||scene==Physics2D.defaultPhysicsScene)throw new Exception("Isolated physics scene required");
    SceneManager.MoveGameObjectToScene(root,preview);
    // Entering the isolated scene recreates the rigidbodies. Restore
    // their exported initial velocities before recording the reference.
    foreach(var impact in new[]{control.continuous,control.discrete}){
        var body=impact.GetComponent<Rigidbody2D>();
        body.angularVelocity=70;body.linearVelocity=new Vector2(.3f,-1);
    }
    control.trace=false;
    var rows=new JArray();
    var list=new List<ContactPoint2D>();
    var mask=Physics2D.GetLayerCollisionMask(9);
    try{
        for(int i=0;i<20;i++){
            control.Drive();
            if(!scene.Simulate(.02f))throw new Exception("Simulation failed");
            var row=new JObject{{"step",i+1},{"checks",control.checks},{"touch",control.sensor.IsTouching(control.block)}};
            foreach(var impact in new[]{control.continuous,control.discrete}){
                if(impact.GetComponent<Rigidbody2D>().GetContacts(list)==0)continue;
                var p=list[0];
                row[impact.name]=new JArray(p.point.x,p.point.y,p.normal.x,p.normal.y,p.relativeVelocity.x,p.relativeVelocity.y,
                    p.separation,p.normalImpulse,p.tangentImpulse,p.friction,p.bounciness);
            }
            rows.Add(row);
        }
    }finally{Physics2D.SetLayerCollisionMask(9,mask);}
    File.WriteAllText(dir+"/reference.json",rows.ToString(Formatting.None));
    File.WriteAllText("Builds/latest-impact.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    EditorSceneManager.ClosePreviewScene(preview);
}
