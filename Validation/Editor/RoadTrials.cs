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
var dir=Path.GetFullPath("Builds/Tests/road-"+Guid.NewGuid().ToString("N"));
var preview=EditorSceneManager.NewPreviewScene();
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.road",includeAudio=false};
    var root=new GameObject("Road test");
    var control=root.AddComponent<RoadProbe>();
    var bodies=new List<Rigidbody2D>();
    GameObject Part(string name,float x,float y){
        var go=new GameObject(name);
        go.transform.SetParent(root.transform);
        go.transform.position=new Vector3(x,y,0);
        return go;
    }
    Rigidbody2D Body(string name,float x,float y,float width=1,float height=1){
        var go=Part(name,x,y);
        var b=go.AddComponent<Rigidbody2D>();
        if(width>0)go.AddComponent<BoxCollider2D>().size=new Vector2(width,height);
        bodies.Add(b);return b;
    }
    HingeJoint2D Hinge(string name,float x,bool attached){
        var b=Body(name,x,0);
        if(attached){b.gravityScale=0;b.constraints=RigidbodyConstraints2D.FreezePosition;}
        var j=b.gameObject.AddComponent<HingeJoint2D>();
        j.autoConfigureConnectedAnchor=false;
        j.useMotor=true;j.motor=new JointMotor2D{motorSpeed=45,maxMotorTorque=100};
        j.connectedAnchor=new Vector2(x+.25f,0);j.anchor=new Vector2(.25f,0);
        j.useConnectedAnchor=attached;return j;
    }
    control.locked=Hinge("Locked pivot",0,true);
    control.free=Hinge("Free pivot",4,false);
    Part("Flat",4,-1).AddComponent<BoxCollider2D>().size=new Vector2(6,1);
    control.track=Part("Ground",10,-.5f).AddComponent<EdgeCollider2D>();
    control.track.points=new[]{new Vector2(-3,0),new Vector2(3,0)};
    control.track.edgeRadius=.01f;
    control.track.adjacentStartPoint=new Vector2(-4,0);
    control.track.adjacentEndPoint=new Vector2(4,0);
    control.track.useAdjacentStartPoint=true;
    control.roller=Body("Roller",10,.6f,0);
    control.roller.useAutoMass=true;
    control.roller.collisionDetectionMode=CollisionDetectionMode2D.Continuous;
    var capsule=control.roller.gameObject.AddComponent<CapsuleCollider2D>();
    capsule.direction=CapsuleDirection2D.Horizontal;capsule.size=new Vector2(1.6f,.5f);
    var bank=Part("Bank",16,-.6f).AddComponent<EdgeCollider2D>();
    bank.points=new[]{new Vector2(-4,-.15f),new Vector2(.75f,.04f),new Vector2(1.5f,-.18f),new Vector2(4,-.18f)};
    var frame=Body("Carriage",16,1,1.7f,.3f);
    frame.mass=2;frame.linearDamping=.5f;
    WheelJoint2D Wheel(string name,float offset){
        var tire=Body(name,16+offset,.5f,0);
        tire.collisionDetectionMode=CollisionDetectionMode2D.Continuous;
        tire.gameObject.AddComponent<CircleCollider2D>().radius=.32f;
        var j=tire.gameObject.AddComponent<WheelJoint2D>();
        j.connectedBody=frame;
        j.autoConfigureConnectedAnchor=false;
        j.connectedAnchor=new Vector2(offset,-.5f);
        j.suspension=new JointSuspension2D{frequency=5,dampingRatio=.8f,angle=90};
        return j;
    }
    Wheel("Rear tire",-.62f);control.front=Wheel("Front tire",.67f);
    Physics2D.SyncTransforms();
    control.trace=true;
    opts.extension=Path.GetFullPath("../Validation/Interop/RoadTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{report.issues};
    var scene=preview.GetPhysicsScene2D();
    if(!scene.IsValid()||scene==Physics2D.defaultPhysicsScene)throw new Exception("Isolated 2D scene required");
    SceneManager.MoveGameObjectToScene(root,preview);
    control.trace=false;
    var rows=new List<object>();
    for(int i=0;i<100;i++){
        control.Drive();
        if(!scene.Simulate(.02f))throw new Exception("No 2D physics step");
        rows.Add(new{step=i+1,poses=bodies.Select(b=>new[]{b.position.x,b.position.y,b.rotation,
            b.linearVelocity.x,b.linearVelocity.y,b.angularVelocity}).ToArray(),
            torque=control.locked.GetMotorTorque(.02f),speed=control.free.jointSpeed,
            suspension=control.front.jointTranslation,load=control.front.GetReactionForce(.02f).magnitude,
            rollerMass=control.roller.mass,rollerInertia=control.roller.inertia});
    }
    var names=bodies.Select(b=>b.name).ToArray();
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(new{names,control.checks,rows}));
    File.WriteAllText("Builds/latest-road.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    EditorSceneManager.ClosePreviewScene(preview);
}
